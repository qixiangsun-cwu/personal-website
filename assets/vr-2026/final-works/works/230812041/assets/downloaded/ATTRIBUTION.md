# 模型资产版权说明（许可卡 · 一页版）

本目录 4 个 `.glb` 为网络下载的**真实模型资产**，来源统一为
**Khronos glTF Sample Assets**（https://github.com/KhronosGroup/glTF-Sample-Assets ），
经 jsDelivr 镜像下载。为控制 WebXR 三角面与加载体积，几何做了 LOD 减面、贴图压到 512 px；
模型来源与许可条款未变。运行时由页面以相对路径
`assets/downloaded/*.glb` 本地 fetch 加载（不经过任何 CDN）。

| 文件 | 模型 | 作者 / 版权 | 许可 | 许可原文 |
|---|---|---|---|---|
| `lantern.glb` | Lantern（旧式木提灯） | © 2017 Microsoft | CC0 1.0 Universal | `LICENSE-Lantern.md` |
| `avocado.glb` | Avocado（切开的牛油果） | © 2017 Public | CC0 1.0 Universal | `LICENSE-Avocado.md` |
| `boombox.glb` | BoomBox（便携收音机） | © 2017 Public | CC0 1.0 Universal | `LICENSE-BoomBox.md` |
| `duck.glb` | Duck（橡皮鸭） | © 2006 Sony Computer Entertainment America | SCEA Shared Source License 1.0 | `LICENSE-Duck.md` + `LICENSE-SCEA.txt` |

**说明**：CC0 三个模型可自由使用、修改、再分发，无需署名；Duck 采用 SCEA Shared Source
License 1.0，允许免费使用、修改与分发（含 Object Form），但需保留许可与版权声明，
故随附完整条款文本。四个模型在 localhost / https 下会作为「沙滩遗物」进入小岛场景（非交互装饰），
并同时在「模型资产检视台」逐个陈列；不参与游戏主流程判定，也不用于任何商业用途。

其余 16 个 `.glb`（`pine / oak / birch / palm / deadwood` 5 种约 8 m 高的树，加
`rock / dune / wreck / sign / chest / shovel / bottle / guardian / coin / flag / compass`，
共 4,821 三角面）位于上一级 `assets/` 目录，
由本作品自带的 `tools/build_assets.py`（纯 Python glTF 2.0 / GLB 写出器）程序化生成，
属本人原创，无第三方素材。

另 5 个写实增强 GLB 位于 `assets/user/`：`realBroadleaf / realFir` 来自本人提供的
`model/tree/tree_small_02_4k.gltf` 与从部分下载包中恢复的 `fir_tree_01`，
`realRock / realFlower / realChest` 来自 `model/other/` 下的苔石、蒲公英与宝箱；
草地 / 土路 / 落叶贴图来自 `model/grass`、`Ground3`、`leaves4`。
均由 `tools/optimize_user_models.js` 减面与压缩，保留原始贴图与许可信息，
未引入第三方新素材。冷杉包仅下载到 75%，只使用了其中完整的一棵树，已在脚本中注明。
中文文字、藏宝图、音效均由 Canvas 2D / WebAudio 实时生成，无字体、图片、音频外部素材。


**Kenney Nature Kit（自然素材包）**：`assets/kenney/` 下 12 个 `.glb` —— 
`tree_pineTallA_detailed / tree_oak / tree_default / tree_palmTall / tree_thin_dark`（5 种树）、
`grass_leafs`、三色花 `flower_redA / flower_yellowB / flower_purpleC`、`plant_bush`、
`rock_largeA`、`mushroom_redGroup`，来自 Kenney（https://kenney.nl/assets/nature-kit），
许可 **CC0 1.0**，可自由使用、修改与再分发，无需署名；此处仍标明来源。
原文件位于 `model/nature/kenney_nature-kit/Models/GLTF format/`，
由 `tools/inject_kenney_assets.py` 原样 base64 内嵌进 HTML，
场景内的草、花、灌木、蘑菇、石头与 5 种 8m 树均由这些模型实例化渲染。
