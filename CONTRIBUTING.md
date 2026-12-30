# Contributing

欢迎补充新的 AI 服务规则、修复上游变更、增加客户端格式。

## 新增或修改 Provider

修改 `data/sources/<provider>.yaml`，不要直接编辑生成的 `data/providers/` 和 `rules/`。`provider` 与文件名（不含扩展名）一致，使用小写字母、数字和连字符。

配置示例：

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

- `scope` 默认为 `global`，中国 AI 服务设置为 `cn`。
- `categories` 按用途填写，可选 `coding`、`model`、`media`，例如 `categories: [coding, model]`。没有合适的分类时省略。
- `processName` 只列出各平台已确认的进程名，精确匹配。不要添加 `node`、`python`、`java` 等通用运行时。

新增服务时，同步更新 README 的[支持的服务](README.md#支持的服务)列表。

如需同步上游规则，在 `sources` 中配置来源，并在对应的分组中设置 `fromSource: true`，参见 [字节跳动中国区配置](data/sources/bytedance-ai-cn.yaml)。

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
pnpm check:formats
pnpm status
```

只调试单个服务时，可依次运行 `pnpm sync --provider openai` 和 `pnpm generate --provider openai`。局部生成不会更新合集，提交前请运行完整检查。

如果 `pnpm guard` 报错，请对照上游和生成结果排查误删或误匹配。

## 新增客户端格式

1. 在 `scripts/types.ts` 的 `formats` 里加入格式名。
2. 在 `scripts/generators/index.ts` 增加渲染逻辑。
3. 在 `tests/generators.test.ts` 加断言。
4. 在 README 的[规则订阅](README.md#规则订阅)中补充订阅地址。
