<div align="center">

<img src="resources/icon.png" alt="企鹅相册 · QzonePhoto" width="96" />

<h1>企鹅相册 · QzonePhoto</h1>

<p>把 QQ 空间里的照片、视频、动态和 QQ 群相册保存到本地。</p>

<p>
  <a href="https://qzonephoto.getgit.one/#download"><strong>📥 下载安装</strong></a>
  ·
  <a href="https://qzonephoto.getgit.one/"><strong>官方网站</strong></a>
  ·
  <a href="#功能一览">功能一览</a>
  ·
  <a href="#-使用指南">使用指南</a>
  ·
  <a href="#-常见问题">常见问题</a>
  ·
  <a href="https://github.com/11273/QzonePhoto/issues">反馈</a>
</p>

<p>
  <img src="https://img.shields.io/github/v/release/11273/QzonePhoto?style=flat-square&logo=github" alt="release" />
  <img src="https://img.shields.io/github/downloads/11273/QzonePhoto/total?style=flat-square&logo=github" alt="downloads" />
  <img src="https://img.shields.io/github/stars/11273/QzonePhoto?style=flat-square&logo=github" alt="stars" />
  <img src="https://img.shields.io/badge/platform-Win%20%7C%20macOS%20%7C%20Linux-blue?style=flat-square" alt="platform" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square" alt="GPL-3.0" />
</p>

</div>

---

