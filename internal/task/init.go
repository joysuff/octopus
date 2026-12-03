package task

import (
	"time"

	"github.com/bestruirui/octopus/internal/model"
	"github.com/bestruirui/octopus/internal/op"
	"github.com/charmbracelet/log"
)

const (
	TaskStatsSave  = "stats_save"
	TaskLogCleanup = "log_cleanup"
)

// 统计保存间隔允许的兜底值, 与设置校验保持一致。
const (
	defaultStatsSaveMinutes = 10
	logCleanupInterval      = time.Hour
)

func Init() {
	statsSaveIntervalMinutes, err := op.SettingGetInt(model.SettingKeyStatsSaveInterval)
	if err != nil || statsSaveIntervalMinutes <= 0 {
		log.Warnf("failed to read stats save interval, fallback to %d minutes: %v", defaultStatsSaveMinutes, err)
		statsSaveIntervalMinutes = defaultStatsSaveMinutes
	}
	statsSaveInterval := time.Duration(statsSaveIntervalMinutes) * time.Minute
	Register(TaskStatsSave, statsSaveInterval, false, op.StatsSaveDBTask)

	// 日志清理任务常驻注册, 是否真的删除由运行时读取的保留天数决定, 因此修改设置无需重启任务。
	Register(TaskLogCleanup, logCleanupInterval, true, op.RequestLogCleanupTask)
}
