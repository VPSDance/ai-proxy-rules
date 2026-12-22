# AI 配音、语音合成与声音克隆

核对日期：2026-12-22 · 规则基线：`9966e63`

按精确域名、后缀和关键词比对 [all](../../rules/surge/all.list)、[global](../../rules/surge/global.list)、[cn](../../rules/surge/cn.list)、[media](../../rules/surge/media.list)、[global-media](../../rules/surge/global-media.list) 和 [cn-media](../../rules/surge/cn-media.list)。下列候选在当时的全量规则中均未命中。证据来自官方文档、SDK 和网页公开资源，未登录或实际付费合成。

## 已有服务的语音入口

| 归属 | 建议精确匹配 | 用途与依据 |
| --- | --- | --- |
| [豆包语音](../../data/sources/volcengine-ai.yaml) | `openspeech.bytedance.com`、`voice.cn-beijing.volces.com` | [声音复刻 V3](https://docs.volcengine.com/docs/doubao-voice/sound-replica-api-v3?lang=zh) 的合成和复刻使用前者。Seed TTS 3.0 的[双向流式合成](https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-websocket?lang=zh)与[音色注册](https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-voice-cloning-register?lang=zh)使用后者。两者均不在 `doubao.com` 下。 |
| [MiniMax](../../data/sources/minimax.yaml) | `cdn.hailuo.ai` | [海外音频页](https://www.minimax.io/audio)从该主机的 `/hailuo-voice-web/` 加载脚本和样式。[国内页面](https://www.minimax.cn/audio)使用已覆盖的 `cdn.hailuoai.com`。两者拼写不同。 |

豆包音色注册文档还把 `x.bytespeech.com` 写在 `demo_audio` 示例中，路径已打码。可作为试听候选，尚不能确定实际返回的域名。MiniMax 的 [API 和克隆试听文件](https://platform.minimax.io/docs/api-reference/voice-cloning-clone)（`api.minimax.io`、`filecdn.minimax.chat`）已随 `minimax` 进入 `cn-media`，并不随 [Hailuo 海外视频](../../data/sources/hailuo-ai.yaml)进入 `global-media`。

## 第一批：直接用于配音、翻译和克隆的六家服务

独立品牌用域名后缀，跨品牌资源用精确主机。以下按创作流程和证据完整性排序，不是市场份额排名。

| 品牌后缀或服务 | 覆盖场景与依据 |
| --- | --- |
| `fish.audio` | [Fish Audio 合成 API](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech) 使用 `api.fish.audio`，支持[即时声音克隆](https://docs.fish.audio/developer-guide/sdk-guide/cookbook/instant-voice-cloning)。[官网](https://fish.audio/) 还引用 `public-platform.r2.fish.audio` 和 `platform.r2.fish.audio`。 |
| `murf.ai` | [配音工作台](https://dub.murf.ai/)、[合成 API](https://murf.ai/api/docs/api-reference/text-to-speech/generate) 的 `api.murf.ai` 和[流式合成](https://murf.ai/api/docs/text-to-speech/streaming)的 `global.api.murf.ai`、`in.api.murf.ai`。 |
| `dupdub.com` | [视频译配](https://www.dupdub.com/video-translation)、[声音克隆](https://www.dupdub.com/voice-cloning)和[官网配置](https://www.dupdub.com/)中的工作台、网关与文件授权主机 `app.dupdub.com`、`moyin-gateway.dupdub.com`、`tts-files.dupdub.com`。 |
| `rask.ai` | [Rask 视频译配](https://www.rask.ai/)使用 `app.rask.ai` 和 `static.rask.ai`，适合多语言短剧。 |
| `moyin.com`（中国） | [魔音工坊](https://www.moyin.com/)引用 `moyin-gateway.moyin.com`，脚本和样式来自 `tc-nj-backend-ms-pub-cdn.mobvoi.com`，建议额外精确匹配。`mobvoi-speech-public.mobvoi.com` 在首页仅见 DNS 预取，不能据此认定是成品下载地址。 |
| 讯飞语音（中国，精确主机见下） | [讯飞智作](https://peiyin.xunfei.cn/)及开放平台。建议独立为 `iflytek-voice`，避免给[现有讯飞规则](../../data/sources/iflytek.yaml)整体加媒体分类，连带引入编程和 MaaS 接口。 |

讯飞语音可按以下四组核对，尤其要区分训练和合成：

- [讯飞智作](https://peiyin.xunfei.cn/)：`peiyin.xunfei.cn`、`openstorage.xfyousheng.com`、`static-openstorage.xfyousheng.com`、`avatarcdn.xfyousheng.com`，分别覆盖页面及其图标、样片、脚本等资源。
- [在线合成](https://www.xfyun.cn/doc/tts/online_tts/API.html)和[长文本合成](https://www.xfyun.cn/doc/tts/long_text_tts/API.html)：`tts-api.xfyun.cn`、`api-dx.xf-yun.com`。
- [超拟人合成](https://www.xfyun.cn/doc/spark/super%20smart-tts.html)：`cbm01.cn-huabei-1.xf-yun.com`。
- [一句话复刻](https://www.xfyun.cn/doc/spark/voiceclone.html)：鉴权 `avatar-hci.xfyousheng.com`、训练 `opentrain.xfyousheng.com`、合成 `cn-huabei-1.xf-yun.com`。最后一项只匹配主机本身，后缀会覆盖同区域其他业务。

## 第二批：语音 API 和配音工具

| 服务 | 域名与依据 |
| --- | --- |
| `cartesia.ai` | [实时语音合成](https://docs.cartesia.ai/api-reference/tts/websocket)和[声音克隆](https://docs.cartesia.ai/api-reference/voices/clone)共用 `api.cartesia.ai`，另有[试听工作台](https://play.cartesia.ai/)。 |
| `deepgram.com` | [Aura 语音合成](https://developers.deepgram.com/docs/text-to-speech)和[语音转写](https://developers.deepgram.com/docs/pre-recorded-audio)分别使用 `api.deepgram.com` 的 `/v1/speak` 与 `/v1/listen`，按域名无法分开。 |
| Speechify | [开发者文档](https://docs.speechify.ai/llms.txt)列出 `speechify.ai` 下的主站、控制台、API 和美欧分区。`speechify.com` 是单独的阅读产品。 |
| Dubverse、Noiz、Typecast | [Dubverse](https://dubverse.ai/) 的工作台和合成示例在 `dubverse.ai` 下；Noiz 的[语音合成](https://docs.noiz.ai/api-documentation/text-to-speech)和[声音克隆](https://docs.noiz.ai/api-documentation/voices)共用 `noiz.ai`；[Typecast](https://typecast.ai/) 的工作台与静态资源在 `typecast.ai` 下。 |
| 配音鹅、配音神器 | [配音鹅](https://www.peiyine.com/)使用 `peiyine.com` 和 `txcdn.peiyinapp.com`；[配音神器](https://www.peiyinshenqi.com/)使用 `peiyinshenqi.com`。尚未确认成品下载链路。 |

## 云语音合成与复刻

五家云服务按独立订阅收录，Azure 中国区单列。地域按服务所属平台划分，调用方指定的服务器位置不改变订阅归属。

| 订阅 | 覆盖范围与边界 |
| --- | --- |
| [google-tts](../../data/sources/google-tts.yaml) | [服务地址表](https://docs.cloud.google.com/docs/security/compliance/restrict-endpoint-usage?hl=zh-cn)列出标准、`content-` 和 mTLS 主机。[区域入口](https://docs.cloud.google.com/text-to-speech/docs/endpoints)使用连字符前缀，不能用主站后缀覆盖。收录美欧多区域、Neural2 的美国中部、Chirp 3 表中标为支持的伦敦、东京和新加坡，以及 [Gemini TTS](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts) 的蒙特利尔。 |
| [azure-speech](../../data/sources/azure-speech.yaml) / [azure-speech-cn](../../data/sources/azure-speech-cn.yaml) | [公共云接口](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech)按合成与自定义声音的专用后缀匹配。[美国政府云和中国区](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/sovereign-clouds)各有独立工作台和合成后缀。共享的认知服务鉴权域名不按后缀收录。 |
| [tencent-speech](../../data/sources/tencent-speech.yaml) | [默认合成](https://github.com/TencentCloud/tencentcloud-sdk-python/blob/master/tencentcloud/tts/v20190823/tts_client.py)、[流式 SDK](https://github.com/TencentCloud/tencentcloud-speech-sdk-go/blob/master/tts/speechsynthesizer.go)、[国际及指定地域](https://www-sg.tencentcloud.com/zh/document/api/1154/48909)和[声音复刻](https://cloud.tencent.com/document/api/1283/90068)分别列出主机，避免匹配其他腾讯云 API。 |
| [alibaba-speech](../../data/sources/alibaba-speech.yaml) | [公共网关](https://help.aliyun.com/zh/isi/getting-started/regions-and-domain-names)覆盖上海、北京和深圳，三地共用上海令牌服务。内网网关不进入代理规则。 |
| [baidu-speech](../../data/sources/baidu-speech.yaml) | [短文本](https://ai.baidu.com/ai-doc/SPEECH/mlbxh7xie)走 `tsn.baidu.com`；[声音复刻](https://ai.baidu.com/ai-doc/SPEECH/qmjiax60m)和[长文本](https://ai.baidu.com/ai-doc/SPEECH/ulbxh8rbu)共用 `aip.baidubce.com`，也会匹配该主机上的其他 AI 请求。长文本返回示例中的 `bj.bcebos.com` 是共享存储，域名规则无法限定到音频路径，未收录该下载主机。 |

## 无需重复新增

- [ElevenLabs](../../rules/surge/elevenlabs.list) 已覆盖[合成 API](https://elevenlabs.io/docs/api-reference/text-to-speech/convert) 和[官网](https://elevenlabs.io/)引用的 `api.us.elevenlabs.io`、`eleven-public-cdn.elevenlabs.io`。Descript、HeyGen、Synthesia 的主域也已在 [global-media](../../rules/surge/global-media.list) 中。
- [千问 TTS](https://help.aliyun.com/zh/model-studio/qwen-tts-api) 示例的 `dashscope.aliyuncs.com` 和 `dashscope-result-bj.oss-cn-beijing.aliyuncs.com` 已在[共享规则](../../data/sources/shared/dashscope.list)中。
- [Fish AI](https://fish.ai/) 的 `fish.ai` 是语音智能体入口，和 Fish Audio 共享部分资源，可随智能体服务单独评估。[Resemble AI 产品公告](https://www.resemble.ai/product-notice)说明已停止商业语音生成，暂不按旧接口新增。
