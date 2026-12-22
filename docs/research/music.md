# AI 音乐生成服务

核对日期：2026-12-22 · 规则基线：`72c735b`

对照 [all](../../rules/surge/all.list)、[media](../../rules/surge/media.list)、[global-media](../../rules/surge/global-media.list)、[cn-media](../../rules/surge/cn-media.list) 和单项规则。以下优先级按创作、生成 API 和试听的实际缺口划分，不代表市场排名。检查了官网、公开脚本、跳转、API 示例和部分公开音频，未登录生成歌曲。

## 优先补齐已有服务

| 归属 | 建议补充 | 依据 |
| --- | --- | --- |
| [ElevenLabs](../../data/sources/elevenlabs.yaml) | 后缀 `elevenmusic.io` | [原有作曲 API](https://elevenlabs.io/docs/api-reference/music/compose) 已覆盖，但[音乐页](https://elevenlabs.io/music)链接的 [ElevenMusic](https://elevenmusic.io/) 另用 `api.elevenmusic.io`、`cdn.elevenmusic.io` 和 `media.elevenmusic.io`，分别涉及接口、MP3 和 HLS 播放列表。 |
| [Stability AI](../../data/sources/stability-ai.yaml) | 后缀 `stableaudio.com` | [产品页](https://stability.ai/stable-audio)指向独立的 [Stable Audio](https://stableaudio.com/)，试听 MP3 来自 `assets.stableaudio.com`。 |

## 第一批：歌曲生成与音乐视频

下列六个海外入口、三个中国入口都未命中当时的全量规则。Mureka 同一品牌按两个地区分别订阅；Google Flow Music 独立于图片、视频用的 [google-flow](../../data/sources/google-flow.yaml)。

| 分区 | 服务与建议后缀 | 依据与覆盖范围 |
| --- | --- | --- |
| 海外 | Google Flow Music：`flowmusic.app`、`producer.ai`、`riffusion.com` | [Producer.ai](https://www.producer.ai/) 和 [Riffusion](https://www.riffusion.com/) 均跳转到 [Google Flow Music](https://www.flowmusic.app/)，[MusicFX](https://labs.google/fx/tools/music-fx) 也跳转至此，首页封面使用 `media.flowmusic.app`。保留旧入口。 |
| 海外 | Mureka 国际版：`mureka.ai` | [官网](https://www.mureka.ai/)从 `static-cos.mureka.ai` 加载资源；[开发平台](https://platform.mureka.ai/docs/en/quickstart.html)的歌曲生成接口为 `api.mureka.ai/v1/song/generate`。 |
| 海外 | Treblo：`treblo.com`、`sonauto.ai` | [Sonauto](https://sonauto.ai/) 跳转到 [Treblo](https://treblo.com/)。[开发文档](https://treblo.com/developers/docs)使用 `api.treblo.com` 和 `api-stream.treblo.com`，公开歌曲 OGG 来自 `cdn.treblo.com`。 |
| 海外 | MusicGPT：`musicgpt.com` | [Music AI V2](https://docs.musicgpt.com/api-documentation/conversions/musicaiv2) 的生成接口在 `api.musicgpt.com`，返回示例的 MP3、WAV 和 HLS 播放列表都在 `cdn1.musicgpt.com`。 |
| 海外 | Tunee：`tunee.ai`、`tunee.net` | [音乐与 MV 工作台](https://www.tunee.ai/zh-CN)使用 `res-sg.tunee.net` 加载图片与脚本，并配置 `media-sg.tunee.net` 为媒体主机。 |
| 海外 | SOUNDRAW：`soundraw.io` | [官网](https://soundraw.io/)从 `cdn.soundraw.io` 加载曲风试听 MP3，另有[音乐生成 API](https://soundraw.io/api)。 |
| 中国 | Mureka 中国版：`mureka.cn` | [创作页](https://www.mureka.cn/create)引用 `static-web.mureka.cn`、`static-cos.mureka.cn`；[中文文档](https://platform.mureka.cn/docs/cn/quickstart.html)的歌曲生成接口为 `api.mureka.cn`。 |
| 中国 | 海绵音乐：`haimian.com`、`haimianyinyue.com` | [创作页](https://www.haimian.com/create)从 `lf-hm-scm.haimianyinyue.com` 加载前端脚本；[旧入口](https://www.haimianyinyue.com/)跳转到主站。 |
| 中国 | 腾讯音乐 MusicBuddy：`musicbuddy.cn` | [官网](https://www.musicbuddy.cn/)从 `cdn-y.tencentmusic.com` 加载工作台脚本，`h5.tencentmusic.com` 提供海报，`cdn-tmelivesit.tencentmusic.com` 提供 Aegis 监控脚本。采用 `tencentmusic.com` 后缀统一覆盖，也会匹配腾讯音乐官网等其他站点。 |

## 第二批：配乐与其他创作工具

| 方向 | 服务与建议域名 | 依据与覆盖范围 |
| --- | --- | --- |
| 配乐 | Beatoven.ai：`beatoven.ai` | [官网](https://www.beatoven.ai/)和[曲目生成 API](https://github.com/Beatoven/public-api/blob/main/docs/api-spec.md)（`public-api.beatoven.ai`）使用主域。[Maestro 音效页](https://www.beatoven.ai/maestro/sound-effects)内嵌独立应用，另精确匹配 `prompt-to-audio.lovable.app`。 |
| 配乐 | Loudly：`loudly.com` | [创作站](https://www.loudly.com/)和[开发者平台](https://www.loudly.com/developers/api)的 [OpenAPI 定义](https://b2b-soundtracks-swagger-prd.loudly.com/swagger/b2b_swagger.yaml)指向 `soundtracks.loudly.com`。文档下载地址是示例占位符，不据此扩展 CDN。 |
| 作曲 | AIVA：`aiva.ai`；LoudMe：`loudme.ai` | [AIVA 工作台](https://v2.aiva.ai/login)脚本使用 `api.aiva.creators.aiva.ai` 和 `socket.aiva.creators.aiva.ai`；[LoudMe](https://loudme.ai/)从 `cdn.loudme.ai` 加载应用。未核实登录后的导出链路。 |
| 中国 | 网易天音 | [首页](https://tianyin.163.com/)和[旧编辑器](https://tianyin.music.163.com/editor/)均可跳转到[新版工作台](https://music.163.com/st/tianyin)。`music.163.com` 覆盖工作台、`interface` 接口和 [X Studio](https://xstudio.music.163.com/)，`music.126.net` 覆盖脚本、验证及媒体，也会匹配普通网易云音乐流量。新版脚本用 `nos.netease.com` 拼接音频地址，旧版另用 `tianyin.nos-jd.163yun.com`。首页还引用 `nie.res.netease.com` 的脚本和 `vodkgeyttp9c.vod.126.net` 的视频。 |

## 已覆盖和暂缓项

- [Suno](https://suno.com/) 的公开 M4A、MP3 位于 `cdn-o.suno.com`，[登录页](https://suno.com/create)引用 `auth.suno.com` 和 `cdn1.suno.ai`、`cdn2.suno.ai`，均被 [suno](../../data/sources/suno.yaml) 覆盖。MiniMax [海外](https://platform.minimax.io/docs/api-reference/music-generation)和[中国](https://platform.minimaxi.com/docs/api-reference/music-generation)音乐 API 均随 [minimax](../../data/sources/minimax.yaml) 进入 `cn-media`。
- [Google Lyria](https://ai.google.dev/gemini-api/docs/music-generation) 示例使用 `generativelanguage.googleapis.com`。该主机在 [google-ai](../../rules/surge/google-ai.list) 和 [global](../../rules/surge/global.list) 内，不在 `media` 内。把它放进音乐规则还会匹配普通 Gemini API 请求。
- [Udio](https://www.udio.com/) 主站已覆盖。首页样曲的 `song_path` 使用 `storage.googleapis.com/udio-artifacts-…/samples/`。该共享主机已通过 [Anthropic](../../data/sources/anthropic.yaml) 进入 `global` 和 `all`，单独订阅 [udio](../../data/sources/udio.yaml) 或 `media` 则不匹配。抽查三个公开 MP3 均返回 HTTP 403，无法据此判断登录后音源。暂不把整台共享存储加入媒体订阅。
- [Soundful](https://soundful.com/) 已公告 Studio 将不再面向公众开放，暂缓收录。

本次仅抽查公开样本：Suno 的 M4A 范围请求返回 206；ElevenMusic、Stable Audio、SOUNDRAW 的 MP3、Treblo 的 OGG 和 MusicGPT 的 HLS 播放列表 HEAD 请求均返回 200。这些结果只验证公开试听资源可访问。
