# 素材来源、署名与实现

## 主角色及服饰

- 用户提供的原文件：`mother_female_outfit_pack.glb`；项目保留的清理/绑定来源文件位于 `assets/character/`。
- 来源作品：**00amza — Mother Female Outfit Pack**，[Sketchfab 模型页](https://sketchfab.com/3d-models/mother-female-outfit-pack-4c6dd13f194546ac8efeadb79ad82221)。原模型页元数据标记 **CC BY 4.0**；[许可文本](https://creativecommons.org/licenses/by/4.0/)要求保留作者、作品名、来源链接和许可说明。
- 运行时角色：`assets/character/doll-v2.glb`。由本地 Blender 脚本重建 22 骨骼蒙皮，再将原模型的松散服饰部件分离并整理；网页不加载旧版 `character-v10.glb`。
- `assets/character/wardrobe-map.json` 记录32件由原套装拆出的服装/鞋/袜/帽网格。原模型的3种发型与6类饰品也作为独立目录项。
- `core/tailor.js` 和 `core/catalog.js` 另生成18件程序化搭配单品，补齐九类共59件。生成物是项目代码创建的低模几何，不是第三方下载模型。眼睛纹理变体位于 `assets/character/eyes/`，由 Pillow 脚本处理原身体贴图以表现六种虹膜颜色。
- 姿势由 `core/rig.js` 根据 `core/poses.js` 的双骨目标点运行求解；本版只做图1前四个姿势（P01–P04），它们是本项目新增动画，不是原模型动画。原模型没有手指骨骼，因此 P02 用手腕方向和文字气泡近似“指向”。

## 咖啡馆道具

- **uqi0033 — Low-Poly Cafe Asset Pack**，[Sketchfab 模型页](https://sketchfab.com/3d-models/low-poly-cafe-asset-pack-084c6df80168426b85803c46bc09f9c0)，页面标记 **CC BY 4.0**；[许可文本](https://creativecommons.org/licenses/by/4.0/)。随作品展示或分发时保留作者、名称、链接和许可。
- 页面整理后的本地模型：`assets/scene/low-poly-cafe-assets.glb`。以单件形式加入咖啡馆，包含桌、吧台、座椅、杯子、台灯、盆栽等；不将其称为原创。

## 用户提供的卡通角色与动画包

- 用户提供的本地目录：`D:\BaiduNetdiskDownload\u3d角色卡通模型动画素材`。其中包含 `Eri 1.0`、`Hoshi 1`、`Naoko 1.1`、`Riko 1.3` Unity packages，以及重复副本。
- 本项目实际接入 `Eri 1.0.unitypackage` 内的 `Animations/Anim@Bye.fbx`。`tools/retarget_suriyun_animation.py` 将 22 个人形关节映射到 `DollRig22`，导出动画片段 `assets/animation/suriyun-eri-bye.glb`；网页漫游入场时播放一次。原始 Unity packages / FBX 未复制进项目。
- 署名：**S SURIYUN — Eri**，[Unity Asset Store 产品页](https://assetstore.unity.com/packages/3d/characters/humanoids/humans/eri-82607)。该页标示 Standard Unity Asset Store EULA 与 Single Entity 许可类型；它不是 CC BY 素材。用户提供目录里没有独立许可文件或购买凭证，因此本项目不代替用户账户中的许可记录；公开分享或转交项目源文件前，应按购买账户与适用 EULA 核对可分发范围。
- 同一目录还提供 Hoshi、Naoko、Riko 包；本版本没有把这三包的角色网格加入运行时。角色主体继续使用上文注明的 Mother Female Outfit Pack。

## 项目自制与参考

- 咖啡馆门面、樱花车站、电车、樱花树与花瓣、交互热点、世界空间衣柜镜、姿势册及场景结构由项目代码程序化创建，采用低多边形和马卡龙色彩。
- 九个动作的摆姿参考用户提供的图片；这些参考图没有复制到 v2 工程，也不作为可分发素材。
- 本次没有从 CG 模型网或 Free3D 下载新模型；站台/电车/门面等均由程序化几何表达。

## 第三方代码

- Three.js r128：`three.min.js`、`GLTFLoader.js`，使用 MIT 许可；完整文本在 `THREE-LICENSE.txt`。
- 页面不依赖 CDN、在线字体、模型或纹理。运行时素材均从本地加载。

## 分发注意

CC BY 4.0 允许在遵守署名条件的前提下分享和改编，但第三方模型不因此成为项目原创，也不应拆出单独冒充原创或单独转售。旧角色资产 `assets/character/character-v10.glb` 的来源许可仍未核实；公开分享项目时排除它。保留其余项目许可文件与本说明。
