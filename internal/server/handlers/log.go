package handlers

import (
	"net/http"
	"runtime"
	"strconv"
	"time"

	"github.com/bestruirui/octopus/internal/model"
	"github.com/bestruirui/octopus/internal/op"
	"github.com/bestruirui/octopus/internal/relay"
	"github.com/bestruirui/octopus/internal/server/middleware"
	"github.com/bestruirui/octopus/internal/server/resp"
	"github.com/bestruirui/octopus/internal/server/router"
	"github.com/gin-contrib/sse"
	"github.com/gin-gonic/gin"
)

func init() {
	router.NewGroupRouter("/api/v1/log").
		Use(middleware.Auth()).
		AddRoute(
			router.NewRoute("/overview/stream", http.MethodGet).
				Handle(streamOverview),
		).
		AddRoute(
			router.NewRoute("/list", http.MethodGet).
				Handle(listRequestLog),
		).
		AddRoute(
			router.NewRoute("/summary", http.MethodGet).
				Handle(summaryRequestLog),
		).
		AddRoute(
			router.NewRoute("/stats", http.MethodGet).
				Handle(statsRequestLog),
		).
		AddRoute(
			router.NewRoute("/detail/:id", http.MethodGet).
				Handle(detailRequestLog),
		).
		AddRoute(
			router.NewRoute("/request-body/:id", http.MethodGet).
				Handle(getRequestBody),
		).
		AddRoute(
			router.NewRoute("/response-body/:id", http.MethodGet).
				Handle(getResponseBody),
		).
		AddRoute(
			router.NewRoute("/stop/:id", http.MethodPost).
				Handle(stopRequest),
		).
		AddRoute(
			router.NewRoute("/stop/:id/:round", http.MethodPost).
				Handle(stopRequest),
		).
		AddRoute(
			router.NewRoute("/cleanup", http.MethodPost).
				Handle(cleanupRequestLog),
		).
		AddRoute(
			router.NewRoute("/clear", http.MethodDelete).
				Handle(clearLog),
		)
}

// stopRequest 按是否提供轮次参数, 中止单个轮次或整个请求。
func stopRequest(c *gin.Context) {
	requestID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		resp.Error(c, http.StatusBadRequest, "invalid request id")
		return
	}
	if roundText := c.Param("round"); roundText != "" {
		round, err := strconv.Atoi(roundText)
		if err != nil || round < 1 {
			resp.Error(c, http.StatusBadRequest, "invalid round")
			return
		}
		relay.Interrupt(requestID, round)
	} else {
		relay.CancelRequest(requestID)
	}
	c.Status(http.StatusNoContent)
}

// clearLog 删除全部请求记录: 进程内已完成记录与持久化日志一并清空, 并在释放引用后主动回收内存。
func clearLog(c *gin.Context) {
	relay.Clear()
	deleted, err := op.RequestLogClear(c.Request.Context())
	if err != nil {
		resp.Error(c, http.StatusInternalServerError, err.Error())
		return
	}
	runtime.GC()
	resp.Success(c, gin.H{"deleted": deleted})
}

// cleanupRequestLog 按当前保留天数清理过期日志, 供设置页手动触发。
func cleanupRequestLog(c *gin.Context) {
	days := op.RequestLogRetentionDays()
	if days <= 0 {
		resp.Success(c, gin.H{"deleted": 0, "retention": 0})
		return
	}
	deleted, err := op.RequestLogDeleteBefore(c.Request.Context(), time.Now().AddDate(0, 0, -days))
	if err != nil {
		resp.Error(c, http.StatusInternalServerError, err.Error())
		return
	}
	resp.Success(c, gin.H{"deleted": deleted, "retention": days})
}

// listRequestLog 按条件分页返回持久化日志概览。
func listRequestLog(c *gin.Context) {
	result, err := op.RequestLogList(c.Request.Context(), parseLogQuery(c))
	if err != nil {
		resp.Error(c, http.StatusInternalServerError, err.Error())
		return
	}
	resp.Success(c, result)
}

