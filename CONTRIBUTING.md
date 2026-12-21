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
