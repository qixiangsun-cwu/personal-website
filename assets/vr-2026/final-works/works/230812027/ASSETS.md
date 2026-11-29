# 模型资产清单（程序化建模）

本作品**没有引用外部 GLB / GLTF 文件**。按任务书第 7 条「GLB/GLTF 导入或程序化建模均可」的口径，全部资产由 Three.js 基础几何体在运行时生成，因此离线可用、无版权与许可风险。

| 资产 | 实现方式 | 复用位置 |
|---|---|---|
| 展馆主体（地面 / 墙 / 天花板 / 立柱 / 红毯） | BoxGeometry + CanvasTexture 地砖纹理 | 全场景 |
| 四展区展台与说明牌 | CylinderGeometry + BoxGeometry + CanvasTexture 文字 | 四展区 |
| 五件藏品（浑天仪、瓷瓶、神秘匣、玉璧、卷轴） | Torus / Sphere / Cylinder / Box / Lathe 几何体组合 | 展区 1—4 |
| 宝箱与箱盖 | Box + 铰链旋转动画 | 珍宝库 |
| 实体密码键盘与 12 个数字按键 | Box + CanvasTexture 数字贴片 | 珍宝库 |
| 装饰（吊灯、壁灯、桌椅、植物、地钉） | 基础几何体；地钉用 InstancedMesh 合批 | 全场景 |
| 3D UI 面板与性能面板 | Plane + CanvasTexture | VR 模式 |

**性能优化对照**：地钉装饰关闭实例化时 DrawCall 上升（同一中心视角实测 148 → 189，其他视角读数不同），详见 README 与论文第四章。

**音效**：Web Audio API 实时合成，无音频文件；详见 README「配乐与音效」章节。

**说明**：`cover.jpg` 为封面截图，`xr-data.json` 为一次完整流程导出的体验数据，均非模型资产，放在作品根目录便于提交。
