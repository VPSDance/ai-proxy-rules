# Sentry 遥测域名与 AI 服务分流

核对日期：2026-12-22

[OpenAI 独立订阅](../../rules/clash/openai.yaml)已单独覆盖以下四个主机，无需依赖 Anthropic 或海外合集。

| 主机 | 依据 |
| --- | --- |
| `o207216.ingest.sentry.io`、`o33249.ingest.sentry.io` | [OpenAI 网络建议](https://help.openai.com/en/articles/9247338) |
| `o33249.ingest.us.sentry.io` | [Codex 反馈模块](https://github.com/openai/codex/blob/60e462e471293ffa52979f952f997ada84806944/codex-rs/feedback/src/lib.rs#L71) |
| `o207216.ingest.us.sentry.io` | [v2fly](https://github.com/v2fly/domain-list-community/blob/master/data/openai) 和 [MetaCubeX](https://github.com/MetaCubeX/meta-rules-dat/blob/meta/geo/geosite/openai.list) 均收录上述四个主机 |

[Anthropic 独立订阅](../../rules/clash/anthropic.yaml)只用 `sentry` 关键词兜底，覆盖整个 `sentry.io` 域及其子域，包括 [v2fly 标注的 Claude Code 主机](https://github.com/v2fly/domain-list-community/blob/master/data/anthropic) `o1158394.ingest.us.sentry.io`。该关键词也会匹配上述 OpenAI 主机。若两者使用不同策略，在按顺序匹配的客户端中可将 OpenAI 放在 Anthropic 前面。

## 仅用 sentry.io 后缀的覆盖范围

- [事件接收](https://docs.sentry.io/security-legal-pii/security/ip-ranges/#event-ingestion)：覆盖根域和区域子域，包括欧盟的 `o<number>.ingest.de.sentry.io`，但不覆盖旧入口 `app.getsentry.com`。区域格式存在，不代表 OpenAI 已在该区部署。
- [浏览器 SDK](https://docs.sentry.io/platforms/javascript/install/loader/)：`js.sentry-cdn.com` 和 `browser.sentry-cdn.com` 分发脚本，不是事件接收地址。Anthropic 的 `sentry` 关键词还能匹配这两个主机和上述旧入口，也可能匹配无关应用。
- [自定义转发](https://docs.sentry.io/platforms/javascript/configuration/options/#tunnel)：应用可以通过自身域名或其他地址上报。域名中不含 `sentry` 时，后缀和关键词都可能匹配不到，应核对实际请求主机是否已由业务域名规则覆盖。

建议保留现有覆盖。新增精确主机时，优先核对服务方文档、公开源码或能确认应用来源的请求日志；不因 Sentry 支持某种地址格式就批量推导其他区域主机。
