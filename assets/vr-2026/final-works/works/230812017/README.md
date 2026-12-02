# WebXR 保险箱解谜（JIEMI）

单文件 A-Frame / WebXR 解谜场景：用手电筒照出墙上三幅画的隐藏数字，集齐线索后在保险箱键盘输入 3 位密码，开门取出宝石并注视通关。所有依赖均在本地，断网可运行。

- 主页面：`webxr-room.html`
- 技术栈：A-Frame **1.4.2** + super-hands **3.0.6**（均为本地 `vendor/` 副本）
- 密码：**042**（左墙 0 / 中间 4 / 右墙 2）

---

## 一、我改了什么

**资源与模型**
- 依赖全部本地化：`vendor/aframe.min.js`、`vendor/super-hands.min.js`，无任何 CDN 引用，断网可跑。
- 保险箱用 `<a-asset-item>` 预加载 `assets/safe.glb`；高面数模型用**不可见 Box 代理**（`class="interactive"`、`data-raycast-proxy`、`sphere-collider`）承载射线检测，视觉模型作为子实体且不挂 `interactive`；`<a-assets>` loaded 后才设置 `gltf-model`，并按包围盒自动缩放居中。

**线索与显影**
- 三面墙（左 / 中 / 右）各一幅 `<a-plane>` 画作（0.8m × 1.0m、中心高 1.5m），带 `data-normal-src` / `data-reveal-src` / `data-clue-digit`，初始为普通贴图、`shader: flat`；补建了左右两堵墙使"三面墙"成立。
- 新增 `clue-reveal` 组件：用世界坐标判断画作是否落在手电 SpotLight 的**射程（5m）+ 锥角（30°）+ 灯亮（intensity>0）**内，满足则切到显影贴图，带 **0.2s 防抖**；切换时派发 `clue-revealed` 事件。

**手电筒**
- 聚光灯为手柄子实体（`class="flashlight-spot"`），朝向随手柄；`flashlight-toggle` 用 **trigger 控制 intensity（1.5 / 0）**开关，不再用 `visible`。
- 新增 `desktop-flashlight`：桌面按 **F** 切换相机上的调试聚光灯，"视线即手电"，方便不进 VR 测试显影。

**线索收集与密码联动**
- 新增 `clue-tracker`（挂场景根）：收集显影数字到 Set，`getRevealedDigits()` 按发现顺序返回，`reset()` 清空。
- `safe-open`（密码校验 / 开门）：新增 `requireClues` 门槛（默认 `true`），未集齐三位时即使密码正确也在数字面板显示"线索不足"1.5 秒并拒绝开门；集齐后输入正确密码，门绕本地 **Y 轴 -105°** 缓动打开；密码错误显示 `ERR`。

**其它交互与体验**
- `keypad-input`：3 位输入、`_ _ _` → `* * *`、满 3 位发 `password-submit`、`clear()`，按键支持手柄点按。
- `dial-rotate`：密码盘只绕本地 Y 轴旋转（当前为透明）。
- `gaze-victory`：门开后注视宝石 3 秒触发通关面板。
- `scene-reset`：返回主菜单一键复位门 / 密码盘 / 键盘 / 宝石 / 手电 / 胜利面板 / 玩家位置。
- 舒适度 `comfort-locomotion`：Snap 45° 转身 + 分步传送 + 隧道视野暗角。
- 中文文字改用 `canvas-text`（CanvasTexture），不依赖外部字体；左上角性能 HUD 显示 FPS / DrawCall / Triangles / 眼高 / 进度。

---

## 二、怎么运行

> 需要通过本地 HTTP 访问（`file://` 无法加载 GLB，且 WebXR 要求安全上下文）。

**1. 启动本地服务器（端口 8000）**

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

**2. 桌面浏览器打开**

```
http://localhost:8000
```

桌面操作：
- 鼠标拖动转视角；
- **F** 开关调试手电，把画放到画面正前方停约 0.2 秒即显影；
- 鼠标点击保险箱数字键输入密码，点"返回主菜单"重置。

**3. 头显（Quest 等）进入 VR**

WebXR 需要安全上下文，二选一：
- `adb reverse tcp:8000 tcp:8000`，然后在头显浏览器打开 `http://localhost:8000`；
- 或为 `serve.ps1` 配置受信任 HTTPS 证书后访问局域网地址。

打开后点页面右下角 **Enter VR / 进入 VR**。VR 中用手柄抓取桌上手电、按住扳机照画显影，点数字键输密码。

**目录结构**

```
webxr-room.html          主页面（全部组件内联）
serve.ps1                本地静态服务器（端口 8000）
vendor/                  A-Frame / super-hands 本地依赖
assets/                  保险箱模型 + 六张画作贴图
```

---

## 三、已知简化

- **密码固定为 `042`**，写死在 `safe-open` 的 `code` 上。
- **线索只校验"是否集齐三个数字"，不校验位次**：画作只显示数字、不标注是第几位，密码顺序由玩家已知。
- **显影的方向判定是近似**：用聚光灯实体的世界 `-Z` 作为前向（与其 target 指向一致），并非真实光照/阴影计算。
- **密码盘 `dial-rotate` 仅作旋转交互**，不参与密码逻辑。
- **通关计时以"门已打开"为前提**，未开门注视宝石不计时。
- **桌面 F 手电是调试辅助**，正式玩法为 VR 手柄手电。
- **传送为分步瞬移**（简化实现），非抛物线 / 平滑移动。
- **`scene-reset` 暂未调用 `clue-tracker.reset()`**：返回主菜单后已收集的线索仍保留（重玩不会清空）。

---

## 四、哪些是占位

- **保险箱模型 `assets/safe.glb`** 为现成模型，非定制建模。
- **六张画作贴图**为网络图片（三张风景 + 数字 0/4/2），**含第三方水印**，仅作课堂演示占位，正式使用需替换为自制或已授权素材。
- **手电筒、宝石、密码盘、桌子、房间**均为基本几何体搭的占位造型。
- **"返回主菜单"是场景内重置**，并非独立的主菜单界面。
- **无音效 / 配乐**（未实现）。