// summaryRequestLog 按与列表相同的条件汇总调用数据。
func summaryRequestLog(c *gin.Context) {
	summary, err := op.RequestLogSummary(c.Request.Context(), parseLogQuery(c))
	if err != nil {
		resp.Error(c, http.StatusInternalServerError, err.Error())
		return
	}
	resp.Success(c, summary)
}

// statsRequestLog 返回持久化日志的存量情况。
func statsRequestLog(c *gin.Context) {
	stats, err := op.RequestLogStats(c.Request.Context())
	if err != nil {
		resp.Error(c, http.StatusInternalServerError, err.Error())
		return
	}
	resp.Success(c, stats)
}

// detailRequestLog 返回单条日志的完整内容, 含请求体与响应体。
func detailRequestLog(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		resp.Error(c, http.StatusBadRequest, "invalid log id")
		return
	}
	entry, err := op.RequestLogDetail(c.Request.Context(), id)
	if err != nil {
		resp.Error(c, http.StatusNotFound, "log not found")
		return
	}
	resp.Success(c, entry)
}

// parseLogQuery 读取列表与汇总共用的筛选条件; 非法数值按未设置处理。
func parseLogQuery(c *gin.Context) model.LogQuery {
	query := model.LogQuery{
		Status:  c.Query("status"),
		Model:   c.Query("model"),
		Channel: c.Query("channel"),
		Keyword: c.Query("keyword"),
	}
	if value, err := strconv.ParseInt(c.Query("start_at"), 10, 64); err == nil {
		query.StartAt = value
	}
	if value, err := strconv.ParseInt(c.Query("end_at"), 10, 64); err == nil {
		query.EndAt = value
	}
	if value, err := strconv.Atoi(c.Query("api_key_id")); err == nil {
		query.APIKeyID = value
	}
	if value, err := strconv.Atoi(c.Query("page")); err == nil {
		query.Page = value
	}
	if value, err := strconv.Atoi(c.Query("page_size")); err == nil {
		query.PageSize = value
	}
	return query
}

// getRequestBody 返回指定请求的原始请求体, 记录已出内存时回落到持久化日志。
func getRequestBody(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		resp.Error(c, http.StatusBadRequest, "invalid request id")
		return
	}
	resp.Success(c, relay.RequestBody(id))
}

// getResponseBody 返回指定请求当前保存的响应体, 记录已出内存时回落到持久化日志。
func getResponseBody(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		resp.Error(c, http.StatusBadRequest, "invalid request id")
		return
	}
	resp.Success(c, relay.ResponseBody(id))
}

// streamOverview 逐条发送建立连接时的概览及后续请求更新。
func streamOverview(c *gin.Context) {
	prepareSSE(c)
	snapshot, updates := relay.OpenRequestStream()
	defer relay.CloseRequestStream(updates)
	if len(snapshot) == 0 {
		// Flush a real SSE comment so proxies forward the empty-state response immediately.
		if _, err := c.Writer.Write([]byte(": connected\n\n")); err != nil {
			return
		}
		c.Writer.Flush()
	}
	for _, request := range snapshot {
		if err := sse.Encode(c.Writer, sse.Event{Event: "log", Data: request}); err != nil {
			return
		}
		c.Writer.Flush()
	}

	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-c.Request.Context().Done():
			return
		case <-heartbeat.C:
			if _, err := c.Writer.Write([]byte(": ping\n\n")); err != nil {
				return
			}
			c.Writer.Flush()
		case request, ok := <-updates:
			if !ok {
				return
			}
			if err := sse.Encode(c.Writer, sse.Event{Event: "log", Data: request}); err != nil {
				return
			}
			c.Writer.Flush()
		}
	}
}

// prepareSSE 设置实时日志连接需要的响应头。
func prepareSSE(c *gin.Context) {
	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
}
