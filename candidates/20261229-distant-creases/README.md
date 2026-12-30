# 芝大 22 件远档的硬边与阴影

[166 张同镜图](views.md) · [逐帧 RGB 校验](frames.csv) · [分辨率对照](lighting.json) · [硬边与顶点记录](creases.json) · [前版本](previous.json) · [实物差量](patches/)

## 范围和判断

本批 22 件只换远档主体。每个面角原有的坐标、UV、法线、切线、贴图连接和 FBX 版本全部保留。每一个旧顶点按原有面角法线索引分组，需要不同法线的组分用同位置的点。保留使用次数最多的组，其他组另建点。只写 Vertices、PolygonVertexIndex、Edges 三个数组。所有附层、近中档 FBX、PNG 和共享贴图设置与各自前版本的 SHA-256 相同。

在 Blender Cycles 中，一些硬边共用顶点时，转角附近出现暗斑，个别墙面大面积变暗。四个方向初筛后，取每栋最明显的方向保持机位和光照不变，用 12 采样复测。另一个方向作外观复查。带 diffuse 后缀的机位关闭法线贴图，保留原基色和原照明。图中窗和专用表面用固定色辨位。

只收录主机位在 96、160、240 像素宽度下平均 RGB 绝对差下降、亮度结构相似度同时上升的版本。以实物中档为参照，在近似线性光下按覆盖率缩小后回到 8 位色域，统计整帧。机位由初筛选出，不能外推为全方向平均。图表中明暗区域按平均通道差超过 22 且至少一通道差超过 28 的八连通像素计。附加镜头、暗部增加和关闭法线贴图的结果也保留。

逐栋独立打包，ZIP 合计 110,220,944 → 110,246,852 字节，变化 +25,908。最大单件 16,169,970 字节。审核图、脚本和差量都不装入游戏目录。原生 Blender 回导 138 个 FBX，共 1,661,233 三角面。FP32 及额外半精度测试均无面积不大于 10⁻⁹ 的 UV 三角形，也没有精度转换翻面。

三校 153 个导入单元的初筛共渲染 1,232 张诊断帧。26 件进入复测，22 件收录于此，哥大 Butler Library 独立收录在其草稿分支。另 3 件沿用原件。以宽 160 像素为例，Anatomy Building 两项变化分别为 +0.039 和 −0.0058，Taft House 为 −0.106 和 −0.0004，Henry Hinds Laboratory 为 +0.014 和 +0.0004。这些原件仍待检查其他误差来源。

22 个 ZIP 合计 110,220,944 → 110,246,852 字节，增加 25,908 字节。图表和重放脚本不计入导入目录。

## 每件实测

表中三角数按远档主体与该档全部层分别列出。画面对照取主机位宽 160 像素，亮度结构相似度以 1 为最佳。

