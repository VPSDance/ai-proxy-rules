# Datadog 遥测域名与 AI 服务分流

核对日期：2026-12-22

[OpenAI](../../rules/clash/openai.yaml) 和 [Anthropic](../../rules/clash/anthropic.yaml) 分别通过两条精确规则和 `datadog` 关键词覆盖各自的已知入口。只匹配 `datadoghq.com` 后缀会漏掉表中三个浏览器入口：`browser-intake-datadoghq.com` 与 `datadoghq.com` 是不同的域名。

| 服务 | 主机 | 依据 |
| --- | --- | --- |
| OpenAI | `rum.browser-intake-datadoghq.com` | [ChatGPT 网络建议](https://help.openai.com/en/articles/9247338) |
| OpenAI | `browser-intake-datadoghq.com` | [v2fly](https://github.com/v2fly/domain-list-community/blob/master/data/openai) 和 [MetaCubeX](https://github.com/MetaCubeX/meta-rules-dat/blob/meta/geo/geosite/openai.list) 收录的 US1 入口 |
| Claude Code | `http-intake.logs.us5.datadoghq.com` | [Claude Code 网络配置](https://code.claude.com/docs/en/network-config)：可选运行遥测 |
| Claude Code | `browser-intake-us5-datadoghq.com` | [Claude Code 网络配置](https://code.claude.com/docs/en/network-config)：可选错误报告 |

9 种客户端格式的 `global`、`all`、`coding`、`model`、`global-coding` 和 `global-model` 均覆盖表中四个主机。`openai` 单独订阅只匹配表中两个 OpenAI 地址；`anthropic` 的 `datadog` 关键词也会匹配这两个地址。

## 其他可能的请求

- **版本与区域**：[浏览器 SDK 测试](https://github.com/DataDog/browser-sdk/blob/087fbe3be98cb61bb44d568f06d97416762fa8c3/packages/browser-core/src/domain/intakeSites.spec.ts#L11-L36)列出了旧版的 `rum.`、`logs.` 和 `replay.` 前缀。[SDK 站点表](https://docs.datadoghq.com/real_user_monitoring/setup/#supported-endpoints-for-sdk-domains)和[日志 API](https://docs.datadoghq.com/api/latest/logs/#send-logs)还列出欧洲、亚太和美国政府站点。政府站点如 `browser-intake-ddog-gov.com`、`http-intake.logs.ddog-gov.com` 不含 `datadog`。
- **脚本与配置**：`www.datadoghq-browser-agent.com` 可用于[加载浏览器 SDK](https://docs.datadoghq.com/real_user_monitoring/setup/install/?platform=browser)；启用[远程配置](https://docs.datadoghq.com/real_user_monitoring/setup/#supported-endpoints-for-sdk-domains)时还可能访问 `sdk-configuration.browser-intake-datadoghq.com`。这些不是事件接收地址。
- **性能分析**：[浏览器 SDK 的配额检查](https://github.com/DataDog/browser-sdk/blob/087fbe3be98cb61bb44d568f06d97416762fa8c3/packages/browser-rum/src/domain/profiling/quotaCheck.ts)可使用 `quota.` 子域。例如 `quota.browser-intake-datadoghq.com` 会命中 `global` 的关键词兜底，不会命中 `openai` 的精确规则。未找到 OpenAI 使用该主机的证据。
- **自定义转发**：[浏览器 SDK 支持由应用转发请求](https://docs.datadoghq.com/real_user_monitoring/guide/proxy-rum-data/)，此时应核对客户端实际连接的域名。

保留 OpenAI 的两条精确规则和 Anthropic 的 `datadog` 关键词兜底。后者也会匹配 OpenAI 和其他应用的请求。仅凭共享接收主机不能判断来源应用；没有服务方文档、源码或进程日志佐证时，不把其他区域和配置域名批量归给某一家服务。
