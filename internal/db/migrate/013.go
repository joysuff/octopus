package migrate

import (
	"fmt"
	"strings"

	"gorm.io/gorm"
)

func init() {
	RegisterBeforeAutoMigration(Migration{
		Version: 13,
		Up:      migrateDropCostData,
	})
}

// migrateDropCostData 清理费用体系留下的历史结构。
// 本项目不再计算费用: 统计表里的费用列、模型价格表与 API Key 的费用上限都没有读取方,
// 留着只会让 AutoMigrate 每次都把它们加回来, 因此在这里一次性删除。
// 各表与各列都可能不存在(新库或已清理过的库), 缺失即跳过, 保证可重跑。
func migrateDropCostData(db *gorm.DB) error {
	if db == nil {
		return fmt.Errorf("db is nil")
	}

	costTables := []struct {
		table   string
		columns []string
	}{
		{"stats_totals", []string{"input_cost", "output_cost"}},
		{"stats_dailies", []string{"input_cost", "output_cost"}},
		{"stats_hourlies", []string{"input_cost", "output_cost"}},
		{"stats_api_keys", []string{"input_cost", "output_cost"}},
		{"channels", []string{"input_cost", "output_cost"}},
		{"channel_models", []string{"input_cost", "output_cost"}},
		{"channel_keys", []string{"input_cost", "output_cost"}},
		{"api_keys", []string{"max_cost"}},
	}
	for _, item := range costTables {
		if !db.Migrator().HasTable(item.table) {
			continue
		}
		for _, column := range item.columns {
			if err := dropColumnRaw(db, item.table, column); err != nil {
				return err
			}
		}
	}

	if db.Migrator().HasTable("llm_infos") {
		if err := db.Migrator().DropTable("llm_infos"); err != nil {
			return fmt.Errorf("failed to drop llm_infos: %w", err)
		}
	}

	// 价格同步任务的配置项随之失效, 一并删除。
	// key 是 MySQL 的保留字, 必须按方言加引号, 否则 WHERE key = ? 在 MariaDB 上会直接语法错误。
	if db.Migrator().HasTable("settings") {
		var quotedKey strings.Builder
		db.Dialector.QuoteTo(&quotedKey, "key")
		if err := db.Where(quotedKey.String()+" = ?", "model_info_update_interval").
			Delete(&migrationSettingRow{}).Error; err != nil {
			return fmt.Errorf("failed to drop model_info_update_interval setting: %w", err)
		}
	}
	return nil
}

// migrationSettingRow 只定位 settings 表, 供迁移删除失效配置项。
type migrationSettingRow struct {
	Key string `gorm:"primaryKey"`
}

func (migrationSettingRow) TableName() string { return "settings" }

// dropColumnRaw 删除列, 三种方言都支持 ALTER TABLE ... DROP COLUMN; 列不存在时直接跳过。
func dropColumnRaw(db *gorm.DB, table, column string) error {
	if !hasPhysicalColumn(db, table, column) {
		return nil
	}
	if err := db.Exec(dropColumnStatement(db.Dialector.Name(), table, column)).Error; err != nil {
		return fmt.Errorf("failed to drop %s.%s: %w", table, column, err)
	}
	return nil
}

// dropColumnStatement 按方言选择标识符引号:
// MySQL/MariaDB 默认 sql_mode 不含 ANSI_QUOTES, 双引号是字符串而非标识符, 必须用反引号。
// 表名与列名都来自本文件的常量, 不涉及外部输入。
func dropColumnStatement(dialect, table, column string) string {
	if dialect == "mysql" {
		return fmt.Sprintf("ALTER TABLE `%s` DROP COLUMN `%s`", table, column)
	}
	return fmt.Sprintf(`ALTER TABLE "%s" DROP COLUMN "%s"`, table, column)
}
