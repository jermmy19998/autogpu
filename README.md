# AutoGPU · AutoDL 抢卡助手 / AutoDL GPU Availability Assistant

[简体中文](#中文) | [English](#english)

## 中文

Chrome Manifest V3 扩展，用于扫描 AutoDL Pro 实例并按规则轮询开机或创建实例。侧栏提供库存条件、运行状态、日志和桌面通知。无需构建，无需填写账号、密码或 Token，不使用第三方服务。

### 安装

1. 下载并解压 [AutoGPU-Chrome-v1.0.0.zip](dist/AutoGPU-Chrome-v1.0.0.zip)，或使用本项目目录。
2. 在 Chrome 打开 `chrome://extensions`，启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
4. 登录 AutoDL，固定扩展并点击 AutoGPU 图标。扫描会自动连接已打开的标签页；页面异步加载时最多等待 12 秒。

### 已有实例自动开机

1. 打开 https://www.autodl.com/console/instance/pro/list 并等待列表加载。
2. 在侧栏点击「扫描当前页面」，勾选需要开机的实例。
3. 设置轮询间隔和运行时限。间隔为 1–300 秒，不按开机价格筛选。
4. 勾选费用确认并点击「开始守候」。扩展点击选中实例的「开机」，识别网站的开机确认框后点击「确定」。库存不足时会在后续轮询继续尝试。
5. 仅当实例显示「运行中」且不是无卡模式时发送成功通知；所选实例全部成功后任务结束。

任务期间请保持所选实例在当前页，不要切换分页、筛选或编辑实例。标准开机确认框会自动确认。

### 自动抢租新实例

1. **先扫描一次已有实例列表**，保存创建前当前页的实例 ID 基线（有效期 10 分钟）。使用默认排序和第一页，确保当前页能容纳新实例；不要同时在其他窗口创建实例。
2. 打开 https://www.autodl.com/create/pro，在原网页选好**按量计费、CUDA、GPU 数量、系统盘、镜像和启动命令**。这些复杂配置由网站原生表单处理。
3. 在扩展点击「扫描当前页面」，保存配置并读取地区、GPU 和型号规格，然后选择允许轮询的地区。
4. 设置规则。例如「只抢这些 GPU」填 `5090`；或将包含留空、排除填 `3090，4090D`。规格支持包含和排除，排除优先；关键词不区分大小写、以逗号分隔，包含列表中任一关键词匹配即可。
5. 可设置最低 vCPU、最低内存和 GPU 数量，不按价格筛选。CPU／内存按网页规格范围下界判断，GPU 数量必须与原网页一致。
6. 勾选费用确认并启动。扩展通过切换地区触发网站自身库存刷新，检测符合条件的 GPU、选择规格，再点击「创建并开机」。不会调用私有 API 或模拟账号凭据。
7. 请求提交后进入提交锁：等待跳转实例列表，并确认一个新增实例进入「运行中」后发送成功通知。最多自动提交一次创建请求。

**提交后遇到库存竞争、弹窗、失败提示或三分钟未确认成功，任务会停止并保留锁定。** 请先核对实例列表是否已创建，再点击「已核对，解除锁定」后重新启动。结果不明时不会重复提交，以避免重复创建付费实例。创建页没有库存刷新按钮，当前适配要求至少有两个可切换地区。

### 停止、通知与数据

- 停止条件可设为运行指定时长（1–1440 分钟），或运行到指定日期时间（按本机时区计算，须为未来时间）。停止后不再执行后续抢卡操作，但不会关闭已运行实例，也不能撤销已提交请求。
- 关闭侧栏不会停止任务。「停止」可停止后续点击，但不能撤销已提交的开机或创建请求。
- 刷新页面、关闭目标标签页或退出 Chrome 会停止任务；重新打开后不会自动恢复付费操作。提交锁在重启后保留。
- Chrome 必须保持运行且电脑保持唤醒。后台标签页可能被 Chrome 节流或丢弃；轮询间隔是每轮操作完成后的等待时间（最低 1 秒），页面加载和点击等待另计，不保证每秒发送请求。可将 AutoDL 加入 Chrome「始终保持这些网站处于活跃状态」。
- 通知使用 Chrome 桌面通知，请确认系统未屏蔽 Chrome 通知。
- 登录失效、验证码、未知弹窗或配置变化会使任务暂停；扩展不绕过验证，也不会点击释放、关机或重置。
- 配置、任务和最多 80 条日志只保存在扩展本地存储。扩展不读取或上传密码、Cookie 或 Token。

### 验证与已知限制

适配依据为 2026-10-30 AutoDL 公开前端中的 `.instance-table`、`.deploy-gpu-select`、`.deploy-machine-type-item`、`.current-price` 及原生确认框。网站页面结构改变时，可能需要更新 `adapter.js`。

当前开发环境访问创建页会跳转登录，**尚未在已登录账号上实测真实开机或付费创建**。自动化测试覆盖页面夹具解析、规则筛选、跨标签任务锁和停止竞争；不代表已验证真实库存竞争下的成功。首次使用建议只选择一个实例，并设置较短运行时限。

新实例通过当前列表页的 ID 差集识别，无法覆盖隐藏分页、其他并发创建或列表排序变化；发现多个新实例时会暂停。本工具不做全账号后台扫描，不绕过 AutoDL 限制，也不保证抢卡成功。

### 开发

```powershell
npm install
npm test
npm run check
npm run package
```

加载扩展不需要 Node.js 或 npm。直接在普通浏览器打开 `panel.html` 会显示明确标记的示例界面，自动操作不可用。

[回到顶部](#autogpu--autodl-抢卡助手--autodl-gpu-availability-assistant) · [English](#english)

## English

AutoGPU is a Chrome Manifest V3 extension for scanning AutoDL Pro instances and polling for instance startup or new-instance availability according to your rules. Its side panel provides inventory filters, task status, logs, and desktop notifications. No build step, account credentials, password, or token is required. The extension does not use third-party services.

### Installation

1. Download and extract [AutoGPU-Chrome-v1.0.0.zip](dist/AutoGPU-Chrome-v1.0.0.zip), or use this project directory.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Select **Load unpacked** and choose the directory containing `manifest.json`.
4. Sign in to AutoDL, pin the extension, and click the AutoGPU icon. Scanning connects to an already-open tab and waits up to 12 seconds for asynchronously loaded content.

### Start Existing Instances

1. Open https://www.autodl.com/console/instance/pro/list and wait for the list to load.
2. In the side panel, select **Scan current page** and choose the instances to start.
3. Set the polling interval and run limit. The interval is 1–300 seconds. Startup price is not used as a filter.
4. Confirm the cost notice and select **Start monitoring**. AutoGPU clicks **Start** for selected instances and confirms the site's standard startup dialog. If capacity is unavailable, it retries on a later poll.
5. A success notification is sent only when an instance shows **Running** and is not in no-GPU mode. The task ends when every selected instance succeeds.

Keep the selected instances on the current page during the task. Do not change pages, filters, or instance settings. Standard startup confirmation dialogs are confirmed automatically.

### Create and Start a New Instance

1. **Scan the existing instance list first** to save a baseline of instance IDs on the current page. The baseline expires after 10 minutes. Use the default sorting and first page, ensure the page can show the newly created instance, and do not create instances in another window at the same time.
2. Open https://www.autodl.com/create/pro and configure **pay-as-you-go billing, CUDA, GPU count, system disk, image, and startup command** using the site's native form.
3. Select **Scan current page** in the extension. Save the configuration, read the available regions, GPUs, and model specifications, then choose regions to poll.
4. Set GPU filters. For example, enter `5090` under **Only these GPUs**; or leave the include field blank and enter `3090, 4090D` under **Exclude**. Specifications support include and exclude filters, with exclusions taking precedence. Keywords are case-insensitive and comma-separated; any included keyword may match.
5. Optionally set minimum vCPU, memory, and GPU count. Price is not used as a filter. CPU and memory are checked against the lower bound of the displayed range. GPU count must match the original page configuration.
6. Confirm the cost notice and start. AutoGPU triggers the site's own inventory refresh by switching regions, checks matching GPUs, selects a specification, then clicks **Create and start**. It does not call private APIs or simulate account credentials.
7. After submitting, a submission lock is applied. AutoGPU waits for navigation to the instance list and confirmation that one new instance is **Running** before sending a success notification. At most one create request is submitted automatically.

**If capacity competition, a dialog, an error message, or a lack of success confirmation occurs within three minutes after submission, the task stops and keeps the lock.** Check the instance list before selecting **Verified, release lock** and restarting. AutoGPU will not resubmit when the outcome is uncertain, to avoid duplicate paid instances. The create page has no inventory refresh button; the current adapter requires at least two switchable regions.

### Stopping, Notifications, and Data

- Stop conditions can be a duration (1–1440 minutes) or a future date and time (interpreted in the computer's local time zone). Once stopped, no further claim actions occur. Running instances are not shut down, and submitted requests cannot be canceled.
- Closing the side panel does not stop a task. **Stop** prevents subsequent clicks but cannot undo a submitted startup or create request.
- Refreshing the page, closing the target tab, or quitting Chrome stops the task. Reopening does not resume paid actions. The submission lock persists across restarts.
- Chrome must remain open and the computer awake. Chrome may throttle or discard background tabs. The polling interval is the wait after each completed operation (minimum one second); page loading and click waits add time, so requests are not guaranteed every second. Consider adding AutoDL to Chrome's **Always keep these sites active** list.
- Notifications use Chrome desktop notifications. Make sure Chrome notifications are allowed by the operating system.
- Expired login sessions, CAPTCHAs, unknown dialogs, or changed settings pause the task. AutoGPU does not bypass verification or click release, shutdown, or reset controls.
- Configuration, task state, and up to 80 log entries are stored only in the extension's local storage. AutoGPU does not read or upload passwords, cookies, or tokens.

### Verification and Limitations

The adapter is based on AutoDL's public frontend as observed on 2026-10-30, including `.instance-table`, `.deploy-gpu-select`, `.deploy-machine-type-item`, `.current-price`, and native confirmation dialogs. Changes to the site's page structure may require updates to `adapter.js`.

The development environment is redirected to login when accessing the create page, so **real startup and paid creation have not yet been tested with a signed-in account**. Automated tests cover page-fixture parsing, rule filtering, cross-tab task locks, and stop races; they do not establish success under real inventory competition. For an initial trial, select one instance and use a short run limit.

New instances are identified by comparing IDs on the current list page. Hidden pages, concurrent creation elsewhere, or list reordering are not covered; the task pauses if multiple new instances are detected. This tool does not scan the entire account in the background, bypass AutoDL restrictions, or guarantee GPU availability.

### Development

```powershell
npm install
npm test
npm run check
npm run package
```

Node.js and npm are not required to load the extension. Opening `panel.html` directly in a regular browser shows a clearly labeled demo; automated actions are unavailable there.

[Back to top](#autogpu--autodl-抢卡助手--autodl-gpu-availability-assistant) · [简体中文](#中文)
