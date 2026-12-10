# Linux 视频工具与发布回归

2026-12-10，`v2.10.0` 的 [发布检查](https://github.com/11273/QzonePhoto/actions/runs/48544042795) 失败，尚未生成公开 Release 或安装包。Linux 随包的 John Van Sickle FFmpeg 7.0.2 在读取 MPEG-TS 时收到 `SIGSEGV`，导致 HLS 下载与归档失败；这不是限速器或下载并发的问题。可用本地生成的 TS 文件直接复现，参见[相同预编译工具的上游记录](https://github.com/imageio/imageio-ffmpeg/issues/126)。

Linux x64 源码安装现在会使用 [FFmpeg 官网列出的构建来源](https://ffmpeg.org/download.html)发布的 BtbN 8.1 构建，固定到 `autobuild-2026-12-09-12-43`，不跟随 `latest`。`build/ensure-linux-ffmpeg.mjs` 同时验证压缩包和可执行文件的 SHA-256，校验成功后才替换原文件；已验证的文件可离线复用，下载或校验失败不覆盖旧文件。源码构建环境需要 `tar` 和 `xz`；桌面用户不需要另行安装视频工具。构建来源、许可和对应源码可从[固定发布页](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/autobuild-2026-12-09-12-43)核对。

Windows、macOS 和 Linux arm64 继续使用原来的 `ffmpeg-static` 文件。应用中的工具路径、下载并发、共享限速、暂停恢复、重试和媒体校验均未调整，用户下载时不会新增工具下载请求。

依赖安装会先准备 Electron，避免多个测试进程同时触发首次下载。R2 发布和维护任务也执行完整依赖安装，确保实际传输测试使用相同的视频工具。`release-it`、版本生成、发布说明生成和标签规则均保持原样。

Linux 的界面测试在 Xvfb 中映射窗口，保证绘制帧和过渡动画正常推进；这不改变桌面应用窗口。完整测试的文件并发限制为 2，保留所有用例，避免视频编解码与多个浏览器进程同时争抢测试机资源。

替代工具通过 82 项真实 HTTP 传输与文件回归，涵盖 TS、主播放列表、AES-128、fMP4 字节范围、无效/中断分段、权限边界、共享限速、暂停恢复和缺失文件重试。实际安装脚本验证了两级哈希、安装、离线复用及 TS 解码；损坏压缩包不能替换原文件。

Linux 打包产物中的 `app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg` 与固定构建哈希一致，实际读取 TS 成功，打包的 Electron 43.9.2 能以 Node 模式启动。此项验证使用 `electron-builder --linux --dir`，不等同于最终 AppImage、DEB、Windows 或 macOS 安装包实装验收。

macOS 的完整 477 项测试、构建、lint、UI 审计及生产依赖审计通过。Linux 容器中的视频专项 82 项、归档及删除/隐私界面专项通过；完整检查仍有更新弹窗、传输设置两项界面测试出现页面反复加载时的脚本失效或加载失败。本机 Linux x64 通过架构模拟运行，不能据此声称原生 Linux 全量检查通过，仍需在 GitHub 原生运行器上验证修复。没有跳过这些用例或放宽断言。

本次仅准备和验证修复，未移动 `v2.10.0` 标签、推送代码或公开新版本。
