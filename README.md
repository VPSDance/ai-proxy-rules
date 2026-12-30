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
| 按用途（含海外和中国） | `coding` 编程工具、`model` 模型平台与推理 API、`media` 音视频与图片生成 |
| 按地区和用途 | 在用途前加 `global-` 或 `cn-`，如 `global-coding`（海外编程工具）、`cn-model`（中国模型与 API） |
| 按单个服务 | 使用[支持的服务](#支持的服务)中括号内的名称，如 `openai`、`anthropic`、`deepseek` |

同一服务可以归入多个用途，每个合集都会包含该服务的完整规则。例如，订阅 `model` 会同时匹配 Perplexity 的模型 API 和搜索网页。

> 如果访问 jsDelivr 不稳定，可将地址中的 `cdn.jsdelivr.net` 替换为 `testingcf.jsdelivr.net`、`fastly.jsdelivr.net` 或 `cdn.jsdmirror.com`。

<details>
<summary>可选订阅：辅助工具与网络检测</summary>

以下规则需单独订阅，不包含在 `global`、`all` 等合集中。

- `tools`：Happy、Paseo、Orca 等 AI Agent 工具及第三方环境检测网站。
- `ip-check`：常用的 IP 查询和网络检测网站。

| 客户端 | 辅助工具 | 网络检测 |
| --- | --- | --- |
| Surge | [tools.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/custom/surge/tools.list) | [ip-check.list](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/custom/surge/ip-check.list) |
| Egern | [tools.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/custom/egern/tools.yaml) | [ip-check.yaml](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/custom/egern/ip-check.yaml) |
| sing-box | [tools.json](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/custom/sing-box/tools.json) | [ip-check.json](https://cdn.jsdelivr.net/gh/VPSDance/ai-proxy-rules@main/custom/sing-box/ip-check.json) |

</details>

## 分流顺序

规则从上往下匹配。单独设置某个服务时，把它的规则放在合集前面，并放在最终匹配规则之前。例如：`openai` → `global` → `MATCH`。

## 支持的服务

<!-- provider-list:start -->

<details>
<summary>海外 AI 服务: <code>global</code></summary>

- OpenAI / ChatGPT (`openai`) - `coding` `model`
- Anthropic / Claude (`anthropic`) - `coding` `model`
- Google AI / Gemini / AI Studio / NotebookLM / Antigravity (`google-ai`) - `coding` `model`
- xAI / Grok (`x-ai`) - `coding` `model`
- Meta AI / Llama / Muse (`meta-ai`) - `coding` `model`
- GitHub Copilot (`copilot`) - `coding`
- Cursor (`cursor`) - `coding`
- Perplexity (`perplexity`) - `model`
- OpenRouter (`openrouter`) - `model`
- Hugging Face (`huggingface`) - `model`
- Midjourney (`midjourney`) - `media`
- Suno (`suno`) - `media`
- 302.AI (`302-ai`) - `model`
- ACE Studio (`ace-studio`) - `media`
- Adobe Firefly (`adobe-firefly`) - `media`
- Agent Client Protocol / ACP (`acp`) - `coding`
- AIHubMix (`aihubmix`) - `model`
- AIVA (`aiva`) - `media`
- Akool (`akool`) - `media`
- Amazon Q Developer (`amazon-q`) - `coding`
- AnythingLLM (`anythingllm`) - `model`
- Arcads (`arcads`) - `media`
- Arena / LMArena (`lmarena`) - `model`
- Artificial Analysis (`artificial-analysis`)
- Augment Code (`augment-code`) - `coding`
- Azure Speech (`azure-speech`) - `media`
- Beatoven.ai (`beatoven`) - `media`
- Black Forest Labs / FLUX (`black-forest-labs`) - `media`
- Bolt.new (`bolt`) - `coding`
- Boomy (`boomy`) - `media`
- ByteDance AI / Trae / Coze / MarsCode / Dola / Cici (`bytedance-ai`) - `coding`
- BytePlus ModelArk (`byteplus-ai`) - `model` `media`
- Cartesia (`cartesia`) - `media`
- Cerebras (`cerebras`) - `model`
- Character.AI (`character-ai`)
- Chutes (`chutes`) - `model`
- Civitai (`civitai`) - `media`
- Cline (`cline`) - `coding`
- ClipDrop (`clipdrop`) - `media`
- Cloudflare AI (`cloudflare-ai`) - `model`
- CodeRabbit (`coderabbit`) - `coding`
- Cohere (`cohere`) - `model`
- ComfyUI (`comfyui`) - `media`
- Command Code (`command-code`) - `coding`
- Context7 (`context7`) - `coding`
- Continue (`continue`) - `coding`
- Creatify (`creatify`) - `media`
- CrewAI (`crewai`) - `coding`
- D-ID (`d-id`) - `media`
- Deepgram (`deepgram`) - `media`
- DeepInfra (`deepinfra`) - `model`
- Descript (`descript`) - `media`
- Devin / DeepWiki (`devin`) - `coding`
- Dia Browser (`dia-browser`)
- Dify (`dify`) - `coding`
- DomoAI (`domoai`) - `media`
- Dreamina (`dreamina`) - `media`
- Dubverse (`dubverse`) - `media`
- DuckDuckGo AI (`duck-ai`)
- DupDub (`dupdub`) - `media`
- Eigent (`eigent`)
- ElevenLabs (`elevenlabs`) - `media`
- Factory (`factory`) - `coding`
- fal.ai (`fal`) - `model` `media`
- Figma Weave / Weavy (`figma-weave`) - `media`
- Fireworks AI (`fireworks-ai`) - `model`
- Fish Audio (`fish-audio`) - `media`
- Flora (`flora`) - `media`
- Flova (`flova`) - `media`
- Gamma (`gamma`)
- Genspark (`genspark`)
- Google Cloud Text-to-Speech (`google-tts`) - `media`
- Google Flow (`google-flow`) - `media`
- Google Flow Music (`google-flow-music`) - `media`
- Grammarly (`grammarly`)
- Groq (`groq`) - `model`
- H2O.ai (`h2o-ai`) - `model`
- Hailuo AI (`hailuo-ai`) - `media`
- HappyHorse / HappyWan (`happyhorse`) - `media`
- Hedra (`hedra`) - `media`
- Hermes Agent (`hermes-agent`)
- HeyGen (`heygen`) - `media`
- Higgsfield (`higgsfield`) - `media`
- Ideogram (`ideogram`) - `media`
- Inflection / Pi (`inflection`)
- InVideo (`invideo`) - `media`
- Jasper (`jasper`)
- JetBrains AI / Grazie (`jetbrains-ai`) - `coding`
- Kie.ai (`kie-ai`) - `model` `media`
- Kilo (`kilo`) - `coding`
- Kiro (`kiro`) - `coding`
- Kits AI (`kits-ai`) - `media`
- Krea (`krea`) - `media`
- LangChain (`langchain`) - `coding`
- Leonardo AI (`leonardo-ai`) - `media`
- LM Studio (`lmstudio`) - `model`
- Loudly (`loudly`) - `media`
- LoudMe (`loudme`) - `media`
- Lovable (`lovable`) - `coding`
- Lovart (`lovart`) - `media`
- LTX Studio (`ltx-studio`) - `media`
- Luma AI (`luma-ai`) - `media`
- Magnific (`magnific`) - `media`
- Manus (`manus`) - `coding`
- Mirage / Captions (`mirage`) - `media`
- Mistral AI / Le Chat (`mistral-ai`) - `model`
- Mubert (`mubert`) - `media`
- Mureka (`mureka`) - `media`
- Murf AI (`murf`) - `media`
- MusicGPT (`musicgpt`) - `media`
- Noiz AI (`noiz`) - `media`
- NoteGPT (`notegpt`) - `media`
- NovelAI (`novelai`) - `model` `media`
- Novita AI (`novita-ai`) - `model`
- NVIDIA NIM (`nvidia-nim`) - `model`
- OiiOii (`oiioii`) - `media`
- Ollama (`ollama`) - `model`
- OpenArt (`openart`) - `media`
- OpenClaw / ClawHub (`openclaw`)
- OpenCode (`opencode`) - `coding`
- OpenSpec (`openspec`) - `coding`
- OpusClip (`opusclip`) - `media`
- Otter.ai (`otter-ai`)
- Phind (`phind`)
- Pika (`pika`) - `media`
- PixVerse (`pixverse`) - `media`
- Plannotator (`plannotator`) - `coding`
- Poe (`poe`) - `model`
- Pollo AI (`pollo-ai`) - `media`
- Qoder (`qoder`) - `coding`
- Rask AI (`rask`) - `media`
- Recraft (`recraft`) - `media`
- Replicate (`replicate`) - `model` `media`
- Replit (`replit`) - `coding`
- RunningHub (`runninghub`) - `model` `media`
- Runway (`runway`) - `media`
- SeaArt AI (`seaart`) - `media`
- Sider (`sider`)
- SkyReels (`skyreels`) - `media`
- SOUNDRAW (`soundraw`) - `media`
- Sourcegraph / Amp / Cody (`sourcegraph`) - `coding`
- Speechify (`speechify`) - `media`
- Stability AI (`stability-ai`) - `media`
- Submagic (`submagic`) - `media`
- Synthesia (`synthesia`) - `media`
- SYNTX (`syntx`) - `media`
- Tabnine (`tabnine`) - `coding`
- TapNow (`tapnow`) - `media`
- Together AI (`together-ai`) - `model`
- TopView (`topview`) - `media`
- Treblo (`treblo`) - `media`
- Tripo (`tripo3d`) - `media`
- Tunee (`tunee`) - `media`
- Typecast (`typecast`) - `media`
- TypeSafe / Jev (`typesafe`) - `model`
- Udio (`udio`) - `media`
- v0 (`v0`) - `coding`
- Vercel AI Gateway (`vercel-ai-gateway`) - `model`
- Vidnoz (`vidnoz`) - `media`
- Vidu (`vidu`) - `media`
- Viggle (`viggle`) - `media`
- Voyage AI (`voyage-ai`) - `model`
- Wan (`wan`) - `media`
- WaveSpeedAI (`wavespeed`) - `model` `media`
- Windsurf / Codeium (`windsurf`) - `coding`
- You.com (`you`) - `model`
- YouMind (`youmind`)
- Zed (`zed`) - `coding`

</details>

<details>
<summary>中国 AI 服务: <code>cn</code></summary>

- DeepSeek (`deepseek`): 深度求索 - `model`
- Alibaba Cloud Model Studio / Qwen / Qoder China (`alibaba-ai`): 阿里云百炼 / 通义千问 / Qoder 国内版 - `coding` `model`
- Moonshot AI / Kimi (`moonshot-ai`): 月之暗面 / Kimi - `coding` `model`
- Volcengine Ark / Doubao (`volcengine-ai`): 火山引擎方舟 / 豆包 - `model` `media`
- Tencent Hunyuan / Yuanbao / Yuanqi (`tencent-ai`): 腾讯混元 / 元宝 / 元器 - `model` `media`
- MiniMax (`minimax`): 稀宇科技 / 海螺 AI / 星野 - `model` `media`
- Zhipu AI / GLM (`zhipu-ai`): 智谱 AI / GLM - `model`
- Baidu Qianfan / ERNIE (`baidu-ai`): 百度千帆 / 文心一言 - `model`
- ByteDance AI (China) / Trae / Coze / MarsCode (`bytedance-ai-cn`): 字节跳动 / Trae / 扣子 / MarsCode - `coding`
- Jimeng AI (`jimeng`): 字节跳动即梦 AI - `media`
- Kling AI (`kling-ai`): 快手可灵 - `media`
- AI Indeed / Soiawork (`ai-indeed`): 实在智能
- AISpeech DUI (`aispeech`): 思必驰语音开放平台 - `media`
- Alibaba Cloud Speech (`alibaba-speech`): 阿里云智能语音交互 - `media`
- Ant Afu (`antafu`): 蚂蚁阿福
- Ask Diandian (`askdiandian`): 小红书点点
- Azure Speech (China) (`azure-speech-cn`): Azure 中国区语音 - `media`
- Baichuan AI (`baichuan-ai`): 百川智能 - `model`
- Baidu DuMate (`dumate`): 百度搭子
- Baidu Miaoda (`miaoda`): 百度秒哒 - `coding`
- Baidu Speech (`baidu-speech`): 百度智能云语音 - `media`
- Chatterfly (`chatterfly`): 腾讯 Chatterfly
- ClawHub (China) (`clawhub-cn`): ClawHub 中国镜像
- CodeBuddy / WorkBuddy (`codebuddy`): 腾讯代码助手 / WorkBuddy - `coding`
- Favonis (`favonis`): 云端通用智能体
- Haimian Music (`haimian`): 字节跳动海绵音乐 - `media`
- HappyHorse (China) (`happyhorse-cn`): 快乐小马 / HappyWan 中国版 - `media`
- Huawei Cloud MaaS (`huawei-maas`): 华为云 MaaS - `model`
- iFLYTEK Spark / Astron (`iflytek`): 讯飞星火 / 星辰 - `coding` `model`
- iFLYTEK Voice (`iflytek-voice`): 讯飞智作 / 讯飞语音 - `media`
- LiblibAI / LibTV (`liblib`): 哩布哩布 AI / LibTV - `media`
- LongCat (`longcat`): 美团 LongCat - `coding` `model`
- MCP World (`mcpworld`): MCP 服务目录 - `coding`
- Metaso (`metaso`): 秘塔 AI 搜索
- ModelScope (`modelscope`): 魔搭社区 - `model`
- Moyin (`moyin`): 魔音工坊 - `media`
- Mureka (China) (`mureka-cn`): Mureka 中国版 - `media`
- MusicBuddy (`musicbuddy`): 腾讯音乐智能创作平台 - `media`
- Nami AI (`nami`): 360 纳米 AI
- NetEase Tianyin (`netease-tianyin`): 网易天音 / X Studio - `media`
- Peiyin Shenqi (`peiyinshenqi`): 配音神器 - `media`
- Peiyine (`peiyine`): 配音鹅 - `media`
- PPIO (`ppio`): 派欧云 - `model`
- RunningHub (China) (`runninghub-cn`): RunningHub 中国版 - `model` `media`
- RWKV (`rwkv`): RWKV 大模型 - `model`
- Seko (`seko`): 商汤 Seko - `media`
- SenseAvatar (`senseavatar`): 商汤如影 - `media`
- SenseNova (`sensenova`): 商汤日日新 - `model`
- Shunjing AI (`shunjing`): 瞬境 AI - `media`
- SiliconFlow (`siliconflow`): 硅基流动 - `model`
- StepFun (`stepfun`): 阶跃星辰 - `model`
- Tabbit (`tabbit`): 美团页问
- TapNow (China) (`tapnow-cn`): TapNow 中国版 - `media`
- Tencent Cloud Speech (`tencent-speech`): 腾讯云语音合成 / 声音复刻 - `media`
- Tencent SkillHub (`skillhub`): 腾讯 SkillHub
- Tiangong AI (`tiangong`): 天工 AI
- Unisound (`unisound`): 云知声
- Updream (`updream`): 哔哩哔哩 Updream - `media`
- Vidu (China) (`vidu-cn`): 生数科技 Vidu - `media`
- Wan (China) (`wan-cn`): 阿里通义万相 - `media`
- Xiaomi AI / MiMo (`xiaomi-ai`): 小米 AI / MiMo - `model`
- Xinghui (`xinghui`): 星绘 - `media`
- Youdao AI / Token Plan / QAnything (`youdao`): 网易有道模型服务 / 知识库问答 - `model`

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
