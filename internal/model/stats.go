package model

// StatsMetrics 是一组可累加的调用统计指标。
// 只记录 token 与请求维度, 不涉及费用: 本项目不计算也不展示费用。
type StatsMetrics struct {
	InputToken     int64 `json:"input_token" gorm:"bigint"`  // 输入 token 总量, 含命中缓存的部分。
	CachedToken    int64 `json:"cached_token" gorm:"bigint"` // 输入 token 中命中提示缓存的部分。
	OutputToken    int64 `json:"output_token" gorm:"bigint"` // 输出 token 总量。
	WaitTime       int64 `json:"wait_time" gorm:"bigint"`    // 累计等待耗时, 单位毫秒。
	RequestSuccess int64 `json:"request_success" gorm:"bigint"`
	RequestFailed  int64 `json:"request_failed" gorm:"bigint"`
}

type StatsTotal struct {
	ID int `gorm:"primaryKey"`
	StatsMetrics
}

type StatsHourly struct {
	Hour int    `json:"hour" gorm:"primaryKey"`
	Date string `json:"date" gorm:"not null"` // 记录最后更新日期，格式：20060102
	StatsMetrics
}

type StatsDaily struct {
	Date string `json:"date" gorm:"primaryKey"`
	StatsMetrics
}

type StatsAPIKey struct {
	APIKeyID int `json:"api_key_id" gorm:"primaryKey"`
	StatsMetrics
}

// Add aggregates another StatsMetrics into the current one.
func (s *StatsMetrics) Add(delta StatsMetrics) {
	s.InputToken += delta.InputToken
	s.CachedToken += delta.CachedToken
	s.OutputToken += delta.OutputToken
	s.WaitTime += delta.WaitTime
	s.RequestSuccess += delta.RequestSuccess
	s.RequestFailed += delta.RequestFailed
}

// IsZero 判断指标是否全为零, 供统计写入前跳过一次无意义的持久化。
func (s StatsMetrics) IsZero() bool {
	return s == StatsMetrics{}
}
