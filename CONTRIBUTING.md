# Contributing

欢迎补充新的 AI 服务规则、修复上游变更、增加客户端格式。

## 新增或修改 Provider

主要维护入口是 `data/sources/<provider>.yaml`。`<provider>` 使用小写 + 连字符，并和文件名保持一致。

最小示例：

```yaml
provider: foo-ai
name: Foo AI
description: Foo AI services.
groups:
  - name: Core
    include:
      domainSuffix:
        - foo.ai
      processName:
        - Foo.exe
        - Foo
```

`processName` 使用精确匹配。桌面应用在不同平台上的进程名可能不同，请只添加已确认的名称，并分别列出 Windows、macOS 和 Linux 变体；不要添加 `node`、`python`、`java` 等通用运行时进程。

Provider 默认属于 `global`，中国 AI API 平台请显式设置 `scope: cn`。`all` 包含全部服务，`global` 和 `cn` 按地区聚合。`coding` / `model` / `media` 包含两个地区的对应服务；只需要某个地区时，使用 `global-` 或 `cn-` 前缀，例如 `cn-model`。

如果有公开规则来源，可以放到 `sources` 里自动同步：

```yaml
sources:
  - name: v2fly
    type: remote-text
    url: https://cdn.jsdelivr.net/gh/v2fly/domain-list-community@master/data/foo-ai
    parser: domain-list-community
groups:
  - name: Core
    fromSource: true
```

常用 parser：

- `classical`：Surge / Clash classical 规则，如 `DOMAIN-SUFFIX,foo.ai`
- `clash-yaml`：带 `payload:` 的 YAML 规则
- `domain-list-community`：v2fly/domain-list-community 格式

如果上游包含无关规则，用 `patch.remove` 剔除。对容易被误删的手工规则或 patch，请加简短注释说明原因。

## 自动发现与清理

默认的 `pnpm sync` 会将 v2fly 的 `category-ai-!cn`、`category-ai-cn` 与 MetaCubeX 发布的同名列表逐条比对，写入 [自动补充清单](data/providers/_discovery.json)。两者有共同来源，交叉检查的是地区、域名和匹配方式是否一致。局部同步不刷新这份清单，`pnpm generate` 可离线重建规则。

- 只补充域名。跳过已覆盖、与 `patch.remove` 冲突、会扩大已有域名范围、地区冲突、共享托管后缀、带广告或遥测标签的条目。名称中含 `test`、`dev`、`stg` 不作为排除依据。自动补充不改动原有服务规则或 IP。
- 归属到具体服务需要地区相同，域名的注册名称同时匹配服务 ID 或别名和该服务已有的域名后缀。匹配时可识别环境后缀、地区别名和已验证的域名系列（如 `cozetest*.cn` 对应 `coze-cn`）。其他条目只进入地区合集和 `all`，不猜测用途。
- 新增要求两个来源在同一地区给出相同规则。若两个地区的域名范围重叠，保留原有地区归属；没有归属的冲突条目暂不新增。
- 只有原地区的两个来源都不再收录，且连续两次有效同步跨越两个 UTC 日期，才撤回补充规则。任一来源恢复即重置记录。若手工规则已接管或明确排除，则直接移出补充清单。
- 下载失败、任一地区交集少于 50 条、匹配率低于 70%，或交集数量较上次变化超过 30% 时，沿用上次清单，下次全量同步自动重试。没有可用清单时会报错。
- 另按地区检查补充规则。若一次将失去超过 30% 的原有覆盖，保留上次清单并在 Actions 中告警。新增条目不抵消损失，手工接管、明确排除和等效后缀覆盖不计入损失。

每个上游请求最多尝试 3 次，单次超时 15 秒。网络错误、HTTP 408 / 429 / 5xx、空白或 HTML 错页等会在 1 秒、2 秒后重试。上游要求等待更久时遵循 `Retry-After`；超过 30 秒则本轮直接回退。其他 HTTP 4xx 不重试。重试成功只留普通日志。分类一致性和数量检查不重复下载整份清单。

正常增删自动完成，无需逐条确认。上游请求最终失败、返回空白或 HTML 错页、分类校验失败时，GitHub Actions 会在运行摘要和警告注解中记录原因及回退情况。使用缓存或上次清单时工作流可以成功；无可用回退数据或 `pnpm guard` 未通过时，工作流失败并停止自动提交。

## 本地检查

提交前建议跑：

```bash
pnpm install
pnpm sync
pnpm guard
pnpm check
pnpm check:metadata
pnpm check:readme
pnpm test
pnpm generate
pnpm status
```

局部调试可用 `pnpm generate --provider 'openai,anthropic'`，只更新指定服务的文件。提交前运行 `pnpm generate` 重建全部合集。

`pnpm guard` 检查单个服务的规则数是否下降超过 30%、是否引入高风险域名后缀，以及[关键域名和 IP](scripts/checks/coverage.ts) 是否仍由对应服务覆盖。域名可以精确匹配或由父域后缀覆盖，单个 IP 必须保留原有的 `/32`。检查失败时先核对上游和生成结果，确认覆盖需求已变化后再调整清单。

新增 provider 时，同时更新 `README.md` 的规则覆盖范围列表。

## 新增客户端格式

1. 在 `scripts/types.ts` 的 `formats` 里加入格式名。
2. 在 `scripts/generators/index.ts` 增加渲染逻辑。
3. 在 `tests/generators.test.ts` 加断言。
4. 更新 README 的客户端格式列表。
