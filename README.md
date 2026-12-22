# AI Proxy Rules

[![daily sync](https://img.shields.io/github/actions/workflow/status/VPSDance/ai-proxy-rules/generate.yml?branch=main&label=daily%20sync)](https://github.com/VPSDance/ai-proxy-rules/actions/workflows/generate.yml)
[![providers](https://img.shields.io/github/directory-file-count/VPSDance/ai-proxy-rules/data/sources?type=file&extension=yaml&label=providers)](./STATUS.md)
[![last update](https://img.shields.io/github/last-commit/VPSDance/ai-proxy-rules/main?label=last%20update)](https://github.com/VPSDance/ai-proxy-rules/commits/main)

AI 服务分流规则集，每日自动更新。整合多源规则，自动比对补漏，结合官方文档纠错。可按地区、用途或单个服务订阅，适配 Clash / Mihomo、sing-box、Surge、Surfboard、Shadowrocket、Loon、Stash、Quantumult X 和 Egern。

## 规则订阅

复制下表中对应的链接地址，添加到客户端的规则集订阅中。只需分流海外 AI 服务时，选择 `global` 即可。

| 客户端 | 海外（`global`） | 中国（`cn`） | 全部（`all`） |
| --- | --- | --- | --- |
| Clash / Mihomo | [global.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/clash/global.yaml) | [cn.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/clash/cn.yaml) | [all.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/clash/all.yaml) |
| sing-box | [global.json](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/sing-box/global.json) | [cn.json](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/sing-box/cn.json) | [all.json](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/sing-box/all.json) |
| Surge | [global.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/surge/global.list) | [cn.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/surge/cn.list) | [all.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/surge/all.list) |
| Surfboard | [global.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/surfboard/global.list) | [cn.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/surfboard/cn.list) | [all.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/surfboard/all.list) |
| Shadowrocket | [global.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/shadowrocket/global.list) | [cn.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/shadowrocket/cn.list) | [all.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/shadowrocket/all.list) |
| Loon | [global.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/loon/global.list) | [cn.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/loon/cn.list) | [all.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/loon/all.list) |
| Stash | [global.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/stash/global.list) | [cn.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/stash/cn.list) | [all.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/stash/all.list) |
| Quantumult X | [global.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/quantumult-x/global.list) | [cn.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/quantumult-x/cn.list) | [all.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/quantumult-x/all.list) |
| Egern | [global.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/egern/global.yaml) | [cn.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/egern/cn.yaml) | [all.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/egern/all.yaml) |

按用途或单个服务订阅时，只需替换文件名中的 `global`，保留目录和扩展名。例如，订阅 Claude 的 Clash / Mihomo 规则，把 `global.yaml` 改为 [anthropic.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/clash/anthropic.yaml)。

| 订阅范围 | 规则集名称 |
| --- | --- |
| 按用途（含海外和中国） | `coding` 编程工具、`model` 模型与 API、`media` 音视频与图片生成 |
| 按地区和用途 | 在用途前加 `global-` 或 `cn-`，如 `global-coding`（海外编程工具）、`cn-model`（中国模型与 API） |
| 按单个服务 | 使用[支持的服务](#支持的服务)中括号内的名称，如 `openai`、`anthropic`、`deepseek` |

用途按服务划分，同一服务的完整规则可能出现在多个合集中。例如，`coding` 和 `model` 都包含 OpenAI 的规则，两者都会匹配 ChatGPT。

> 如果访问 jsDelivr 不稳定，可将地址中的 `cdn.jsdelivr.net` 替换为 `testingcf.jsdelivr.net`、`fastly.jsdelivr.net` 或 `cdn.jsdmirror.com`。

## 分流顺序

规则从上往下匹配。要让 OpenAI 单独走一个策略组，请把 `openai` 放在 `global` 前面，否则 OpenAI 会先匹配海外合集。

以 Clash / Mihomo 为例，将下面的条目合并到现有配置中，把 `AI-US` 和 `AI-OVERSEAS` 换成自己的节点或策略组名称。两条分流规则都要放在兜底规则（`MATCH`）之前。

```yaml
rule-providers:
  openai:
    type: http
    behavior: classical
    url: https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/clash/openai.yaml
    path: ./ruleset/openai.yaml
    interval: 86400
  global:
    type: http
    behavior: classical
    url: https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/rules/clash/global.yaml
    path: ./ruleset/global.yaml
    interval: 86400

rules:
  - RULE-SET,openai,AI-US        # OpenAI
  - RULE-SET,global,AI-OVERSEAS  # 其余海外 AI 服务
```

## 支持的服务

<!-- provider-list:start -->

<details>
<summary>海外 AI 服务: <code>global</code></summary>

- OpenAI / ChatGPT (`openai`) - `coding` `model`
- Anthropic / Claude (`anthropic`) - `coding` `model`
- Google AI / Gemini / AI Studio / NotebookLM / Antigravity (`google-ai`) - `coding` `model`
- xAI / Grok (`x-ai`)
- Meta AI / Llama / Muse (`meta-ai`) - `coding` `model`
- Mistral AI / Le Chat (`mistral-ai`) - `model`
- Cohere (`cohere`) - `model`
- Arena / LMArena (`lmarena`) - `model`
- AnythingLLM (`anythingllm`) - `model`
- Artificial Analysis (`artificial-analysis`)
- Hugging Face (`huggingface`) - `model`
- Groq (`groq`) - `model`
- OpenRouter (`openrouter`) - `model`
- NVIDIA NIM (`nvidia-nim`) - `model`
- Vercel AI Gateway (`vercel-ai-gateway`) - `model`
- Voyage AI (`voyage-ai`) - `model`
- AIHubMix (`aihubmix`) - `model`
- 302.AI (`302-ai`) - `model`
- Together AI (`together-ai`) - `model`
- Fireworks AI (`fireworks-ai`) - `model`
- Novita AI (`novita-ai`) - `model`
- Replicate (`replicate`) - `model` `media`
- fal.ai (`fal`) - `model` `media`
- WaveSpeedAI (`wavespeed`) - `model` `media`
- BytePlus ModelArk (`byteplus-ai`) - `model` `media`
- Kie.ai (`kie-ai`) - `model` `media`
- DeepInfra (`deepinfra`) - `model`
- Cerebras (`cerebras`) - `model`
- Chutes (`chutes`) - `model`
- Cloudflare AI (`cloudflare-ai`) - `model`
- H2O.ai (`h2o-ai`) - `model`
- Ollama (`ollama`) - `model`
- LM Studio (`lmstudio`) - `model`
- GitHub Copilot (`copilot`) - `coding`
- Cursor (`cursor`) - `coding`
- Zed (`zed`) - `coding`
- Windsurf / Codeium (`windsurf`) - `coding`
- JetBrains AI / Grazie (`jetbrains-ai`) - `coding`
- Augment Code (`augment-code`) - `coding`
- Command Code (`command-code`) - `coding`
- OpenCode (`opencode`) - `coding`
- Cline (`cline`) - `coding`
- Kilo (`kilo`) - `coding`
- Qoder (`qoder`) - `coding`
- Factory (`factory`) - `coding`
- Sourcegraph / Amp / Cody (`sourcegraph`) - `coding`
- Tabnine (`tabnine`) - `coding`
- Replit (`replit`) - `coding`
- Amazon Q Developer (`amazon-q`) - `coding`
- Kiro (`kiro`) - `coding`
- ByteDance AI / Trae / Coze / MarsCode / Dola / Cici (`bytedance-ai`) - `coding`
- Devin / DeepWiki (`devin`) - `coding`
- Context7 (`context7`) - `coding`
- OpenSpec (`openspec`) - `coding`
- v0 (`v0`) - `coding`
- Bolt.new (`bolt`) - `coding`
- Lovable (`lovable`) - `coding`
- Continue (`continue`) - `coding`
- CodeRabbit (`coderabbit`) - `coding`
- Manus (`manus`) - `coding`
- Dify (`dify`) - `coding`
- LangChain (`langchain`) - `coding`
- CrewAI (`crewai`) - `coding`
- Midjourney (`midjourney`) - `media`
- Stability AI (`stability-ai`) - `media`
- Black Forest Labs / FLUX (`black-forest-labs`) - `media`
- Ideogram (`ideogram`) - `media`
- Adobe Firefly (`adobe-firefly`) - `media`
- Leonardo AI (`leonardo-ai`) - `media`
- Recraft (`recraft`) - `media`
- Lovart (`lovart`) - `media`
- OpenArt (`openart`) - `media`
- ClipDrop (`clipdrop`) - `media`
- ComfyUI (`comfyui`) - `media`
- Civitai (`civitai`) - `media`
- Suno (`suno`) - `media`
- Udio (`udio`) - `media`
- Google Flow Music (`google-flow-music`) - `media`
- Mureka (`mureka`) - `media`
- Treblo (`treblo`) - `media`
- MusicGPT (`musicgpt`) - `media`
- Tunee (`tunee`) - `media`
- SOUNDRAW (`soundraw`) - `media`
- Beatoven.ai (`beatoven`) - `media`
- Loudly (`loudly`) - `media`
- AIVA (`aiva`) - `media`
- LoudMe (`loudme`) - `media`
- Runway (`runway`) - `media`
- Google Flow (`google-flow`) - `media`
- Pika (`pika`) - `media`
- Luma AI (`luma-ai`) - `media`
- Dreamina (`dreamina`) - `media`
- Hailuo AI (`hailuo-ai`) - `media`
- Vidu (`vidu`) - `media`
- PixVerse (`pixverse`) - `media`
- Higgsfield (`higgsfield`) - `media`
- Wan (`wan`) - `media`
- OiiOii (`oiioii`) - `media`
- TapNow (`tapnow`) - `media`
- Krea (`krea`) - `media`
- LTX Studio (`ltx-studio`) - `media`
- SkyReels (`skyreels`) - `media`
- InVideo (`invideo`) - `media`
- TopView (`topview`) - `media`
- DomoAI (`domoai`) - `media`
- Flova (`flova`) - `media`
- Viggle (`viggle`) - `media`
- SeaArt AI (`seaart`) - `media`
- Vidnoz (`vidnoz`) - `media`
- HeyGen (`heygen`) - `media`
- Synthesia (`synthesia`) - `media`
- Descript (`descript`) - `media`
- Phind (`phind`)
- Gamma (`gamma`)
- Perplexity (`perplexity`)
- You.com (`you`)
- Genspark (`genspark`)
- Poe (`poe`)
- Character.AI (`character-ai`)
- Inflection / Pi (`inflection`)
- DuckDuckGo AI (`duck-ai`)
- Dia Browser (`dia-browser`)
- ElevenLabs (`elevenlabs`) - `media`
- Fish Audio (`fish-audio`) - `media`
- Murf AI (`murf`) - `media`
- DupDub (`dupdub`) - `media`
- Rask AI (`rask`) - `media`
- Cartesia (`cartesia`) - `media`
- Deepgram (`deepgram`) - `media`
- Speechify (`speechify`) - `media`
- Dubverse (`dubverse`) - `media`
- Noiz AI (`noiz`) - `media`
- Typecast (`typecast`) - `media`
- Google Cloud Text-to-Speech (`google-tts`) - `media`
- Azure Speech (`azure-speech`) - `media`
- Otter.ai (`otter-ai`)
- Grammarly (`grammarly`)
- Jasper (`jasper`)
- YouMind (`youmind`)
- OpenClaw / ClawHub (`openclaw`)
- Hermes Agent (`hermes-agent`)
- Eigent (`eigent`)

</details>

<details>
<summary>中国 AI 服务: <code>cn</code></summary>

- DeepSeek (`deepseek`): 深度求索 - `model`
- MiniMax (`minimax`): 稀宇科技 / 海螺 AI / 星野 - `model` `media`
- Moonshot AI / Kimi (`moonshot-ai`): 月之暗面 / Kimi - `coding` `model`
- StepFun (`stepfun`): 阶跃星辰 - `model`
- Zhipu AI / GLM (`zhipu-ai`): 智谱 AI / GLM - `model`
- SiliconFlow (`siliconflow`): 硅基流动 - `model`
- PPIO (`ppio`): 派欧云 - `model`
- LongCat (`longcat`): 美团 LongCat - `coding` `model`
- Tabbit (`tabbit`): 美团页问
- Kling AI (`kling-ai`): 快手可灵 - `media`
- Jimeng AI (`jimeng`): 字节跳动即梦 AI - `media`
- Vidu (China) (`vidu-cn`): 生数科技 Vidu - `media`
- Wan (China) (`wan-cn`): 阿里通义万相 - `media`
- Seko (`seko`): 商汤 Seko - `media`
- TapNow (China) (`tapnow-cn`): TapNow 中国版 - `media`
- LiblibAI / LibTV (`liblib`): 哩布哩布 AI / LibTV - `media`
- Moyin (`moyin`): 魔音工坊 - `media`
- iFLYTEK Voice (`iflytek-voice`): 讯飞智作 / 讯飞语音 - `media`
- Peiyine (`peiyine`): 配音鹅 - `media`
- Peiyin Shenqi (`peiyinshenqi`): 配音神器 - `media`
- Mureka (China) (`mureka-cn`): Mureka 中国版 - `media`
- Haimian Music (`haimian`): 字节跳动海绵音乐 - `media`
- MusicBuddy (`musicbuddy`): 腾讯音乐智能创作平台 - `media`
- NetEase Tianyin (`netease-tianyin`): 网易天音 / X Studio - `media`
- Azure Speech (China) (`azure-speech-cn`): Azure 中国区语音 - `media`
- Alibaba Cloud Speech (`alibaba-speech`): 阿里云智能语音交互 - `media`
- Baidu Speech (`baidu-speech`): 百度智能云语音 - `media`
- Tencent Cloud Speech (`tencent-speech`): 腾讯云语音合成 / 声音复刻 - `media`
- RWKV (`rwkv`): RWKV 大模型 - `model`
- Baidu Miaoda (`miaoda`): 百度秒哒 - `coding`
- CodeBuddy / WorkBuddy (`codebuddy`): 腾讯代码助手 / WorkBuddy - `coding`
- Baichuan AI (`baichuan-ai`): 百川智能 - `model`
- Metaso (`metaso`): 秘塔 AI 搜索
- SenseNova (`sensenova`): 商汤日日新 - `model`
- Huawei Cloud MaaS (`huawei-maas`): 华为云 MaaS - `model`
- Alibaba Cloud Model Studio / Qwen / Qoder China (`alibaba-ai`): 阿里云百炼 / 通义千问 / Qoder 国内版 - `coding` `model`
- ModelScope (`modelscope`): 魔搭社区 - `model`
- Baidu Qianfan / ERNIE (`baidu-ai`): 百度千帆 / 文心一言 - `model`
- Youdao AI / Token Plan / QAnything (`youdao`): 网易有道模型服务 / 知识库问答 - `model`
- iFLYTEK Spark / Astron (`iflytek`): 讯飞星火 / 星辰 - `coding` `model`
- Tencent Hunyuan / Yuanbao / Yuanqi (`tencent-ai`): 腾讯混元 / 元宝 / 元器 - `model` `media`
- Volcengine Ark / Doubao (`volcengine-ai`): 火山引擎方舟 / 豆包 - `model` `media`
- ByteDance AI (China) / Trae / Coze / MarsCode (`bytedance-ai-cn`): 字节跳动 / Trae / 扣子 / MarsCode - `coding`
- Xiaomi AI / MiMo (`xiaomi-ai`): 小米 AI / MiMo - `model`

</details>

<!-- provider-list:end -->

## 更新与维护

规则每日自动更新，详见[同步状态](STATUS.md)。欢迎参考[贡献指南](CONTRIBUTING.md)参与完善。

## 参考来源

- [v2fly/domain-list-community](https://github.com/v2fly/domain-list-community)
- [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat)
- [SkywalkerJi/Clash-Rules](https://github.com/SkywalkerJi/Clash-Rules)
- [xiaolai/anthropic-claude-surge-rules-set](https://github.com/xiaolai/anthropic-claude-surge-rules-set)
- [Net Coffee Claude](https://ip.net.coffee/claude/site.html)
- [Anthropic IP 地址](https://platform.claude.com/docs/en/api/ip-addresses)
- [BGP Toolkit · 160.79.104.0/23](https://bgp.he.net/net/160.79.104.0/23#_dnsrecords)
- [BGP Toolkit · 2607:6bc0::/48](https://bgp.he.net/net/2607:6bc0::/48#_dnsrecords)