> [!IMPORTANT]
> 官方网站：[qzonephoto.getgit.one](https://qzonephoto.getgit.one/)。本项目开源免费使用，请仅从官网或项目主页下载。
>
> 企鹅相册 · QzonePhoto 是非官方第三方工具，与腾讯、QQ 或 QQ 空间不存在隶属或授权关系。

## 简介

企鹅相册 · QzonePhoto 是一款开源的 QQ 空间桌面应用，支持 Windows、macOS 和 Linux。登录后可以整理自己、好友和 QQ 群中有权查看的内容，备份保存在自己的电脑上。

## 功能一览

| 想做什么 | 支持的功能 |
| --- | --- |
| 保存照片和视频 | 按相册、年份或媒体类型查找，选图或整册下载，保留拍摄时间 |
| 整理 QQ 群 | 下载群相册，查看群动态、公告、与我相关、群成员和回收站，搜索群文件目录并查看详情 |
| 翻看空间记录 | 从「动态 → 我的主页 → 空间记录」查看老应用、历史装扮和访客。在自己的相册中打开面孔墙，按整册查找面孔记录并查看标记位置 |
| 备份动态 | 保存说说、日志、留言板、收藏和分享，可选择评论、回复和点赞名单 |
| 回顾互动 | 在「动态 → 与我相关」查看合并去重的互动记录，按点赞、评论、回复或提及筛选，打开可见的原动态，也可保存为离线 HTML |
| 离线浏览 | 将空间或群内容导出为 HTML，用浏览器打开。群文件仅保存目录和信息 |
| 查找好友 | 按分组浏览好友空间，查看亲密度、成为好友的日期和相册访客，备份联系人名单 |
| 上传和下载 | 拖入照片或视频批量上传，查看进度，暂停任务或重试失败项 |

## 截图

<table>
  <tr>
    <td><img src="screenshots/album.png" alt="相册视图" /></td>
    <td><img src="screenshots/feeds.png" alt="动态时间线" /></td>
  </tr>
  <tr>
    <td align="center">相册视图：权限状态、相册分组、原图预览和批量下载</td>
    <td align="center">动态：我的主页、好友动态、与我相关、那年今日、收藏统一展示</td>
  </tr>
  <tr>
    <td><img src="screenshots/photos.png" alt="照片时间线" /></td>
    <td><img src="screenshots/videos.png" alt="视频网格" /></td>
  </tr>
  <tr>
    <td align="center">照片时间线：按来源 / 媒体 / 年份筛选，单条或全页下载</td>
    <td align="center">视频网格：统一播放态、时长 / 年份 / 排序筛选和下载全部</td>
  </tr>
  <tr>
    <td><img src="screenshots/download.png" alt="下载管理" /></td>
    <td><img src="screenshots/upload.png" alt="上传管理" /></td>
  </tr>
  <tr>
    <td align="center">下载管理：总体进度、任务筛选、批量控制与下载设置</td>
    <td align="center">上传管理：相册 / 状态筛选、实时进度与失败处理</td>
  </tr>
</table>

> 截图来自真实运行界面，账号、相册、动态、任务和媒体均为本地生成的演示数据，不包含任何真实用户信息。

## ✨ 主要功能

### 📥 下载

- 一键下载全部相册或选择性下载，支持批量任务
- 自动获取原图分辨率，照片和视频混合下载
- 支持照片页、视频页、动态页分别下载当前列表全部媒体
- 动态里的单条下载会按当前说说聚合，下载整条说说里的原图 / 视频
- **HTML 离线归档**：在「动态 → 离线保存」中保存说说正文、日志全文、留言板及时间、图片、视频和表情，断网也能浏览。评论、回复和点赞名单可按需勾选，支持后台整理、暂停和重试。
- 断点续传：意外中断后自动跳过已下载的文件
- 支持保留照片拍摄时间，并可按下载设置写入动态文案等媒体信息
- 自动按 `QQ号 / 相册名 /` 整理目录

### 📤 上传

- 拖拽 / 多选本地文件，支持照片和视频
- 选择目标相册或新建相册，实时进度
- 显示磁盘配额进度条 + 今日上传剩余配额（来自空间官方接口）

### QQ 群

点左下角「群」，按群名或群号查找。打开群动态可查看上传人和可见互动，也可以从动态进入群相册。群相册可以按日期、上传人和批次筛选。群文件支持跨目录查找文件名、路径和上传人，仅供查看信息。如果群文件单独要求登录，可在原页面用当前账号扫码验证。

群相册、动态和删除记录来自当前账号可见的 QQ 空间内容，群文件目录来自腾讯群文件服务。筛选、照片日历、备份检查和离线 HTML 由客户端在本地整理。

### 👥 好友 / 访客

- 按 QQ 好友分组查看联系人，自动合并重复的好友
- **三视角并存**：分组 / 我在意谁 / 谁在意我，按需切换
- **联系人名单备份**：可备份全部联系人、好友分组、群与可见成员，以及「我在意谁 / 谁在意我」名单
- **好友空间**：一键切换上下文，进入好友时保留当前 tab（相册 / 照片 / 视频 / 动态）并重新拉取该好友数据
- **返回顺手**：进入好友后，底部好友抽屉左侧会出现返回按钮，离开好友空间时平滑收起
- **相册访客**：每个相册独立的总访客 / 今日新增 / 最近访客头像与时间

### 🎨 浏览体验

- **暗色主题**：背景层级 / 边框 / 文本灰阶 / 主题色全部走 CSS 变量统一管理
- **节日主题**：国庆、圣诞、元旦和春节主题按日期自动启用
- **隐私模式**：右上角单击切换；长按记住当前隐私或公开状态，再次长按取消记住。未记住时下次启动默认保护敏感内容，悬停可查看提示
- **视频悬停预览**：照片、视频和动态里的视频均支持默认静音预览，不遮挡标题与主要操作
- **分享** 可切换「我的分享」和「好友分享」，按相册、照片、日志等类型查找，按需保存标题、摘要、来源链接、封面和评论。访问原内容需要联网，并以当前账号可见范围为准。
- **离线回顾** 在离线 HTML 里按月日或参与人查找已保存的动态。要留住签名和个人说明，可在离线保存时勾选「保存空间资料」。
- **好友照片** 在「照片 → 好友照片」查看已加载的照片和视频，按好友、年份或类型筛选。
- **相册整理** 在「照片 → 日历」按上传时间或拍摄时间查找已加载的照片。批量下载好友分组后，在好友列表查看备份检查，核对已入队、已保存和未读完的项目。
- **动态时间线**：我的主页、好友动态、特别关心、与我相关、那年今日、我的收藏、分享、我的日志和留言板统一用同一套卡片与评论层级
- **富文本适配**：说说里的 `@`、QQ 表情、评论回复层级会按更接近官方页面的方式渲染
- **内置官方页**：点击头像 / 昵称 / QQ 空间链接会在应用内打开，并复用应用登录态，不依赖外部浏览器是否已登录
- **一键复制**：QQ 号 / 相册问题 / 答案 / 相册 ID / 版本号 / 访客 QQ 号 全部点击或右键即可复制
- **统一权限弹层**：标题旁灰字 `N 张 / 权限文案 ▾`，点开看完整问答 + 允许的功能 + 朋友圈范围
- **应用内更新**：可直接检查正式版本、查看下载进度并按提示安装，国内源不可用时会核对 GitHub 官方发布
- **反馈入口**：标题栏「反馈」支持应用内快捷提交；需要截图或长说明时可一键打开 GitHub 反馈页

## 🚀 安装

### 直接下载（推荐）

| 平台    | 下载文件                  | 备注                        |
| ------- | ------------------------- | --------------------------- |
| Windows | `*-win-x64-setup.exe`     | 64 位（主流）               |
| Windows | `*-win-ia32-setup.exe`    | 32 位老电脑                 |
| macOS   | `*-mac-arm64.dmg`         | M 系列 Apple Silicon        |
| macOS   | `*-mac-x64.dmg`           | Intel 芯片                  |
| Linux   | `*-linux-x86_64.AppImage` | 通用版（`chmod +x` 后双击） |
| Linux   | `*-linux-amd64.deb`       | Ubuntu / Debian 系          |

**[👉 前往最新版本](https://github.com/11273/QzonePhoto/releases/latest)**

> Windows 提示安全警告 → “更多信息 → 仍要运行”。

### macOS 安装、更新与首次打开

当前安装包尚未完成 Apple 开发者签名与公证。请只从[唯一官网](https://qzonephoto.getgit.one/)或本仓库 Release 下载，然后：

1. **选择版本**：在“ → 关于本机”查看芯片；Apple 芯片选 `arm64.dmg`，Intel 选 `x64.dmg`。
2. **安装或替换**：退出正在运行的旧版，打开 DMG，将“企鹅相册”拖进“应用程序”；更新时选择替换，再推出磁盘映像。不要直接在 DMG 内运行。
3. **首次打开**：在“应用程序”中双击。如果提示无法验证开发者，先关闭提示，再到“系统设置 → 隐私与安全性”，向下找到本应用的拦截提示，选择“仍要打开”，按系统提示确认。

macOS 15 及以上不能再通过右键放行。较早系统可以尝试按住 Control 点按（或右键点按）应用，选择“打开”。授权后通常可直接双击启动，替换版本后可能需要重新确认。不需要在终端输入命令。

没有“仍要打开”时，先尝试启动一次；受管理的电脑可能需要联系管理员。如果提示“已损坏”或“将损坏电脑”，请停止打开，从官方来源重新下载并反馈，不要关闭系统安全保护。

[完整安装帮助](https://qzonephoto.getgit.one/privacy/#macos-first-open) · [Apple 官方说明](https://support.apple.com/zh-cn/102445)

### 从源码运行

```bash
git clone https://github.com/11273/QzonePhoto.git
cd QzonePhoto
pnpm install
pnpm dev          # 开发模式（热重载）
pnpm build:mac    # / build:win / build:linux 打包
```

> 需要 Node.js ≥ 20.19 + pnpm。

## 📖 使用指南

1. **登录**：扫码登录或使用本地 QQ 账号一键登录
2. **浏览** 进入相册查看权限和访客，切到「照片 / 视频 / 动态」查看时间线和网格
3. **下载**：相册、照片、视频、动态都支持单项或批量下载；任务在底部「下载管理」里追踪
4. **上传**：进入相册 → 「上传照片」 → 拖入文件；任务在「上传管理」里追踪
5. **好友空间**：底部「好友」抽屉 → 点头像进入对方空间，会停留在你当前正在看的 tab 并刷新成好友数据
6. **备份名单**：底部「好友」抽屉 → 「备份名单」，选择当前列表或全部联系人；进度和结果会进入「下载管理」
7. **反馈问题**：标题栏右上角「反馈」可直接提交简短问题或建议；需要截图、长说明时再打开 GitHub 反馈页

## 📁 文件保存路径

```text
[默认照片目录]/QzonePhoto/
├── <你的 QQ 号>/
│   ├── <相册名>/
│   │   ├── 照片.jpg
│   │   └── 视频.mp4
│   ├── 好友相册/
│   │   └── <好友 QQ 号>/<相册名>/
│   │       └── ...
│   ├── 群相册/
│   │   └── <群号>/<相册名>/
│   └── 联系人备份/
│       └── <时间>_<备份范围>/
│           ├── 联系人总览_<时间>.html
│           ├── 备份说明_<时间>.txt
│           ├── 联系人数据_<时间>.json
│           ├── 联系人汇总_<数量>条.csv
│           └── 好友 / 群 / 亲密度/
```

| 平台    | 默认路径                               |
| ------- | -------------------------------------- |
| Windows | `C:\Users\<用户>\Pictures\QzonePhoto\` |
| macOS   | `~/Pictures/QzonePhoto/`               |
| Linux   | `~/Pictures/QzonePhoto/`               |

> 可在「下载管理 → 更改位置」自定义。

### 联系人名单备份

好友抽屉右上角的「备份名单」支持按当前内容或全部联系人备份：

- 好友分组、好友备注、昵称和 QQ 号
- QQ 群以及当前账号有权限读取的群成员
- 「我在意谁」「谁在意我」及可获取的亲密度
- 可直接浏览的 HTML、适合表格处理的 CSV、完整 JSON 和备份说明 TXT

备份文件保存在当前下载位置的 `<QQ号>/联系人备份/` 中，并作为独立任务显示在「下载管理」里。接口暂时无法读取的部分会写入备份说明，已经取得的数据仍会正常保存。

## 🔐 安全与合规

- 直接调用 QQ 空间官方接口，无第三方服务器中转
- 所有 cookie / p_skey / 文件全部仅在本地存储和处理
- 代码全开源，任意时刻可审查
- **请仅下载你有权限访问的内容**，下载内容仅供个人使用，遵守相关法律法规

## 🔍 常见问题

<details>
<summary><strong>能下载好友的相册吗？</strong></summary>

可以。支持下载好友的公开相册以及你有权限查看的（QQ 好友可见、已通过的回答问题相册等）。仅自己可见、密码相册等会自动跳过。

</details>

<details>
<summary><strong>下载速度很慢怎么办？</strong></summary>

1. 降低并发数到 1–2（下载管理 → 并发数）
2. 检查网络稳定性，避开高峰期
3. 关闭其他占网络的程序

</details>

<details>
<summary><strong>登录失败怎么办？</strong></summary>

1. 确认 QQ 在手机上能正常用
2. 重新扫码或重启应用
3. 本地登录失败时确认电脑端 QQ 已登录

</details>

<details>
<summary><strong>支持哪些文件格式？</strong></summary>

- **照片**：JPG / PNG / GIF / BMP / WEBP
- **视频**：MP4 / MOV / AVI（QQ 空间转码后通常为 MP4）

</details>

<details>
<summary><strong>我自己电脑上的 QQ 头像没显示？</strong></summary>

第一次登录时有可能 cookie 还没建立。退出重登一次，或者刷新页面（Ctrl/Cmd + R）。

</details>

<details>
<summary><strong>应用报错、白屏或打不开时，诊断日志在哪里？</strong></summary>

本地诊断日志文件名为 `qzone-helper-dev.log`（历史文件名，正式版也会使用）：

| 平台    | 默认日志路径                                                     |
| ------- | ---------------------------------------------------------------- |
| Windows | `%APPDATA%\qzone-photo\qzone-helper-dev.log`                     |
| macOS   | `~/Library/Application Support/qzone-photo/qzone-helper-dev.log` |
| Linux   | `~/.config/qzone-photo/qzone-helper-dev.log`                     |

提交问题时请附上应用版本、操作系统、发生页面和复现步骤。应用内反馈的「附带诊断日志」默认由你主动勾选，发送前会隐藏账号、本地路径、登录凭证和链接；手动上传日志前也建议先自行检查内容。

</details>

## 🤝 反馈与贡献

- 🐛 应用内「反馈」— 适合快速提交问题和建议，提交后会显示反馈编号，并自动附带版本、系统、当前页面和最近错误摘要。未配置快捷提交接口时会直接打开 GitHub 反馈页
- 🧩 [Issues](https://github.com/11273/QzonePhoto/issues) — 适合带截图、复现步骤或较长说明的问题
- 💬 [Discussions](https://github.com/11273/QzonePhoto/discussions) — 经验交流
- ⭐ Star 一下这个项目支持作者持续迭代

## 📊 项目统计

[![Star History Chart](https://api.star-history.com/svg?repos=11273%2Fqzonephoto&type=Date)](https://www.star-history.com/#11273/QzonePhoto&Date)

## 📄 许可证

本项目采用 [GPL-3.0-only](LICENSE) 许可证。

---

<div align="center">

<sub>Made with ❤️ — 让美好回忆永远陪伴你</sub>

</div>
