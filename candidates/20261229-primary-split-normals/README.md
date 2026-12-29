# 芝大近中档墙角与门窗阴影

[274 张同镜对照](views.md) · [画面差异](lighting.json) · [FBX 回导与文件摘要](readback.json) · [逐档硬边](creases.json) · [前版本](previous.json) · [模型差量](patches/)

选取 18 件在 Blender 同镜图中出现局部异常暗斑的模型。只校正 36 份近、中档主体的顶点共享关系。近中远三档所有 103 份 FBX 共 1,363,293 个三角面，面数、外形、模型高程、贴图坐标和三档放置不变。PNG、设置、窗面、玻璃、特殊附层与远档文件均按前版本逐文件比对 SHA-256。18 份 ZIP 合计从 119,064,344 调整为 115,445,649 字节，节省 3,618,695 字节。部分旧文件重新压缩后缩小，部分模型拆分点位后略增，详见下表。

本批仅处理表面阴影。场地标高、地形、各栋檐口简化等仍按后续专项记录判断。

## 模型与画面

按面角原有法线索引区分共享同一坐标的点。先选原生回导时平均顶点法线与面向冲突、近乎垂直或与面角法线近反向的三角面，再包括超过[各件阈值](selection.json)的大面。阈值单位 m²，为零的资产检查全部点。对入选位置的所有相邻面，出现次数最多的法线组沿用原点，其余组分配同位置的点。这样可限制增加的顶点数。只改 Vertices、PolygonVertexIndex、Edges 三个数组，恢复三者后逐节点核验全部原始数据。

按保存版本复建后，原始与新 FBX 的逐角坐标和 UV 一致。原生 Blender 4.3.2 回导的面角法线最大夹角变化 0.6168540°。最大变化位于 Swift Hall 的原生回导数据，FBX 文件保存的角法线逐值未变。FBX 面角法线背向计数前后都是 0。顶点平均法线筛查报警由 4,758 降为 0。报警按三角面计数，可能位于遮挡处。物理朝向、屏幕亮度、引擎内法线处理分别判断。FP32 及额外 FP16 模拟无面积不大于 10⁻⁹ 的 UV 三角面或精度转换翻面。

表内近中档差异为两个整体机位的均值，中远档差异为包含远档参照的机位。按近似线性光覆盖率缩到 160 像素宽，回到 8 位色域后取 RGB 平均绝对差，越小表示相邻档画面越接近。独立保留 96、160、240 像素宽的亮度结构相似度、绝对差和局部细节对照。各项指标可能不同步。带 diffuse 后缀的视角仅关闭法线贴图。Cycles 每帧 12 个采样，窗面与特殊层用固定色辨位。

