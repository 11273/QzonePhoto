# Changelog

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

## [2.9.0](https://github.com/11273/QzonePhoto/compare/v2.8.0...v2.9.0) (2026-10-20)

### ✨ Features | 新功能

* **album:** 优化侧栏信息与相册展示 ([45c30d7](https://github.com/11273/QzonePhoto/commit/45c30d7d03427d3c52faec6e6378a294d996baeb))
* **data:** 补充空间访客与内容数据 ([81f4be9](https://github.com/11273/QzonePhoto/commit/81f4be933cb19a5140800913cad97123d727e34a))
* **download-ui:** 优化任务布局并支持本地媒体预览 ([36cbc5f](https://github.com/11273/QzonePhoto/commit/36cbc5fe01cd909b22ca24916b1d4b4807364f11))
* **feedback:** 支持查看设备反馈回复 ([23b2c81](https://github.com/11273/QzonePhoto/commit/23b2c81a3b7a9333e2767f2e99a26256e532fe08))
* **feedback:** add private conversation center ([29370c6](https://github.com/11273/QzonePhoto/commit/29370c68dd173296b502ca4effc8595c9be4c648))
* **feeds:** 支持动态置顶与删除 ([a980db8](https://github.com/11273/QzonePhoto/commit/a980db8d7f44f4d6b7e66c3e089ba07846806eb6))
* **photo:** 支持框选和连续选择照片 ([7e9cf77](https://github.com/11273/QzonePhoto/commit/7e9cf77da4e83461aff6e6a4def4cf2be6f85374))
* **ui:** 优化动态数据与媒体预览体验 ([1b6b44c](https://github.com/11273/QzonePhoto/commit/1b6b44c6b489939d232f52e3badf1e9d39099b6c))
* **upload:** 支持 HEIC 本地转换上传 ([9a0f6e8](https://github.com/11273/QzonePhoto/commit/9a0f6e805f3f5bd8e0b612293b8013d311e6c373)), closes [#55](https://github.com/11273/QzonePhoto/issues/55)

### 🐛 Bug Fixes | Bug 修复

* **album:** 同步刷新后的照片数量 ([85ac8aa](https://github.com/11273/QzonePhoto/commit/85ac8aa0c32f764cfbec424e8bfe23db1e79156a))
* **ci:** 修复 Electron 回归脚本在 Linux 下的路径解析 ([0fd14bd](https://github.com/11273/QzonePhoto/commit/0fd14bd90bbf910a5545ce974659c7f7a79a06d9))
* **content:** 完善接口失败与空状态提示 ([9943ed3](https://github.com/11273/QzonePhoto/commit/9943ed318762ea627a9f0a0d0a5bfa0f7ee93336))
* **content:** 完善数据读取状态与错误提示 ([f534f5c](https://github.com/11273/QzonePhoto/commit/f534f5cf3da7a68f3015fd69631883f1599698a2))
* **download:** 稳定任务状态统计与实时进度更新 ([487b2fc](https://github.com/11273/QzonePhoto/commit/487b2fc34d8e95d508c019cf5123c2e1870d7384))
* **download:** correct batch speed reporting and prevent progress color flicker ([#56](https://github.com/11273/QzonePhoto/issues/56)) ([bdad9dd](https://github.com/11273/QzonePhoto/commit/bdad9ddb3cd483f622c27e40af15957978f2943b))
* **feedback:** 修复反馈页签切换卡住 ([872623c](https://github.com/11273/QzonePhoto/commit/872623cdc579ffd8f57024d836137115d099352e))
* **feeds:** 区分往年边界检查与真实加载失败 ([21dc731](https://github.com/11273/QzonePhoto/commit/21dc73134b3c0f81215e67167df009813d2bb405))
* **feeds:** 修复日志列表请求失败与乱码提示 ([e64e53b](https://github.com/11273/QzonePhoto/commit/e64e53b6e4afe72ff627625bfe746d9355f3b905))
* **feeds:** 修正动态游标分页提前结束 ([24eda90](https://github.com/11273/QzonePhoto/commit/24eda9093de494a3fa05d04ef376ef36c4773f13))
* **feeds:** 正确识别官方删除成功响应 ([dab5857](https://github.com/11273/QzonePhoto/commit/dab5857e2804d0d2c0c61e368e32c416bfa8b83b))
* **ipc:** 修复登录状态判定与跨桥错误传递 ([599090a](https://github.com/11273/QzonePhoto/commit/599090ae30798938cda3886c7420a2dc745325f5))
* **logging:** 限制日志体积并读取近期诊断片段 ([8085c53](https://github.com/11273/QzonePhoto/commit/8085c538856fd59d4da4d133cc67e45c09231f3a))
* **notice:** 静默处理后台断连并合并退避重试 ([81093fe](https://github.com/11273/QzonePhoto/commit/81093fe448ee088810875c9f11a63dbd0e74d9e8))
* **photo:** 正确提示旧相册访问限制 ([e40a950](https://github.com/11273/QzonePhoto/commit/e40a950a60e0b2a8bd0fa0131a32bf7c94782865))
* **release:** 使用明确的 Cloudflare 区域 ([10881ea](https://github.com/11273/QzonePhoto/commit/10881ead2342fa6f10c440f1011c71b6d2955ca1))
* **release:** 修复无证书 macOS 包启动 ([73bc17f](https://github.com/11273/QzonePhoto/commit/73bc17fc93c4b87f98d57e6cfd82ae67801b562f)), closes [#53](https://github.com/11273/QzonePhoto/issues/53)
* **release:** 支持 R2 回退与安全覆盖 ([7d664a4](https://github.com/11273/QzonePhoto/commit/7d664a4e55d48b5997b6213f2be523ad10e61e2c))
* **release:** 支持手动清理覆盖缓存 ([d74b7ff](https://github.com/11273/QzonePhoto/commit/d74b7ffb3026074c44dbb193915f8fc63af5c891))
* **setting:** 修复“动态信息”设置失效的问题 ([#54](https://github.com/11273/QzonePhoto/issues/54)) ([04ebac8](https://github.com/11273/QzonePhoto/commit/04ebac84eaa8442b8ab8401e64600519778deec0))
* **update:** 以 GitHub 正式版本校验更新源 ([2467b7e](https://github.com/11273/QzonePhoto/commit/2467b7e0de2285e8af1d3edbb75c6a02f785e825))
* **website:** 完善下载状态与桌面端体验 ([50a4484](https://github.com/11273/QzonePhoto/commit/50a448486744bda11297d91ad0736ad1750355e3))

### ⚡ Performance Improvements | 性能优化

* **download:** 优化自适应并发与限流重试 ([2cd1b78](https://github.com/11273/QzonePhoto/commit/2cd1b78d9d5ba7a0d5667361fd071f6ca250488e))

### 💄 Styles | 代码格式

* **tasks:** 精简上传下载管理器状态布局 ([cafb3c5](https://github.com/11273/QzonePhoto/commit/cafb3c5d7b710e8b3f7cf6da076fbd456e3050cd))

### 🔧 Continuous Integration | CI 配置

* **pr:** 规范贡献提交流程与审查检查 ([c7f5706](https://github.com/11273/QzonePhoto/commit/c7f57064418a15df0fb385b8b03fe82078fb9961))

## [2.8.0](https://github.com/11273/QzonePhoto/compare/v2.7.0...v2.8.0) (2026-09-30)

### ✨ Features | 新功能

* **app:** 完善媒体浏览与联系人交互 ([2809a5b](https://github.com/11273/QzonePhoto/commit/2809a5b4e782c7e9117950790ac9530afd091447))
* **contacts:** 支持群成员浏览与联系人备份 ([a25690c](https://github.com/11273/QzonePhoto/commit/a25690c463d4db647be2bb76f3fd121371c7b732))
* **feeds:** 完善动态内容与日志访客浏览 ([3ca8296](https://github.com/11273/QzonePhoto/commit/3ca829624c3142238539ad10069a1c52f31b3c23)), closes [#50](https://github.com/11273/QzonePhoto/issues/50)
* **feeds:** 展示可获取的完整点赞与评论 ([310b6d4](https://github.com/11273/QzonePhoto/commit/310b6d4afe96b026435b4c32ef03f0dd65092fa9)), closes [#50](https://github.com/11273/QzonePhoto/issues/50)
* **feeds:** 支持复制完整动态内容 ([5f54232](https://github.com/11273/QzonePhoto/commit/5f542320b3055173ddb57ce0af1516a41075a9ed))
* **media:** 补齐视频悬停预览与播放回退 ([5a56b12](https://github.com/11273/QzonePhoto/commit/5a56b126ec056bdc54c75b450024d9f6aaa33de2))
* **media:** 优化照片视频浏览与状态反馈 ([aa2707b](https://github.com/11273/QzonePhoto/commit/aa2707b1709ba2c42c1cacebc265c15e2b72c756))
* **navigation:** 在桌面端打开用户空间 ([c4bd703](https://github.com/11273/QzonePhoto/commit/c4bd7033d4e71717f5bc5ac75ad23cfb13a48dd4))
* **tasks:** 重构上传下载与任务管理 ([62a63c5](https://github.com/11273/QzonePhoto/commit/62a63c5c3b66283ba8d41d7f7ccae542ebecda8d))
* **theme:** 统一节日主题与官网视觉 ([d853f8e](https://github.com/11273/QzonePhoto/commit/d853f8e5c3ad500270b5740bcb8965f43dca3e86))

### 🐛 Bug Fixes | Bug 修复

* **app:** 修复演示访客接口空值异常 ([89368de](https://github.com/11273/QzonePhoto/commit/89368de17587813a7de6c751134575422fbec25d))
* **contacts:** 保留联系人列表浏览位置 ([52aeb8f](https://github.com/11273/QzonePhoto/commit/52aeb8ffc9f0c5b51616627b2279ea3e1939cc75))
* **download:** 保留照片的原始时间 ([0107a35](https://github.com/11273/QzonePhoto/commit/0107a35b4fd1a49cc3d570d43899027d28b636a6))
* **download:** 避免动态发布时间覆盖照片 EXIF ([9387d8b](https://github.com/11273/QzonePhoto/commit/9387d8bbc383ef7eda2ee12246a882e97c29d73c))
* **download:** 下载目录使用标准 QQ 号 ([3fd19fa](https://github.com/11273/QzonePhoto/commit/3fd19fa8e227fe56bae2d7563845689ba1f6868a))
* **download:** 校验媒体内容并修正文件后缀 ([31f3b8a](https://github.com/11273/QzonePhoto/commit/31f3b8a18202d725e4a9af64541aa9e84cac3f2f))
* **feeds:** 按官方评论结构保留回复内容 ([5798a61](https://github.com/11273/QzonePhoto/commit/5798a61ffeff799754c3ceb331941ea86471381e)), closes [#50](https://github.com/11273/QzonePhoto/issues/50)
* **feeds:** 保留接口返回的全部点赞用户 ([7ec2ffa](https://github.com/11273/QzonePhoto/commit/7ec2ffa205a52d05625dcf9500b7201915deae54))
* **feeds:** 补齐点赞者和评论回复展示 ([d209ba3](https://github.com/11273/QzonePhoto/commit/d209ba317e0bc9b6b5414acb0f1ce6b9013bd019)), closes [#50](https://github.com/11273/QzonePhoto/issues/50)
* **feeds:** 完善互动名单与内容状态 ([ef4949e](https://github.com/11273/QzonePhoto/commit/ef4949e1d89f0449cb5989c4a7ef31013bc5c744))
* **linux:** 完善 AppImage 离线启动兼容 ([fff21f8](https://github.com/11273/QzonePhoto/commit/fff21f843e3ebaad5e489dae3c6d576b8b7f07c8))
* **linux:** 完善 AppStream 元数据 ([08642df](https://github.com/11273/QzonePhoto/commit/08642df78e763b978f3c32d4d2fd062c562d2556))
* **login:** 统一账号登录加载状态 ([44351d9](https://github.com/11273/QzonePhoto/commit/44351d9bbf06bebebc893b98706907b8c186cd3e))
* **login:** 优化退出登录过渡状态 ([06b0877](https://github.com/11273/QzonePhoto/commit/06b0877b332f536bad9667ca04844fecdf3113a8))
* **media:** 统一视频手动播放与音量偏好 ([f750e99](https://github.com/11273/QzonePhoto/commit/f750e99b23fb28f7d6df0864adedf9b320dac0d7))
* **navigation:** 返回空间时保留列表和滚动位置 ([a9925ae](https://github.com/11273/QzonePhoto/commit/a9925ae0a3305ccc859fdf228a1648ae4a4e3b86))
* **pagination:** 分页失败后仍可继续加载 ([615ff0d](https://github.com/11273/QzonePhoto/commit/615ff0d6dd90851d04aa75789a9b084b9c05b0ab))
* **photo:** 修复单张下载与照片删除参数 ([26ca771](https://github.com/11273/QzonePhoto/commit/26ca77170c27461fc39257cb3cc8a1343d3c4d84))
* **release:** 加固发布说明与工作流校验 ([dcdc867](https://github.com/11273/QzonePhoto/commit/dcdc8670c973642999f1d3190cd845830c1562b2))
* **release:** 修复 R2 工作流依赖安装 ([e8d11c9](https://github.com/11273/QzonePhoto/commit/e8d11c960d674e554897ddfc6477b06d7b3c9948))
* **release:** 修复无证书时 macOS 构建 ([d3fa323](https://github.com/11273/QzonePhoto/commit/d3fa323dea19005158b8bab8c54ebbb5b595dcce))
* **release:** 修正 R2 覆盖脚本 ([f6b2b70](https://github.com/11273/QzonePhoto/commit/f6b2b7084d7671a0b4141ef58769e810710b3093))
* **release:** 支持重建未稳定发布 ([ab29932](https://github.com/11273/QzonePhoto/commit/ab299324c4d9557bc00ed15bef83b8e249664808))
* **tasks:** 完善传输进度与获取状态反馈 ([79886e2](https://github.com/11273/QzonePhoto/commit/79886e2f5520ae7a34475956995c4cd929d88cb9))
* **ui:** 优化容量说明提示 ([dfb7d4d](https://github.com/11273/QzonePhoto/commit/dfb7d4d24af5544a7d17394f7237fba6962936fd))

### 💄 Styles | 代码格式

* **album:** 统一相册弹窗与节日主题细节 ([3e92150](https://github.com/11273/QzonePhoto/commit/3e921506a18a889c00336b10c90265b01be6f83d))
* **ui:** 统一选中态与无障碍交互 ([a7fd13d](https://github.com/11273/QzonePhoto/commit/a7fd13dcab15241af623628f555b9c93587f78f5))

### 📝 Documentation | 文档

* **readme:** 补充联系人备份与新增功能说明 ([e63ed33](https://github.com/11273/QzonePhoto/commit/e63ed33f68ec91395368dd69484ed12922f1f782))
* **release:** 更新产品说明与演示截图 ([8653e6d](https://github.com/11273/QzonePhoto/commit/8653e6d162302e365c35caa10a72eb0677630233))

### 👷‍ Build System | 构建

* **release:** 强化发布校验与依赖安全 ([232860b](https://github.com/11273/QzonePhoto/commit/232860b34a1380cf92e8a95d35ff3fd86cefd3a3))

## [2.7.0](https://github.com/11273/QzonePhoto/compare/v2.6.0...v2.7.0) (2026-07-26)

### ✨ Features | 新功能

* **download:** 支持保留动态媒体信息 ([75145d9](https://github.com/11273/QzonePhoto/commit/75145d96205e355c2c6eeca5cbedf1fc8b985ec9))
* **download:** 支持保留动态图片文案 ([2822e74](https://github.com/11273/QzonePhoto/commit/2822e748046a4fdca4521d552c6d295e511fc3ad)), closes [#44](https://github.com/11273/QzonePhoto/issues/44)
* launch official website and harden releases ([870e8c4](https://github.com/11273/QzonePhoto/commit/870e8c491c9256a9f458f74d050875ce2968e496))
* **photo:** 支持批量复制动态图片链接 ([2fd2cfc](https://github.com/11273/QzonePhoto/commit/2fd2cfc9ba944cf24efe7ab6013a345e3b8305ce))
* **photo:** 支持批量复制图片链接 ([6d327ed](https://github.com/11273/QzonePhoto/commit/6d327edfbb8ac4b64b5e9961f95901132feb2b37)), closes [#42](https://github.com/11273/QzonePhoto/issues/42)
* **release:** 强化 R2 发布与安全更新流程 ([433dcae](https://github.com/11273/QzonePhoto/commit/433dcae54bd927e73eb47ad4b322d7331bd20d65))
* **release:** 完善更新链路与 R2 发布校验 ([a7244c6](https://github.com/11273/QzonePhoto/commit/a7244c68d193a0a19e725df1f5fb4a18e5ec8009))
* **update:** 优化更新体验与品牌展示 ([9539089](https://github.com/11273/QzonePhoto/commit/95390895f152c41ccbced2a2baadd2f756e9b2cc))
* **website:** 优化官网体验与检索 ([623f24e](https://github.com/11273/QzonePhoto/commit/623f24e1867bea81b4bb7b4e622fd3e12d923c48))
* **website:** 重构官网视觉与下载体验 ([64c9aa4](https://github.com/11273/QzonePhoto/commit/64c9aa4be388e063d5ff16d3c031a68b9c2603ce))

### 🐛 Bug Fixes | Bug 修复

* **app:** 修复更新检查与相册加载状态 ([2be5da7](https://github.com/11273/QzonePhoto/commit/2be5da73f8c673b129520fa252b64bed3048ce28))
* **brand:** optically center the legacy Z-star icon ([7f193b1](https://github.com/11273/QzonePhoto/commit/7f193b15316bc857bf857ec798ed9f60c2813f0b))
* **brand:** synchronize exact legacy transform outputs ([ec5c312](https://github.com/11273/QzonePhoto/commit/ec5c31288e5a015b7e5706790273ddef75ca7d65))
* **build:** 关闭 DMG 自动收缩 ([ad257d6](https://github.com/11273/QzonePhoto/commit/ad257d6025f826d21467ff035d4d77b43012db89))
* **login:** 修复代理环境启动空白 ([16aa589](https://github.com/11273/QzonePhoto/commit/16aa589ec8176828cf57050b58e92ab40f4fbefb))
* **release:** 复用已验证发布清单 ([98d5971](https://github.com/11273/QzonePhoto/commit/98d597116ced5507a19748064d69ecb7cc9d6a0e))
* **release:** 修复多架构更新元数据 ([66ca80d](https://github.com/11273/QzonePhoto/commit/66ca80d7a722d7fbf7446b12e6420ca85ee044db))
* **release:** 修复历史版本回退发布 ([8779b99](https://github.com/11273/QzonePhoto/commit/8779b99297b99f32b7c92723358a99b34c92111e))
* **release:** 支持稳定通道回退 ([81954d2](https://github.com/11273/QzonePhoto/commit/81954d2fa2185b77ce0350fb3dfd68945f5c9809))
* **security:** 使用随机令牌限制 qzone-local 文件访问 ([#45](https://github.com/11273/QzonePhoto/issues/45)) ([dddcae3](https://github.com/11273/QzonePhoto/commit/dddcae3d807b5985e1a4801b09b569ac71038d7b))
* **security:** 完善本地媒体访问限制 ([80f4e79](https://github.com/11273/QzonePhoto/commit/80f4e791545cce0ca84f36fb250c12dddafaa1a1))
* **security:** 延长本地媒体令牌并自动重试 ([5f85a9e](https://github.com/11273/QzonePhoto/commit/5f85a9e1790cb98ec4ee9f4055d3583ca4c5d5b0))
* **update:** 修复 R2 检查超时兜底 ([772356a](https://github.com/11273/QzonePhoto/commit/772356abd6ed8b5f7ae24cb0b489e8bef50dc9a9))
* **update:** 移除重复的重启安装入口 ([2e864cf](https://github.com/11273/QzonePhoto/commit/2e864cf8cf2ddb1ce771c5b1dfeaba5eab7f9aac))
* **update:** 优化更新来源与发布兜底 ([9b4e163](https://github.com/11273/QzonePhoto/commit/9b4e16362636a70aff63c828d9e89888c14e1456))
* **website:** 更新 Apple 芯片下载提示 ([ef74978](https://github.com/11273/QzonePhoto/commit/ef74978553e8f3dd01b0c90f0a01f1e73045a5b7))
* **website:** 统一版本选择边框 ([9201c59](https://github.com/11273/QzonePhoto/commit/9201c593693e4fee5d55536ca4e7ff7c63fabe7e))
* **website:** allow Cloudflare Analytics under CSP ([b5f9fa6](https://github.com/11273/QzonePhoto/commit/b5f9fa6616c7eb8807681050f092aba3bb67e083))

### 👷‍ Build System | 构建

* **mac:** 移除安装包目标的固定架构 ([592e8c8](https://github.com/11273/QzonePhoto/commit/592e8c81c5168d0243534a80ad59575f2e70a930))

### 🔧 Continuous Integration | CI 配置

* **actions:** 升级官方 Action 运行时 ([6552d1e](https://github.com/11273/QzonePhoto/commit/6552d1e280300fb2bd895a396500e80dd357516c))
* **github:** 完善 PR 检查与协作规范 ([9675a23](https://github.com/11273/QzonePhoto/commit/9675a23ba1651defa50d3d76191fd8c176ada51d))
* **release:** 拆分验证发布与 R2 同步 ([ab3cb46](https://github.com/11273/QzonePhoto/commit/ab3cb466ae32cb61f00ad3a78ce3337e8aa8ea90))
* **release:** 修复 32 位 Windows 构建依赖安装 ([42a9c7b](https://github.com/11273/QzonePhoto/commit/42a9c7b28d1a578df2ab23dc4894652d91a3768a))

### 🎫 Chores | 其他更新

* **config:** 停止跟踪环境变量文件 ([eeaba9a](https://github.com/11273/QzonePhoto/commit/eeaba9ace7ae037649a138f105642da7631de6aa))

## [2.6.0](https://github.com/11273/QzonePhoto/compare/v2.5.0...v2.6.0) (2026-06-18)

### ✨ Features | 新功能

* **feedback:** 支持上传脱敏诊断日志 ([2822878](https://github.com/11273/QzonePhoto/commit/282287877c89821d09f1efb257bb176232d36afe))
* **feeds:** 支持留言板动态流 ([ebd661a](https://github.com/11273/QzonePhoto/commit/ebd661ad259948fb9e2c47075605b7e962e0b654))

### 🐛 Bug Fixes | Bug 修复

* declare pnpm dependencies and build approvals ([b1c9bdf](https://github.com/11273/QzonePhoto/commit/b1c9bdfa729220900b9af67741ba903b4af2621e))
* **download:** 保留照片时间并维持媒体顺序 ([310178d](https://github.com/11273/QzonePhoto/commit/310178dc262bc1f67156b9f99e033caed0faca7b)), closes [#38](https://github.com/11273/QzonePhoto/issues/38)
* **feeds:** 兼容 QQ 空间动图媒体地址 ([b70fa25](https://github.com/11273/QzonePhoto/commit/b70fa258db93c5da8425395ddd385e36ab8f58c7))
* **feeds:** 优化留言板图片和回复展示 ([3f62d43](https://github.com/11273/QzonePhoto/commit/3f62d431c28702f9113365160f640c91c5702f06))
* **login:** 增加登录态恢复超时兜底 ([5f5115f](https://github.com/11273/QzonePhoto/commit/5f5115fdd21ec6c09ef7979144a6bcecc0265364)), closes [#39](https://github.com/11273/QzonePhoto/issues/39)
* **preview:** 兜底预览图片和外链打开 ([79cd1fa](https://github.com/11273/QzonePhoto/commit/79cd1fa67e50b68413bd4745286a23fac790bf3d))

### ♻ Code Refactoring | 代码重构

* **ui:** 使用组件替换表情图标 ([f45262c](https://github.com/11273/QzonePhoto/commit/f45262ced4b7ab88204aaa69311e8dcdd0e26f2b))

### 🔧 Continuous Integration | CI 配置

* pin Windows release runner to 2022 ([e6c982a](https://github.com/11273/QzonePhoto/commit/e6c982aa859a27d85628d42a8aa0031822bea2d9))

## [2.5.0](///compare/v2.4.0...v2.5.0) (2026-06-06)

### ✨ Features | 新功能

* **feedback:** 新增应用内反馈入口 20e0afc
* **feeds:** 支持动态媒体下载和 QQ 号访问 4a2b5f0, closes #11 #12
* **notice:** 接入公告并优化分页重试 2ee6281
* **notice:** 优化公告中心体验 ebb0cbc
* **ui:** 收敛公告上报并优化更新提示 e634f3d
* **ui:** 优化反馈公告与标题栏体验 a29085c
* **upload:** 1GB 视频 / 默认原图 / 多文件并发 / 弹窗设计系统对齐 ([#10](undefined/undefined/undefined/issues/10)) 1b10013

### 💄 Styles | 代码格式

* **ui:** 调整 win 顶栏左右入口布局 0963f7f
* **ui:** 调整标题栏 GitHub 图标间距 b5c5486

### 💅 Polish | 优化

* 优化标题栏弹窗打开顺序 c0d24d9

## [2.4.0](///compare/v2.3.0...v2.4.0) (2026-05-07)

### ✨ Features | 新功能

* **photo:** 好友抽屉接入 QQ 号查询入口 + 按分组批量下载好友相册 fa4bcea

## [2.3.0](///compare/v2.2.2...v2.3.0) (2026-04-25)

### ✨ Features | 新功能

* **photo:** 接入相册访客接口 + 关键文本一键复制 4f3682f
* 接入 QQ 真实好友分组并保留亲密度入口 574556b

### 🐛 Bug Fixes | Bug 修复

* cgi_list_photo 脏数据容错并修正照片分页续拉 e9f3cf8

### ♻ Code Refactoring | 代码重构

* **photo,video:** 充实左侧 sidebar、视频卡片极简化、补全已有接口字段 5c5e6c8
* **photo:** 相册头部权限信息改为标题旁灰字 + 详情 popover 203c5cf
* **ui:** 照片 timeline 卡片化 + 上传/下载管理器空状态 + 侧栏 chip 自动换行 9677bcb
* 把 cgi_list_photo 容错逻辑下沉到 service 层并放宽触发条件 5275c2c

### 📝 Documentation | 文档

* README 重构 — 451→216 行，按工具型 app 标准结构重排 27082d9
* 更新 README + 替换截图 + 写入新功能说明 615fee6

### 🎫 Chores | 其他更新

* **ui:** 全局 ds-dialog 暗色对话框样式 + 1024/480 响应式补全 75d9b1f
* **ui:** 全局设计令牌统一 + 主题色对齐 + 复制位点扩展 c8cbcaf, closes #60a5fa f56c6c/#e6a23c

## [2.2.2](///compare/v2.2.1...v2.2.2) (2026-04-23)

### 🐛 Bug Fixes | Bug 修复

* macOS 打包走 ad-hoc 递归重签，修复 Tahoe 下启动即崩 695c3a3
* 好友相册点问号不再请求 getAlbumQA，避免接口报错 bd99d4a

## [2.2.1](///compare/v2.2.0...v2.2.1) (2026-04-22)

### 🐛 Bug Fixes | Bug 修复

* 让 cgi_list_photo 获得稳定 qq_photo_key，根治批量下载/回翻预览的加密占位 cd420c2

### 🎫 Chores | 其他更新

* 修复 ESLint 报错与告警 7a0b92b

## [2.2.0](///compare/v2.1.0...v2.2.0) (2026-04-21)

### ✨ Features | 新功能

* 好友隐藏数据展示与动态流增强 da95815

### 🐛 Bug Fixes | Bug 修复

* 一键下载时保留上一次的 qq_photo_key，避免批量下载落入加密占位图 eaf76cc
* 好友QQ号脱敏显示，与自己的QQ号行为一致 724e11c
* 好友信息改为悬停头像展示，修复照片流快速切换竞态 f0c2842
* 好友模式下相册问答显示"仅相册主人可见"提示 647244c
* 好友模式下跳过相册问答API调用，避免触发登出 2e7c427
* 所有辅助API调用添加skipAuthCheck，防止偶发-3000触发登出 0ad15cc

### 🎫 Chores | 其他更新

* 更新 release.yml，优化 Node.js 和 pnpm 安装步骤 a7ce236
* 注释掉调试日志以清理代码 bb854d0

## [2.1.0](///compare/v2.0.0...v2.1.0) (2026-04-05)

### ✨ Features | 新功能

* 优化相册选择逻辑，好友模式下默认选中第一个相册 f0788ec
* 好友照片模块，网格卡片布局展示好友动态照片 e66fc24
* 好友相册模块与相册问答查看功能 ea2dc94
* 添加富文本组件，支持解析@提及和表情，优化评论和回复展示 901d4c2
* 添加开发环境远程调试端口配置 e0457d9

### 🐛 Bug Fixes | Bug 修复

* 升级 electron-builder 修复 pnpm 10.29.3+ 间接依赖丢失问题 a9427e0, closes #9618

### ♻ Code Refactoring | 代码重构

* 优化相册和视频模块的样式，调整标题和按钮布局，更新动画时长以提升用户体验 9bc5f20
* 更新自定义标题栏样式，调整布局以增强响应性和用户交互体验 ec68c7b

### 📝 Documentation | 文档

* 修复README截图文件名拼写错误，补充好友动态功能描述，统一格式 0d934a0
* 更新README.md，增强功能描述，添加上传和下载管理部分，移除不再使用的截图 3fcedde
* 更新README.md，重构内容布局，增强功能描述和视觉效果 e619408

### 🎫 Chores | 其他更新

* 日志清理 移除/注释 Pusher 及 Service 层中的冗余高频调试日志，清理 Lint 警告。 8599ad3

### 💅 Polish | 优化

* 优化自动加载更多功能，优化照片、视频和动态模块的内容填充体验 3344ccb
* 优化隐私遮罩样式和交互效果 f0d168a

## [2.0.0](///compare/v1.6.0...v2.0.0) (2026-01-02)

### ✨ Features | 新功能

* 添加照片模块中的视频预览功能，优化视频播放体验，移除视频模块预览中的隐私模式相关样式 7b71ed5
* 添加视频模块，支持获取视频列表和播放功能，优化视频统计信息展示 ba3ca96
* 添加获取QQ空间动态和删除动态功能，优化相册模块切换体验 4f97093
* 添加隐私模式支持，媒体项增加隐私遮罩和模糊效果，优化用户隐私保护体验 e736676
* 添加隐私模式支持，视频卡片和播放器增加隐私遮罩，优化用户隐私保护体验 d36035e

### 🎫 Chores | 其他更新

* 更新LOGO，优化视觉效果 3934b4d

## [1.6.0](///compare/v1.5.0...v1.6.0) (2025-12-16)

### ✨ Features | 新功能

* 添加QQ号脱敏显示功能，支持点击切换显示状态 9a0f35c

### 🐛 Bug Fixes | Bug 修复

* 优化相册名称生成逻辑，添加时间戳和ID后缀以减少冲突 3e58e74
* 强制指定模式以确保数据完整性，更新相册列表获取参数 064b9be
* 更新存储空间显示逻辑，修改标签为“已用容量” 4141a7c
* 获取用户昵称时中文乱码 043038a

## [1.5.0](///compare/v1.4.0...v1.5.0) (2025-12-16)

### ✨ Features | 新功能

* 按创建时间排序相册列表 d1a5a60
* 更新相册信息展示，添加存储空间显示功能并优化格式化逻辑 00698f2
* 添加定时刷新本地账号列表功能，优化登录体验 de77e4a

### 🐛 Bug Fixes | Bug 修复

* 更新相册分类名称为“其他”，优化滚动处理逻辑以支持防抖和动画状态管理 d962a7e

### ♻ Code Refactoring | 代码重构

* 重构相册列表获取功能的参数支持，优化相册数据加载逻辑 7cc2803

## [1.4.0](///compare/v1.3.0...v1.4.0) (2025-12-15)

### ✨ Features | 新功能

* 更换视频元数据提取功能，支持获取视频时长和封面 2c309d1
* 添加相册类型文本映射与展示，优化相册信息布局 2d91957

## [1.3.0](https://github.com/11273/QzonePhoto/compare/v1.2.1...v1.3.0) (2025-11-08)

### ✨ Features | 新功能

* 添加打开QQ空间官网功能，支持在新窗口中加载用户页面并设置相关cookies ([2f28099](https://github.com/11273/QzonePhoto/commit/2f28099eca7f6dba85a6a1a0c532fec9006f9f2e))
* 添加批量删除照片功能，支持用户选择并删除相册中的照片 ([e61b3c5](https://github.com/11273/QzonePhoto/commit/e61b3c5b1ac2614273d8103a81a1f9407106d6ca))

### 💅 Polish | 优化

* 优化相册信息展示与滚动交互体验 ([7355b63](https://github.com/11273/QzonePhoto/commit/7355b636dccfd8c27b0d09ded0d808abfaea26ce))

## [1.2.1](https://github.com/11273/QzonePhoto/compare/v1.2.0...v1.2.1) (2025-10-19)

### ✨ Features | 新功能

* 增强登录界面，添加二维码刷新功能和扫码状态提示，优化用户体验 ([49c59b2](https://github.com/11273/QzonePhoto/commit/49c59b2a570985a33f583e7426c84a52eafb51b9))

### ♻ Code Refactoring | 代码重构

* 使用 path.basename 替代手动分割路径，简化文件名提取逻辑 ([6a65710](https://github.com/11273/QzonePhoto/commit/6a65710ea816a007059c4644b9d352eda842d216))

## [1.2.0](https://github.com/11273/QzonePhoto/compare/v1.1.1...v1.2.0) (2025-10-19)

### ✨ Features | 新功能

* 优化应用关闭流程，增加状态管理和清理超时保护 ([a4de3f4](https://github.com/11273/QzonePhoto/commit/a4de3f49aa3e3b3d8fb5541b3ece421f3da712fa))
* 优化文件上传体验，减少分页大小并按需生成预览 ([7360b87](https://github.com/11273/QzonePhoto/commit/7360b87a6c52248217922ec8c4fe7426ee83bafc))
* 增加视频文件上传支持，添加视频预览功能及相关处理逻辑 ([97fbef3](https://github.com/11273/QzonePhoto/commit/97fbef3e71a77ecb41a61ef83a65899497fb2e0d))
* 增强上传服务，添加用户登录状态检查与推送管理，优化任务处理逻辑 ([f70b30a](https://github.com/11273/QzonePhoto/commit/f70b30ae4b2be443f2d942f684f68ba1e3d6a097))
* 显示相册问题以及相册权限 ([630c247](https://github.com/11273/QzonePhoto/commit/630c24742ae91f364b66caa42a75296239f895c1))
* 添加上传功能及文件处理支持 ([53901f2](https://github.com/11273/QzonePhoto/commit/53901f201dc1da6358d22859c47025ff5d5bd3fe))
* 添加视频文件预览支持，优化任务列表加载和预览缓存逻辑 ([046f683](https://github.com/11273/QzonePhoto/commit/046f6832a5f5465b0df2b52a772c08d7bea04148))
* 添加认证过期处理机制，支持全局监听和提示 ([9fd9f13](https://github.com/11273/QzonePhoto/commit/9fd9f13b381d83dcdc8deac76b60edafe6e5a6e1))

### ♻ Code Refactoring | 代码重构

* 移动开发者工具打开逻辑至窗口准备就绪事件 ([444fe89](https://github.com/11273/QzonePhoto/commit/444fe890ebd5a8b5212614c2f4a0b325b5d41c84))

## [1.1.1](https://github.com/11273/QzonePhoto/compare/v1.1.0...v1.1.1) (2025-07-06)

### 🐛 Bug Fixes | Bug 修复

* 部分视频无法预览与下载失败 ([7a712f7](https://github.com/11273/QzonePhoto/commit/7a712f7cd07552aa878769a8d620b4fd69f70d0b))

### 🔧 Continuous Integration | CI 配置

* release.yml ([5b0bd88](https://github.com/11273/QzonePhoto/commit/5b0bd88794f5767f92dd3104dc7891c291c06bf6))
* release.yml ([eef2bad](https://github.com/11273/QzonePhoto/commit/eef2bad5abb7607ad57e415c2c2a450eb710b563))

### 💅 Polish | 优化

* 开发环境跳过更新检查 ([1a4393a](https://github.com/11273/QzonePhoto/commit/1a4393a2f8195bcda383e3cf406678571ef390e8))

## [1.1.0](https://github.com/11273/QzonePhoto/compare/v1.0.4...v1.1.0) (2025-07-06)

### ✨ Features | 新功能

* 支持视频查看与下载 ([2df5e13](https://github.com/11273/QzonePhoto/commit/2df5e13cc7877519ca6b09efedfc7bbc9a649ccf))

### 🐛 Bug Fixes | Bug 修复

* 更新问题 ([780b77e](https://github.com/11273/QzonePhoto/commit/780b77e0e759b05211da8d10d2472a8ac9644de0))

### 💅 Polish | 优化

* 下载照片优先原图下载以及文件名优化 ([8b141bc](https://github.com/11273/QzonePhoto/commit/8b141bc76c98000157621e3595f6b21beda1f9d4))
* 优化文件名显示与一键下载 ([fe91458](https://github.com/11273/QzonePhoto/commit/fe91458eb1dbc5193221a2e902366616832fb304))
* 状态推送优化频率 ([57489c4](https://github.com/11273/QzonePhoto/commit/57489c48f633f7e1d3b5588aaa6bbcec1d707215))

## [1.0.4](https://github.com/11273/QzonePhoto/compare/v1.0.3...v1.0.4) (2025-07-05)

### 🔨 Configuration | 配置

* 去除mac签名 ([24fb3a8](https://github.com/11273/QzonePhoto/commit/24fb3a8a2bfc36a14a8f36655f60c03e74796920))

## [1.0.3](https://github.com/11273/QzonePhoto/compare/v1.0.2...v1.0.3) (2025-07-05)

### 🐛 Bug Fixes | Bug 修复

* 修复自动更新问题 ([66a9014](https://github.com/11273/QzonePhoto/commit/66a901460e528728fb8132eb0e3f2a13a9fbc92a))

### 🔨 Configuration | 配置

* release-it ([20f8bc1](https://github.com/11273/QzonePhoto/commit/20f8bc1dcd7dad0557b5b0d393c43b2270719f42))

## [1.0.2](https://github.com/11273/QzonePhoto/compare/v1.0.1...v1.0.2) (2025-07-05)

### 🔨 CONFIG | 配置

* note ([d87c052](https://github.com/11273/QzonePhoto/commit/d87c052a27bf9c61e5b7bbcebe150bfa6fdec680))

## 1.0.1 (2025-07-05)

### ✨ Features | 新功能

* QQ空间图片下载 ([00068e4](https://github.com/11273/QzonePhoto/commit/00068e4950d74c1f8af6a4506a1d5f18a8a6fbf9))

### 🐛 Bug Fixes | Bug 修复

* 默认下载位置错误 ([0ed9ba5](https://github.com/11273/QzonePhoto/commit/0ed9ba55a7ed5a0d2bacc959613ae6d87d2f7f33))

### 🔧 Continuous Integration | CI 配置

* action ([d4ead00](https://github.com/11273/QzonePhoto/commit/d4ead003af97d4dcd75de5de9bbd6e5c2449bf28))
* ref_name ([71a1d24](https://github.com/11273/QzonePhoto/commit/71a1d24eb1a8775d034c2b6209b50df02fad5f79))

### 🔨 CONFIG | 配置

* 打包配置优化 ([cace14d](https://github.com/11273/QzonePhoto/commit/cace14d6c2abfcd31b7c92e5253ebb758438c69b))
* 打包配置优化 note ([d65b76e](https://github.com/11273/QzonePhoto/commit/d65b76e93f3dafdbef41ae1cd9c1294e49b83ee6))
* 构建名称问题 ([a787b5e](https://github.com/11273/QzonePhoto/commit/a787b5e03b3d6a1cda5e0b12c42c48bada777d90))
