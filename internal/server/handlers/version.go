package handlers

import (
	"net/http"

	"github.com/bestruirui/octopus/internal/conf"
	"github.com/bestruirui/octopus/internal/server/middleware"
	"github.com/bestruirui/octopus/internal/server/resp"
	"github.com/bestruirui/octopus/internal/server/router"
	"github.com/gin-gonic/gin"
)

type versionResponse struct {
	Version   string `json:"version"`    // 构建时写入的版本号。
	Commit    string `json:"commit"`     // 构建时写入的提交号。
	BuildTime string `json:"build_time"` // 构建时间。
	Repo      string `json:"repo"`       // 当前构建对应的代码仓库, 设置页直接展示。
}

func init() {
	router.NewGroupRouter("/api/v1/version").
		Use(middleware.Auth()).
		AddRoute(
			router.NewRoute("", http.MethodGet).
				Handle(getVersion),
		)
}

// getVersion 返回当前二进制的构建信息, 供设置页展示。
func getVersion(c *gin.Context) {
	resp.Success(c, versionResponse{
		Version:   conf.Version,
		Commit:    conf.Commit,
		BuildTime: conf.BuildTime,
		Repo:      conf.Repo,
	})
}
