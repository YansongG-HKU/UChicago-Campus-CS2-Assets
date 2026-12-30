# 芝加哥大学 · 屋面、入口与远档复验

截至 2026-12-27，本批 34 个独立导入单元，225 份 FBX 从差量重建并在 Blender 4.3.2 重新打开。远档主体合计 39,741 → 11,598 三角。独立 ZIP 合计 178.12 → 176.50 MB，以十进制计。完整目录含本校 88 个单元。三校离线首检仍为 119 个独立资产，另有宾大 Quad 34 段，CS2 Editor 和游戏验收仍为 0/153。

## 34 栋的远档窗背

仅改 34 份远档主体 FBX。去掉的 28,143 个三角面都有同一位置的独立窗层和更后的支撑面。逐面检查角点配对，再用 10 个点确认后方 7 厘米内有同向支撑。不符合条件的面保留。近档、中档、所有独立窗层、PNG 和 settings 均保持原字节。每栋 16 个方向的窗层投影均未丢失可见像素，最低交并比 0.999923。另附[固定相机像素差](pixel-diff.json)。

Billings Hospital 的远档主体 5,438 → 253，独立窗层仍保留。Belfield 没有重新制作窗排或贴图。Haskell 两段次脊在模型中约 21.875 米，比[存档相对高度](../../docs/haskell-lidar-roof-height-check-20261119.md)中值低约 0.31 至 0.33 米。两期[影像的端点口径不同](../../docs/haskell-stuart-field-reference-followup-20261119.md)，留待配准。[分区测点](details/HaskellHall-sections.json)

Baker 沿用上一批单体坡面。固定组合接缝仍需单独按上一版锁定矩阵重建。庭院三个点和采光窗断面保留疑项。Classics 和 Jones 部分窗面在近档有多层对应，距离或角度超出匹配阈值。窗面本身未改，见各楼记录的 uvtrace。

## 逐项核对

数字见[完整表](assets.csv)。高度列是 17 视角检查中，中远档在同一平面位置最高可见表面相差大于 1 米的投影面积。其值包括檐口和附属体量，不能当作测绘误差。特殊窗层、玻璃等在总数中单列。图中采用固定颜色表示特殊表面，实机着色待验。