| 资产 | 变更档次 | 远档主体 / 含附层 | ZIP 字节，前 → 后 | 近中档差异 | 中远档差异 | 最大连续提亮 / 变暗像素 |
|---|---|---:|---:|---:|---:|---:|
| [BondChapel](views.md#bondchapel) | 近中 | 496 / 496 | 10,228,723 → 10,272,170 | 1.237 → 1.179 | 4.691 → 4.495 | 170 / 6 |
| [BondSwiftCloister](views.md#bondswiftcloister) | 近中 | 500 / 500 | 7,673,028 → 7,696,274 | 1.688 → 1.571 | 3.210 → 2.622 | 440 / 57 |
| [BurtonJudsonCourts](views.md#burtonjudsoncourts) | 近中 | 499 / 1537 | 11,618,211 → 10,303,303 | 0.387 → 0.387 | 2.271 → 2.258 | 1,863 / 0 |
| [DavidRubensteinForum](views.md#davidrubensteinforum) | 近中 | 358 / 358 | 1,018,373 → 903,713 | 0.971 → 0.984 | 7.159 → 6.261 | 926 / 1 |
| [GreenHall](views.md#greenhall) | 近中 | 499 / 833 | 5,592,879 → 5,635,197 | 1.036 → 0.999 | 2.695 → 2.697 | 95 / 8 |
| [HaskellHall](views.md#haskellhall) | 近中 | 497 / 720 | 7,579,585 → 7,640,428 | 0.927 → 0.925 | 3.937 → 3.929 | 155 / 1 |
| [IdaNoyesHall](views.md#idanoyeshall) | 近中 | 499 / 719 | 7,530,818 → 7,580,174 | 0.306 → 0.306 | 2.257 → 2.203 | 92 / 0 |
| [InternationalHouse](views.md#internationalhouse) | 近中 | 440 / 1918 | 9,972,185 → 8,076,162 | 1.464 → 1.410 | 3.176 → 3.152 | 582 / 11 |
| [JuddHall](views.md#juddhall) | 近中 | 492 / 978 | 4,071,368 → 3,834,031 | 0.782 → 0.781 | 7.023 → 6.823 | 7,621 / 16 |
| [KellerCenter](views.md#kellercenter) | 近中 | 356 / 1340 | 1,301,520 → 1,365,024 | 0.717 → 0.661 | 3.273 → 1.931 | 2,618 / 5 |
| [KentChemicalLaboratory](views.md#kentchemicallaboratory) | 近中 | 491 / 491 | 5,920,032 → 6,101,515 | 0.375 → 0.374 | 2.594 → 2.515 | 8,341 / 27 |
| [LoganArts](views.md#loganarts) | 近中 | 500 / 574 | 7,959,933 → 7,888,845 | 0.564 → 0.564 | 1.098 → 0.810 | 821 / 26 |
| [RobieHouse](views.md#robiehouse) | 近中 | 500 / 766 | 8,680,992 → 8,777,216 | 0.972 → 0.956 | 1.610 → 1.509 | 97 / 1 |
| [RosenwaldWalker](views.md#rosenwaldwalker) | 近中 | 499 / 1121 | 9,301,612 → 9,338,245 | 1.011 → 1.004 | 3.261 → 3.117 | 190 / 6 |
| [SaiehWoodlawn5740](views.md#saiehwoodlawn5740) | 近中 | 365 / 512 | 1,192,981 → 1,117,927 | 2.445 → 2.425 | 5.859 → 5.757 | 206 / 26 |
| [SunnyGymnasium](views.md#sunnygymnasium) | 近中 | 499 / 1023 | 4,610,563 → 4,296,158 | 1.117 → 1.118 | 2.016 → 1.844 | 200 / 2 |
| [SwiftHall](views.md#swifthall) | 近中 | 499 / 1544 | 12,474,989 → 12,660,507 | 0.406 → 0.379 | 4.570 → 4.118 | 99 / 23 |
| [YoungMemorial](views.md#youngmemorial) | 近中 | 480 / 684 | 2,336,552 → 1,958,760 | 1.508 → 1.484 | 5.546 → 5.545 | 150 / 4 |

复查时保留下列相邻档差异略增的情况。近中档包括 DavidRubensteinForum、SunnyGymnasium。中远档包括 GreenHall。暗斑修复按原始硬边、同镜和关闭法线贴图的对照核实。最大连续亮暗区按平均变化大于 22 且单通道变化超过 28 的八连通像素计。

## 复验方法

Linux x86_64、Blender 4.3.2 与[固定依赖](requirements.txt)。在当前目录运行，FULL 指向已核过哈希的 [12 月 27 日候选](../20261227-chicago-windows-and-vertex-frames/)实物根目录，下一层为 Chicago。WORK 是未创建的目录。两份版本各自取自 FULL，禁止顺次叠加差量。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
```

第二步从前版重新生成变动文件，逐字节比对。省略 --render 时只复验模型。RGB 摘要需相同渲染、浮点和版本环境。参照 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings) 分列主体与含附层数。游戏导入器可能重新合并顶点或重建法线，仍需在获准的 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 中核验斜坡、昼夜、切档、玻璃、碰撞和重载。三校实机 0/153。
