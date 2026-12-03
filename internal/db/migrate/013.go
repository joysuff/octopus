package migrate

import (
	"fmt"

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
	if db.Migrator().HasTable("settings") {
		if err := db.Where("key = ?", "model_info_update_interval").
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
	if err := db.Exec(fmt.Sprintf(`ALTER TABLE %q DROP COLUMN %q`, table, column)).Error; err != nil {
		return fmt.Errorf("failed to drop %s.%s: %w", table, column, err)
	}
	return nil
}
