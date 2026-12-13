# 🎉 Release v2.10.0

[![总下载量](https://img.shields.io/github/downloads/11273/QzonePhoto/total?style=flat-square&logo=github&color=blue)](https://github.com/11273/QzonePhoto/releases/tag/v2.10.0) [![下载统计](https://img.shields.io/github/downloads/11273/QzonePhoto/v2.10.0/total?style=flat-square&logo=github&color=green)](https://github.com/11273/QzonePhoto/releases/tag/v2.10.0) [![访问统计](https://komarev.com/ghpvc/?username=11273-QzonePhoto-v2-10-0&label=Views&color=brightgreen&style=flat-square)](https://github.com/11273/QzonePhoto/releases/tag/v2.10.0)

[![Windows](https://img.shields.io/badge/Windows-0078D6?style=flat-square&logo=windows&logoColor=white)](https://github.com/11273/QzonePhoto/releases/tag/v2.10.0) [![macOS](https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white)](https://github.com/11273/QzonePhoto/releases/tag/v2.10.0) [![Linux](https://img.shields.io/badge/Linux-FCC624?style=flat-square&logo=linux&logoColor=black)](https://github.com/11273/QzonePhoto/releases/tag/v2.10.0)

---

<details>
<summary>🍎 macOS 首次打开与安装帮助</summary>

当前安装包尚未完成 Apple 开发者签名与公证。请只在确认来自[唯一官网](https://qzonephoto.getgit.one/)或本仓库 Release、且信任此来源后继续。

1. **选对安装包**：在“ → 关于本机”查看芯片；Apple 芯片选 arm64，Intel 选 x64。
2. **安装到应用程序**：退出正在运行的旧版，打开 DMG，把“企鹅相册”拖进“应用程序”；更新时选择替换。不要直接在 DMG 中运行。
3. **首次打开被拦截时**：先在“应用程序”中双击一次，再进入“系统设置 → 隐私与安全性”，向下找到“企鹅相册”的拦截提示，选择“仍要打开”，按系统提示确认。

macOS 15 及以上不能再通过右键放行；较早系统可尝试按住 Control 点按（或右键点按）应用，选择“打开”。授权后通常可直接双击启动，替换版本后可能需要重新确认。

若提示“已损坏”或“将损坏电脑”，请停止打开，重新从官方来源下载并反馈；不要关闭系统安全保护。没有“仍要打开”时，请先尝试启动一次；受管理的电脑可能需要联系管理员。

[完整安装帮助](https://qzonephoto.getgit.one/privacy/#macos-first-open) · [Apple 官方说明](https://support.apple.com/zh-cn/102445)。不需要在终端输入命令。

</details>

## [2.10.0](https://github.com/11273/QzonePhoto/compare/v2.9.0...v2.10.0) (2026-12-13)

### ✨ Features | 新功能

* 按上传批次筛选群相册，支持全群文件检索和相册回收站入口 ([1e0aa11](https://github.com/11273/QzonePhoto/commit/1e0aa1127fef5f7fda3a81a1ce9b1244fe2f571c))
* 离线归档支持按月日和参与人回顾、定位群上传批次 ([52343ed](https://github.com/11273/QzonePhoto/commit/52343eda2e71dfdfa583378bd6e55c793f39054d))
* 完善好友照片筛选与群文件登录恢复，精简空间入口 ([dae70a5](https://github.com/11273/QzonePhoto/commit/dae70a53f82551f0c092ffdcd1e9183215fe39d3))
* 修复访客记录，新增群公告、老应用、历史装扮、好友纪念日和面孔墙离线保存 ([c63ed66](https://github.com/11273/QzonePhoto/commit/c63ed6604e62ec24583cacf50396d22ef7e645fe))
* 在与我相关中查看和离线保存互动记录 ([c9b7f14](https://github.com/11273/QzonePhoto/commit/c9b7f14c59d84c378c5bba6b2bf4163e7c16fb98))
* 在照片日历中按拍摄或上传时间回顾影像 ([2ab1c11](https://github.com/11273/QzonePhoto/commit/2ab1c11f8d648488ec58bc427377879ad73417b5))
* 增加好友分享、日志整理和空间旧貌对比 ([7bae0a1](https://github.com/11273/QzonePhoto/commit/7bae0a1e96342b947305f48621d36a32c9dd5e62))
* 增加好友生日提醒、共同回忆入口和分组备份检查 ([9819cea](https://github.com/11273/QzonePhoto/commit/9819cea1e6061b2fe784b59a3fa2d09f824b19f9))
* 支持群空间、我的分享和离线保存 ([4039680](https://github.com/11273/QzonePhoto/commit/40396804b97240e77db75ee5b7b4c443e614f994))
* **archive:** 按栏目离线保存日志留言与好友空间 ([048ad0a](https://github.com/11273/QzonePhoto/commit/048ad0afa281826f3b53b59c1e392c9c13d0d059))
* **archive:** 补齐离线归档生命周期埋点 ([9c42b39](https://github.com/11273/QzonePhoto/commit/9c42b39d64a5fd90689fda1fc2909b3b316aaec1))
* **archive:** 离线保存完整评论回复与点赞名单 ([6aeb843](https://github.com/11273/QzonePhoto/commit/6aeb843d9912d39c4519940c054ee9a56c7c9c02))
* **archive:** 限定信息流读取条数并显示折叠实时进度 ([449b512](https://github.com/11273/QzonePhoto/commit/449b512d8278b4ca8b328e1f0a859a743e4957ed))
* **archive:** 增加日志正文和评论的只读接口 ([ce96037](https://github.com/11273/QzonePhoto/commit/ce9603773654dc7870c1a8a7cff3736a746cf905))
* **archive:** 支持按需选择离线归档内容 ([89471e9](https://github.com/11273/QzonePhoto/commit/89471e93c2f348b646282cc1d8071eb6ed9c52cd))
* **archive:** 支持动态 HTML 离线归档 ([b722463](https://github.com/11273/QzonePhoto/commit/b7224636293017aa94fc2549dcbc988025925d72)), closes [#60](https://github.com/11273/QzonePhoto/issues/60)
* **archive:** 支持后台采集并自动保存已读取内容 ([2268090](https://github.com/11273/QzonePhoto/commit/22680902275d463556af6abf56eeed49d448a417))
* **archive:** 支持视频离线播放并优化图片布局 ([36e9acd](https://github.com/11273/QzonePhoto/commit/36e9acd401ad86108929389324ce1175cbbff029))
* **archive:** 重做空间主页布局并离线保存表情 ([eb6b2c1](https://github.com/11273/QzonePhoto/commit/eb6b2c1ca272fd98020c8de896069c8a0936c466))
* **privacy:** 支持长按记住隐私模式偏好 ([6bd8831](https://github.com/11273/QzonePhoto/commit/6bd883117616ae8fd6a5ac5bff116d64a72b642d))
* **theme:** 按登录时机送福签并沿遮挡边缘随机积雪 ([99f22af](https://github.com/11273/QzonePhoto/commit/99f22afce1a4a90da7ed957e0b49dd293f1b8c31))
* **theme:** 定稿元旦朱砂映梅皮肤并锁定显示时间 ([6f7ce72](https://github.com/11273/QzonePhoto/commit/6f7ce7273ffc7cea553fd9ee9498101bcf2d84ca))
* **theme:** 更新新春福签并为客户端和官网加入滚动清雪 ([e874046](https://github.com/11273/QzonePhoto/commit/e87404636b99a45c80095d906f304ee36e9e7f44))
* **theme:** 联动客户端与官网节日皮肤并统计节日互动 ([5d5bc42](https://github.com/11273/QzonePhoto/commit/5d5bc4299ed1259e82aa59efce93b8e442e66c54))
* **transfer:** 支持下载与上传独立总限速 ([5c2620d](https://github.com/11273/QzonePhoto/commit/5c2620d149882b2e8cb68c1b01df753b94f6e34b))
* **update-ui:** 重塑更新弹窗视觉与轻量动效 ([45e1454](https://github.com/11273/QzonePhoto/commit/45e1454dfdf933259799f075cfba936f0296d387))

### 🐛 Bug Fixes | Bug 修复

* 群相册首排逐张积雪，群空间滚动时拂落积雪 ([4f60457](https://github.com/11273/QzonePhoto/commit/4f60457f9dd0ac9e2ac888b84edefd5e3d56b9d4))
* 修复互动预览提及和分页结束提示 ([3c6ee72](https://github.com/11273/QzonePhoto/commit/3c6ee728806c026c162bd4f687c13549626e598c))
* **archive:** 稳定浮层布局并完善关闭与数量输入 ([f8355d7](https://github.com/11273/QzonePhoto/commit/f8355d776ea7124e4dd53edb931b722fc4fb7038))
* **archive:** 修复采集切换、重复分页与进度提示 ([4ebe42e](https://github.com/11273/QzonePhoto/commit/4ebe42eaa0c5849d25554791e79d8b203a0a24f2))
* **archive:** 修复日志全文乱码、评论读取与离线排版 ([6ff4d31](https://github.com/11273/QzonePhoto/commit/6ff4d31d12131eac5f52a713a67ae52d5cb9d689))
* **build:** 修复打包界面的组件初始化顺序 ([bcdfe56](https://github.com/11273/QzonePhoto/commit/bcdfe56ce0b4f4f86dc7335d3e4ce9ee690448c5))
* **build:** 修复正式包启动时登录页空白 ([3a38460](https://github.com/11273/QzonePhoto/commit/3a38460b868898b56a8dd22db593dc50f40e18bf))
* **ci:** 修复 Linux 启动测试的临时目录传递 ([8a692b0](https://github.com/11273/QzonePhoto/commit/8a692b0c19c471032a4aeec547ac4fa3aaaae6df))
* **deps:** 修复 Electron 与网络依赖的安全告警 ([2ceafca](https://github.com/11273/QzonePhoto/commit/2ceafcab683f8b5e8c9be24deeca1bb3f2531645))
* **download:** 补齐各状态删除入口并等待备份写入结束 ([8616089](https://github.com/11273/QzonePhoto/commit/8616089bee3dd17e5a69cf342dee565f61e24822))
* **download:** 统一视频来源并及时中断限速任务 ([f2df1a8](https://github.com/11273/QzonePhoto/commit/f2df1a8c9318f126295dc3338b912c5737feb56b))
* **download:** 支持 HLS 视频分段下载与合并 ([45b5afb](https://github.com/11273/QzonePhoto/commit/45b5afb99fa8f822ece5831521709d6d5b15d8ca))
* **feeds-ui:** 固定分类图标尺寸并移除未读角标 ([6525b76](https://github.com/11273/QzonePhoto/commit/6525b76dbb4c9a77623b2d0c70839e153961a4be))
* **linux:** 修复视频合并工具并稳定发布检查 ([d01facb](https://github.com/11273/QzonePhoto/commit/d01facbe86c4dd02e54bcc003e1fdd6b6d17dcd3))
* **macos:** 完善安装指引并修复帮助页定位 ([c2ab782](https://github.com/11273/QzonePhoto/commit/c2ab782603179dcd29efe6e194e12e595c1a96ab))
* **media-preview:** 支持点击空白关闭并避免拖动误触 ([1bcf65a](https://github.com/11273/QzonePhoto/commit/1bcf65a0aa4a4cd86e5cf4fede0cbb6881cc1f1d))
* **r2:** 避免安装包分片合并失败并增加上传重试 ([8bc011b](https://github.com/11273/QzonePhoto/commit/8bc011b19e55a9265ba7d8c8d199f43704d48a99))
* **security:** 限制主窗口跳转与图片凭据发送范围 ([b186324](https://github.com/11273/QzonePhoto/commit/b186324f77908cf52c6ce6469037e7d5b909d788))
* **theme:** 保留官网首屏节日点击并覆盖并发首次烟花 ([6e07ad4](https://github.com/11273/QzonePhoto/commit/6e07ad4527e5d991a17b32178b083ce0ac9c34e7))
* **upload-ui:** 补齐视频封面与单项重试参数 ([a674d0d](https://github.com/11273/QzonePhoto/commit/a674d0d8089b94597b01302c8c9cb61997c40f44))
* **upload:** 校验完整分片读取并阻止未初始化内存上传 ([8ee3bfb](https://github.com/11273/QzonePhoto/commit/8ee3bfbf24dd2d7fb6db33be971519791849f645))
* **upload:** 修复限速上传的暂停恢复与分片取消 ([456288b](https://github.com/11273/QzonePhoto/commit/456288b340ace2a3736fecb2f759d27e8770a04a))

### 📝 Documentation | 文档

* 补充群空间、好友和离线回顾功能介绍 ([c68f4c7](https://github.com/11273/QzonePhoto/commit/c68f4c7d01324ae2545eb8da9bb2084f14759933))
* 补充与我相关的互动记录介绍 ([2007b58](https://github.com/11273/QzonePhoto/commit/2007b58796a13d9d0464b5222d475008a995bd9a))
* **archive:** 补充离线归档说明与历史签名验证结果 ([91f431f](https://github.com/11273/QzonePhoto/commit/91f431f5f18cdf2cdf87e1cdc5d94a549c31425f))
* **archive:** 补充浏览器实测与签名服务边界 ([8503782](https://github.com/11273/QzonePhoto/commit/8503782df8e960e73beff7166555bdc7f22b32a6))
* **website:** 补充离线归档介绍并更新客户端截图 ([437b7f1](https://github.com/11273/QzonePhoto/commit/437b7f137e43abfc113609fea53be26defa55c49))

### ✅ Tests | 测试

* 验证分享归档、资料对比、照片日历和群空间操作 ([8b03fe0](https://github.com/11273/QzonePhoto/commit/8b03fe09346a418ad06e4cf1be99dc6aac6feb50))
* **upload:** 等待服务端收到取消帧后检查连接 ([59128dd](https://github.com/11273/QzonePhoto/commit/59128dd52efad51e63558508ca388031bce80e5f))

### 🔧 Continuous Integration | CI 配置

* **release:** 将 macOS ARM64 构建环境升级至 macOS 15 ([bbdefdb](https://github.com/11273/QzonePhoto/commit/bbdefdbc613543093b55da33718ed2d300d095db))