| 资产和核验记录 | 远档主体三角 | 远档全层 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [AnatomyBuilding](records/AnatomyBuilding.json) | 628 → 316 | 632 | 22.26 → 22.26 | 3.98 → 3.96 | [远景](views/AnatomyBuilding-distant.webp) |
| [BelfieldHall](records/BelfieldHall.json) | 914 → 320 | 914 | 0.89 → 0.89 | 3.84 → 3.80 | [远景](views/BelfieldHall-distant.webp) |
| [BillingsHospital](records/BillingsHospital.json) | 5438 → 253 | 5439 | 11.51 → 11.51 | 10.65 → 10.40 | [远景](views/BillingsHospital-distant.webp) |
| [ChapinOldBuilding](records/ChapinOldBuilding.json) | 527 → 190 | 588 | 2.08 → 2.08 | 2.72 → 2.70 | [远景](views/ChapinOldBuilding-distant.webp) |
| [ChicagoLyingIn](records/ChicagoLyingIn.json) | 1382 → 500 | 1384 | 10.44 → 10.44 | 5.48 → 5.42 | [远景](views/ChicagoLyingIn-distant.webp) |
| [ClassicsBuilding](records/ClassicsBuilding.json) | 863 → 230 | 933 | 11.95 → 11.95 | 18.74 → 18.69 | [远景](views/ClassicsBuilding-distant.webp) |
| [CulverHall](records/CulverHall.json) | 580 → 308 | 588 | 20.7 → 20.7 | 4.61 → 4.59 | [远景](views/CulverHall-distant.webp) |
| [EckhartHall](records/EckhartHall.json) | 703 → 148 | 438 | 9.75 → 9.75 | 7.54 → 7.51 | [远景](views/EckhartHall-distant.webp) |
| [EdwardHLeviHall](records/EdwardHLeviHall.json) | 708 → 84 | 500 | 0.0 → 0.0 | 0.87 → 0.84 | [远景](views/EdwardHLeviHall-distant.webp) |
| [ErmanBiologyCenter](records/ErmanBiologyCenter.json) | 600 → 328 | 608 | 19.29 → 19.29 | 4.61 → 4.59 | [远景](views/ErmanBiologyCenter-distant.webp) |
| [GoodspeedHall](records/GoodspeedHall.json) | 746 → 428 | 656 | 2.08 → 2.08 | 12.65 → 12.62 | [远景](views/GoodspeedHall-distant.webp) |
| [HarperMemorialLibrary](records/HarperMemorialLibrary.json) | 1184 → 300 | 1184 | 87.97 → 87.97 | 23.76 → 23.71 | [远景](views/HarperMemorialLibrary-distant.webp) |
| [HaskellHall](records/HaskellHall.json) | 672 → 465 | 693 | 4.03 → 4.03 | 7.83 → 7.81 | [远景](views/HaskellHall-distant.webp) |
| [HenryCrownFieldHouse](records/HenryCrownFieldHouse.json) | 1158 → 118 | 2398 | 19.98 → 19.98 | 10.32 → 10.26 | [远景](views/HenryCrownFieldHouse-distant.webp) |
| [HenryHindsLaboratory](records/HenryHindsLaboratory.json) | 720 → 391 | 729 | 1.0 → 1.0 | 1.31 → 1.29 | [远景](views/HenryHindsLaboratory-distant.webp) |
| [HutchinsonCommons](records/HutchinsonCommons.json) | 522 → 232 | 522 | 10.28 → 10.28 | 5.75 → 5.73 | [远景](views/HutchinsonCommons-distant.webp) |
| [InternationalHouse](records/InternationalHouse.json) | 1914 → 440 | 1918 | 21.72 → 21.72 | 10.04 → 9.96 | [远景](views/InternationalHouse-distant.webp) |
| [JonesLaboratory](records/JonesLaboratory.json) | 789 → 401 | 933 | 2.57 → 2.57 | 3.53 → 3.50 | [远景](views/JonesLaboratory-distant.webp) |
| [JuddHall](records/JuddHall.json) | 949 → 472 | 958 | 10.72 → 10.72 | 4.11 → 4.07 | [远景](views/JuddHall-distant.webp) |
| [KellerCenter](records/KellerCenter.json) | 1340 → 356 | 1340 | 4.24 → 4.24 | 1.60 → 1.56 | [远景](views/KellerCenter-distant.webp) |
| [MaxPalevskyCentral](records/MaxPalevskyCentral.json) | 648 → 348 | 648 | 0.07 → 0.07 | 0.79 → 0.78 | [远景](views/MaxPalevskyCentral-distant.webp) |
| [MaxPalevskyEast](records/MaxPalevskyEast.json) | 898 → 466 | 898 | 0.09 → 0.09 | 1.22 → 1.20 | [远景](views/MaxPalevskyEast-distant.webp) |
| [MaxPalevskyWest](records/MaxPalevskyWest.json) | 644 → 344 | 650 | 0.1 → 0.1 | 1.03 → 1.00 | [远景](views/MaxPalevskyWest-distant.webp) |
| [RGGEast](records/RGGEast.json) | 2239 → 439 | 3791 | 6.15 → 6.15 | 2.95 → 2.85 | [远景](views/RGGEast-distant.webp) |
| [RGGWest](records/RGGWest.json) | 1234 → 302 | 1972 | 5.39 → 5.39 | 1.78 → 1.73 | [远景](views/RGGWest-distant.webp) |
| [RyersonLaboratory](records/RyersonLaboratory.json) | 790 → 252 | 562 | 16.89 → 16.89 | 8.59 → 8.56 | [远景](views/RyersonLaboratory-distant.webp) |
| [SaiehNorthPavilion](records/SaiehNorthPavilion.json) | 617 → 388 | 1194 | 4.29 → 4.29 | 1.07 → 1.05 | [远景](views/SaiehNorthPavilion-distant.webp) |
| [SearleChemistry](records/SearleChemistry.json) | 814 → 226 | 814 | 5.15 → 5.15 | 1.78 → 1.75 | [远景](views/SearleChemistry-distant.webp) |
| [SunnyGymnasium](records/SunnyGymnasium.json) | 967 → 424 | 981 | 9.86 → 9.86 | 4.55 → 4.51 | [远景](views/SunnyGymnasium-distant.webp) |
| [UniversityHighSchoolModern](records/UniversityHighSchoolModern.json) | 3552 → 351 | 3867 | 2.21 → 2.21 | 0.88 → 0.68 | [远景](views/UniversityHighSchoolModern-distant.webp) |
| [WoodlawnDining](records/WoodlawnDining.json) | 901 → 498 | 1170 | 0.0 → 0.0 | 0.90 → 0.87 | [远景](views/WoodlawnDining-distant.webp) |
| [WoodlawnResidential](records/WoodlawnResidential.json) | 2810 → 494 | 3827 | 0.71 → 0.71 | 2.20 → 2.10 | [远景](views/WoodlawnResidential-distant.webp) |
| [YoungMemorial](records/YoungMemorial.json) | 664 → 480 | 684 | 0.04 → 0.04 | 2.35 → 2.34 | [远景](views/YoungMemorial-distant.webp) |
| [ZoologyBuilding](records/ZoologyBuilding.json) | 626 → 306 | 626 | 22.4 → 22.4 | 4.07 → 4.05 | [远景](views/ZoologyBuilding-distant.webp) |

