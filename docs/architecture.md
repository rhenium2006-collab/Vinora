# Vinora 架构导读

## 从哪里开始

```text
Vinora.command             macOS 浏览器启动脚本
backend/
  server.py                   HTTP 服务、静态资源和请求分派
  api/                        接口注册、请求参数、响应和媒体传输
  sources/                    各平台、本地与云盘适配器
  search.py                   关键词处理、匹配和排名
  lyrics_service.py           歌词匹配、生成和翻译
  decoder.py                  音频探测、转码和缓存
  config.py                   配置与曲库读写、旧数据迁移
frontend/
  index.html                  页面结构和样式表加载顺序
  js/main.js                  模块注册和应用初始化
  js/core/                    状态、DOM 工具、请求、图标和原生窗口操作
  js/library/                 曲库、歌单、历史、列表和歌曲编辑
  js/player/                  播放引擎、控制栏、队列、均衡器和链接解析
  js/now-playing/             全屏控制、频谱绘制、视觉预设和设置
  js/lyrics/                  歌词时间轴与工坊
  js/settings/                账号、布局和主题设置
  styles/                     分层样式表
  assets/                     静态插画
macos/                        Swift 外壳、Info.plist、图标生成和打包
scripts/                      源码归档和运行资源收集
tests/                        离线回归测试
docs/                         开发文档
dist/                         本地生成的应用与源码包，不提交
```

## 启动路径

1. [server.py](../backend/server.py) 以 `127.0.0.1` 为监听地址。普通请求从 frontend 目录读取，API 请求按 HTTP 方法查找[路由表](../backend/api/__init__.py)。
2. [index.html](../frontend/index.html) 引入 CSS 和 [main.js](../frontend/js/main.js)。浏览器加载原生 ES 模块，各功能模块注册事件，随后 init 并发读取配置和曲库、恢复播放会话、加载本地音乐。
3. [main.swift](../macos/main.swift) 优先使用应用包 Resources 下的服务，通过健康检查后让 WKWebView 加载页面。直接调试未打包的 Swift 程序时，可设置 VINORA_PROJECT_ROOT，默认使用当前工作目录。

## 沿操作定位代码

| 操作 | 前端 | 后端 |
| --- | --- | --- |
| 跨平台搜索 | [搜索控制器](../frontend/js/search-controller.js) 管理过滤、缓存、并发结果与同曲折叠。[search.js](../frontend/js/search.js) 接入界面依赖 | [catalog.py](../backend/api/catalog.py) 并发查询音源，[search.py](../backend/search.py) 匹配和排序 |
| 本地扫描 | [local.js](../frontend/js/library/local.js) 切换目录、筛选和排序，[tracks.js](../frontend/js/library/tracks.js) 渲染列表 | [local_music.py](../backend/sources/local_music.py) 扫描文件、读取时长及歌词、维护元数据 |
| 播放与切歌 | [playback.js](../frontend/js/player/playback.js) 维护播放序号和会话，[queue.js](../frontend/js/player/queue.js) 更新两处队列 | [media.py](../backend/api/media.py) 解析来源，[streaming.py](../backend/api/streaming.py) 处理 Range 和代理传输 |
| 听音室 | [room.js](../frontend/js/now-playing/room.js) 将设备控件接入共用播放器，[timing.js](../frontend/js/lyrics/timing.js) 计算当前行和行内进度，[motion.js](../frontend/js/lyrics/motion.js) 驱动歌词和设置预览 | 复用原有音源与歌词接口 |
| 歌词同步 | [sync.js](../frontend/js/lyrics/sync.js) 解析 LRC、跟随音频时间并应用偏移，[studio.js](../frontend/js/lyrics/studio.js) 处理工坊交互 | [lyrics.py](../backend/api/lyrics.py) 调用 [lyrics_service.py](../backend/lyrics_service.py) |
| 频谱与主题 | [equalizer.js](../frontend/js/player/equalizer.js) 建立 Web Audio 图。[visualizer.js](../frontend/js/now-playing/visualizer.js) 取样绘图，[appearance.js](../frontend/js/now-playing/appearance.js) 应用全屏样式 | 解码能力由 [decoder.py](../backend/decoder.py) 探测 |
| 视频链接 | [video-link.js](../frontend/js/player/video-link.js) 展示解析结果 | [video.py](../backend/api/video.py) 处理 Bilibili、YouTube 与直链 |
| 收藏和歌单 | [playlists.js](../frontend/js/library/playlists.js) 管理详情和选择器，[queue.js](../frontend/js/player/queue.js) 维护收藏 | [preferences.py](../backend/api/preferences.py) 调用 [config.py](../backend/config.py) |

### 搜索约定

GET /api/search 接受 q、sources、mode 和 limit。sources 可以是 all 或逗号分隔的平台名，mode 支持 all、title、artist 和 album。普通搜索主要返回 tracks、similar、counts、related_count 和 unavailable。专辑搜索单独返回 albums。

综合搜索超过 300 毫秒时，界面尝试提前显示 Bilibili 结果。Bilibili 适配器共享正在进行的同一查询。聚合服务最多等待一轮音源请求 4.2 秒。前后端的搜索缓存有效期均为 120 秒。新关键词会使旧请求的界面更新失效。

曲目使用 id 和 source 区分来源，常用字段包括 title、artist、album、cover、duration 和 play_url。duration 以秒计。本地曲目可含 file_path，视频分段可含 start_time 和 end_time。同名、同歌手、时长相差不超过 3 秒的跨平台候选在全部来源视图中默认折叠，用户可以展开。

### 前端依赖

[共享状态](../frontend/js/core/state.js) 包含当前视图、队列、选中歌曲和筛选条件。浏览器模块之间仍有相互引用，例如列表与播放器。跨模块调用尽量放在事件回调或初始化函数中，避免在模块加载阶段读取尚未初始化的状态。

样式表按 index.html 中的顺序生效。shell 与各功能文件提供基础样式，components 和 themes 处理共享控件与主题，desktop 最后处理桌面布局和窄窗口适配。调整顺序可能改变同等优先级规则的结果。

### 数据与运行边界

- config.json 存放平台和模型配置，library.json 存放曲库，local_overrides.json 与 covers/ 存放本地歌曲覆盖信息。默认位置和环境变量见 [README](../README.md#数据与隐私)。
- 隔离测试可运行 `VINORA_DATA_DIR="$(mktemp -d)" PORT=28765 python3 -B -m backend.server`，用新的无痕窗口打开 http://127.0.0.1:28765/ 。请先取消已有的 VINORA_CACHE_DIR 环境变量。
- 配置和曲库按文件整体保存，写锁仅在进程内生效。两个实例同时修改时可能互相覆盖。浏览器 localStorage 另存界面偏好、播放会话和最近播放记录。
- 本地删除会调用 Finder。Finder 返回失败且文件仍存在时，现有实现可能直接删除文件。请仅使用临时样本验证删除操作。
- API 面向本机桌面客户端，包含配置读取、文件操作和代理转发能力。不要将该服务直接暴露到公网。使用在线检索、翻译或模型生成时，相关内容可能发送给对应服务商。
