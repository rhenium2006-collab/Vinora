# 参与开发

先阅读[架构导读](docs/architecture.md)。修改 `backend/`、`frontend/` 和 `macos/` 中的源码。桌面应用包里的文件由构建脚本生成。

## 本地验证

在项目根目录执行以下命令。Python 用例使用标准库，JavaScript 用例使用 Node.js 内置模块，建议 Node.js 20 或更新版本。

```sh
python3 -B -m unittest discover -s tests -v
node tests/search_ui.js
node tests/lyrics_ui.js
node tests/knob_ui.js
```

HTTP 用例使用内存请求、模拟配置和临时文件，不写入个人曲库。搜索用例模拟了单个平台超时，控制台会出现预期的 `mock` 失败日志。

修改页面后，请检查搜索、快速切歌、返回列表、切换歌词与队列，以及窄窗口下的布局。改动 Swift 或构建逻辑后运行 `bash macos/build_app.sh`。浏览器版不能验证原生文件选择、账号登录和系统菜单。

## 常见改动

- 新增 API 时，在 `backend/api/` 对应模块实现处理函数，并到 `backend/api/__init__.py` 注册方法和路径。补充请求、响应和错误场景的测试。
- 新增音源时，在 `backend/sources/` 实现平台请求与曲目转换，在 `backend/api/catalog.py` 接入搜索。如果需要代理播放，同时更新 `backend/api/media.py`。核对前端来源名称、图标和筛选标签。
- 修改排序规则时，优先在 `backend/search.py` 处理。新增用例覆盖歌名与歌手组合、版本差异、重复曲目和无结果。
- 新增浏览器模块时，显式导入依赖。仅用于注册事件的模块由 `frontend/js/main.js` 引入。新增样式表时同步检查 `frontend/index.html` 的引入顺序。

## 制作源码包

```sh
python3 scripts/package_source.py
```

输出为 `dist/Vinora-source.zip`。脚本按路径和文件类型收集源码，排除本地数据、应用包、缓存及隐藏目录。新增运行资源时请同步更新 [RUNTIME](scripts/package_source.py) 并验证桌面包内资源。新增文档或开发工具时检查 SOURCE 列表。

发布前请检查压缩包内容和版本历史，确认没有密钥、账号、私人路径及不应公开的媒体。文件筛选无法识别写在源码中的凭据。由项目所有者选择许可证并将相应文件加入根目录。构建脚本的临时签名用于本机测试，未做开发者签名和公证。