| 模型 | 机位 | 主体 / 合计 | ZIP 字节 | 绝对差 | 亮度结构相似度 |
|---|---|---:|---:|---:|---:|
| [AlumniHouse](views.md#alumnihouse) | front | 271 / 471 | 1,336,623 → 1,337,701 | 7.239 → 6.546 | 0.77133 → 0.78029 |
| [BillingsHospital](views.md#billingshospital) | rear | 253 / 5439 | 10,397,274 → 10,398,403 | 4.948 → 3.184 | 0.92683 → 0.95551 |
| [BoothHarperCenter](views.md#boothharpercenter) | flank | 500 / 5729 | 2,286,697 → 2,287,998 | 1.935 → 1.835 | 0.96622 → 0.96935 |
| [CampusNorthResidential](views.md#campusnorthresidential) | rear | 498 / 4046 | 5,141,537 → 5,143,536 | 2.891 → 2.856 | 0.94908 → 0.94961 |
| [CatheyDining](views.md#catheydining) | rear | 402 / 402 | 430,272 → 428,676 | 1.046 → 0.773 | 0.98249 → 0.99047 |
| [ChicagoLyingIn](views.md#chicagolyingin) | rear | 500 / 1384 | 5,422,904 → 5,424,785 | 6.536 → 2.433 | 0.90192 → 0.96313 |
| [ClassicsBuilding](views.md#classicsbuilding) | front | 500 / 727 | 16,168,114 → 16,169,970 | 5.871 → 5.577 | 0.86242 → 0.86541 |
| [DavidRubensteinForum](views.md#davidrubensteinforum) | front | 358 / 358 | 1,016,881 → 1,018,373 | 7.003 → 6.734 | 0.90277 → 0.91017 |
| [InternationalHouse](views.md#internationalhouse) | front | 440 / 1918 | 9,970,484 → 9,972,185 | 8.171 → 4.341 | 0.84415 → 0.90986 |
| [JuddHall](views.md#juddhall) | flank | 492 / 978 | 4,069,377 → 4,071,368 | 6.787 → 6.499 | 0.82923 → 0.83970 |
| [KellerCenter](views.md#kellercenter) | flank | 356 / 1340 | 1,299,926 → 1,301,520 | 7.229 → 6.965 | 0.82575 → 0.83632 |
| [MaxPalevskyEast](views.md#maxpalevskyeast) | rear | 466 / 898 | 1,198,460 → 1,199,263 | 1.574 → 1.476 | 0.98371 → 0.98969 |
| [MidwayStudios](views.md#midwaystudios) | front | 422 / 476 | 556,039 → 557,797 | 3.462 → 2.221 | 0.89310 → 0.91732 |
| [QuadrangleClub](views.md#quadrangleclub) | rear | 498 / 637 | 2,663,298 → 2,665,197 | 4.005 → 3.766 | 0.87743 → 0.88061 |
| [RosenwaldWalker](views.md#rosenwaldwalker) | rear | 499 / 1121 | 9,299,680 → 9,301,612 | 3.291 → 3.208 | 0.93346 → 0.93660 |
| [SaiehHall](views.md#saiehhall) | front | 500 / 1090 | 12,389,730 → 12,391,832 | 3.244 → 2.968 | 0.92041 → 0.92451 |
| [SaiehWoodlawn5740](views.md#saiehwoodlawn5740) | rear | 365 / 512 | 1,195,744 → 1,192,981 | 9.804 → 4.298 | 0.85436 → 0.88637 |
| [SaiehWoodlawn5750](views.md#saiehwoodlawn5750) | rear | 371 / 447 | 831,072 → 828,954 | 9.410 → 3.665 | 0.77011 → 0.84312 |
| [SnellHitchcock](views.md#snellhitchcock) | roof | 500 / 1533 | 6,415,387 → 6,417,534 | 2.232 → 2.113 | 0.95097 → 0.95278 |
| [StuartHall](views.md#stuarthall) | roof | 500 / 1148 | 15,779,492 → 15,781,067 | 2.172 → 1.692 | 0.94376 → 0.94696 |
| [WilderHouse](views.md#wilderhouse) | front | 484 / 738 | 1,031,982 → 1,034,095 | 5.789 → 4.520 | 0.82856 → 0.82985 |
| [WilliamEckhardtResearchCenter](views.md#williameckhardtresearchcenter) | rear | 464 / 500 | 1,319,971 → 1,322,005 | 4.250 → 3.935 | 0.82560 → 0.82884 |

原生回导逐三角校准，所有面角位置和 UV 逐值相同，实际导入角法线与更改前夹角最高 0.6621834°。原 FBX 的法线数组、法线索引均未修改。网格顶点平均法线与所在面冲突的筛查计数从 110 到 0，筛查同时计入三角形三个顶点均近乎垂直于面法线的情形。此项只说明导入器求平均的行为，独立统计的原作角法线前后均无背向。不同导入器可重建或重新合并顶点。上述画面为离线试验，尚不能说明 CS2 中产生相同暗斑或得到相同改善。

## 重放

在 Linux 上使用 Blender 4.3.2 和[锁定的库版本](requirements.txt)。从本目录运行。FULL 是 [12 月 27 日完整树](../20261227-chicago-windows-and-vertex-frames/) 中经过 SHA-256 核验的实物根目录，WORK 指向空的新路径。脚本从同一个 FULL 独立取出前后版本，不串联覆盖。

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
```

第二步还会从前版本再次生成每份变动的 FBX，逐字节核对，并在临时目录二次回导。省略 --render 可只复验实物。RGB 核对需相同浮点和渲染环境。按 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings) 分列主体与附层，后续在获准的 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 中复查硬边、日夜切档、玻璃、地形、碰撞和保存重载。实机进度仍为 0/153。