## 按哈希重放

本次增量的直接输入提交为 `00c3be15eae5e10e60482df0331709b0b2c6ffcc`。从[屋面参考版](../20261226-roof-reference)先还原到独立的 `work/ref`。在本目录运行以下命令。[重建程序](replay.py)会按[层次](layers.json)自动应用[上一批](../20261227-entrance-roof-glass)与本批增量，不需手动叠包。保留所有原目录。输出路径必须为空缺。仅对独立资产重建，芝大组合场景另行管理。

```sh
python replay.py work/ref work/final
python pack.py work/final index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- work/final work/cache index.json '.'
python check_delivery.py work/final work/cache
python replay.py work/ref work/previous --previous
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python proof.py -- work/previous work/final index.json cameras.json work/proof
```

最后两行仅供重画。[文件总表](full.json)及[独立包摘要](packages.json)覆盖完整学校目录。只重建变更单元的压缩包时使用 `index.json`。重建全部压缩包时改用 `full.json`。重建环境为 CPython 3.12、NumPy、Pillow、zstandard 和 zlib 1.3.2。差量重建会拒绝占位指针、哈希不符或未锁定的输入。

[建模与测点程序](tools)用于追溯。专项射线检查另用 embreex、SciPy、Shapely 等。可在脚本副本中用 `g++ -O3 -std=c++17 -fPIC -shared tools/raster.cpp -o tools/raster.so` 构建正交投影工具。将 `index.json` 放到 `work` 目录后，`python tools/replay_probes.py work work/probes` 复查涉及的专项断面。校验程序按重建后的 FBX、Blender 网格和摘要判定，不依赖原始创作过程的非确定性重烘焙。

## 仍需实机的项目

依据 [CS2 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入说明](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)核对文件层级、窗 UV、比例、相对 PNG、法线及远档开销。500 三角用于远档主体优化，另核算特殊层。标准精度的零面与极小 UV 已查，半精度往返为附加模拟，保留原文件中仍有的敏感区。未经核实的绝对地面、门槛或贴图显示不能按通过处理。

在独立、获准的 CS2 环境逐项导入。记录游戏版本、文件 SHA、导入警告、昼夜窗面和反射，分别检查平地、斜坡、接地、碰撞、近中远切换、保存重载。问题关闭前保持草稿，不上传创意工坊。
