# 芝加哥大学 · 穹顶、墙脚和远档轮廓

本批覆盖 16 个导入单元。差量重建后，Blender 4.3.2 回读 98 份 FBX，使用 17 组同镜图复核。远档主体合计 15,988 → 7,962 三角，独立 ZIP 合计 118.59 → 121.26 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

### 椭圆穹顶和外圈落地

- Mansueto 远档主体从 1,330 三角降至 500。用中档外围护在原墙脚位置收边，补齐零高程的底面。保留原来 30 个桥面三角、法线和 UV。远档穹顶沿用原平面 UV，把中档 3,547 个不透明网格面的 553,832 个实际命中投到原颜色、遮罩和发光图。玻璃层未重绘。详见[烘焙记录](details/MansuetoLibrary-atlas.json)。
- [专项测点](details/MansuetoLibrary-probes.json)中，内圈地面覆盖从 418 / 145,353 升至 145,353 / 145,353，穹顶与中档的绝对高差第 90 百分位从 0.25345 降至 0.07718 米。靠墙脚的 1,440 条水平射线最大偏移 0.06169 米。这些是三档相对位置。
- Gordon Parks、Logan、Social Sciences Research 和 Rosenwald Walker 沿用保留面原来的 UV 与贴图。Social Sciences Research 高差面积增加 0.77 平方米，Ratner 与 Rockefeller 的侧向轮廓差别仍需实机判断。Baker 庭院和采光窗保持待核，独立食堂与住宅组合的接触记录仍按前置批次分别保存。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [ISAC](records/ISAC.json) · [地面](details/ISAC-grade.json) | 1563 → 500 | 1334 | 12.16 → 12.16 | 3.22 → 3.69 | [远景](views/ISAC-distant.webp) |
| [MansuetoLibrary](records/MansuetoLibrary.json) · [地面](details/MansuetoLibrary-grade.json) | 1330 → 500 | 500 | 0.0 → 0.0 | 4.23 → 4.23 | [远景](views/MansuetoLibrary-distant.webp) · [穹顶](views/MansuetoLibrary-dome.webp) |
| [QuadrangleClub](records/QuadrangleClub.json) · [地面](details/QuadrangleClub-grade.json) | 889 → 498 | 637 | 6.04 → 6.09 | 1.90 → 2.66 | [远景](views/QuadrangleClub-distant.webp) |
| [RobieHouse](records/RobieHouse.json) · [地面](details/RobieHouse-grade.json) | 763 → 500 | 759 | 2.26 → 2.26 | 8.43 → 9.03 | [远景](views/RobieHouse-distant.webp) |
| [RockefellerChapel](records/RockefellerChapel.json) · [地面](details/RockefellerChapel-grade.json) | 856 → 500 | 500 | 34.62 → 34.62 | 24.96 → 24.79 | [远景](views/RockefellerChapel-distant.webp) |
| [TaftHouse](records/TaftHouse.json) · [地面](details/TaftHouse-grade.json) | 540 → 481 | 761 | 1.64 → 1.64 | 0.90 → 1.30 | [远景](views/TaftHouse-distant.webp) |
| [WieboldtHall](records/WieboldtHall.json) · [地面](details/WieboldtHall-grade.json) | 988 → 500 | 828 | 15.45 → 15.45 | 16.77 → 16.74 | [远景](views/WieboldtHall-distant.webp) |
| [GatesBlakeHall](records/GatesBlakeHall.json) · [地面](details/GatesBlakeHall-grade.json) | 2091 → 500 | 1066 | 6.48 → 6.44 | 15.16 → 15.40 | [远景](views/GatesBlakeHall-distant.webp) |
| [LawClassroomAdministration](records/LawClassroomAdministration.json) · [地面](details/LawClassroomAdministration-grade.json) | 1959 → 500 | 1972 | 0.0 → 0.0 | 0.69 → 0.71 | [远景](views/LawClassroomAdministration-distant.webp) |
| [ReynoldsClubhouse](records/ReynoldsClubhouse.json) · [地面](details/ReynoldsClubhouse-grade.json) | 629 → 492 | 530 | 4.04 → 4.06 | 4.35 → 4.30 | [远景](views/ReynoldsClubhouse-distant.webp) |
| [GordonParksArtsHall](records/GordonParksArtsHall.json) · [地面](details/GordonParksArtsHall-grade.json) | 669 → 496 | 687 | 1.79 → 1.79 | 0.69 → 0.69 | [远景](views/GordonParksArtsHall-distant.webp) |
| [LoganArts](records/LoganArts.json) · [地面](details/LoganArts-grade.json) | 716 → 500 | 574 | 23.09 → 23.09 | 7.96 → 7.96 | [远景](views/LoganArts-distant.webp) |
| [SocialSciencesResearch](records/SocialSciencesResearch.json) · [地面](details/SocialSciencesResearch-grade.json) | 983 → 497 | 955 | 15.95 → 16.72 | 7.70 → 7.67 | [远景](views/SocialSciencesResearch-distant.webp) |
| [RosenwaldWalker](records/RosenwaldWalker.json) · [地面](details/RosenwaldWalker-grade.json) | 582 → 498 | 1412 | 13.12 → 13.11 | 11.34 → 11.35 | [远景](views/RosenwaldWalker-distant.webp) |
| [RatnerAthletics](records/RatnerAthletics.json) · [地面](details/RatnerAthletics-grade.json) | 592 → 500 | 1079 | 102.57 → 102.57 | 2.47 → 2.64 | [远景](views/RatnerAthletics-distant.webp) |
| [SnellHitchcock](records/SnellHitchcock.json) · [地面](details/SnellHitchcock-grade.json) | 838 → 500 | 2451 | 25.96 → 25.96 | 7.81 → 8.10 | [远景](views/SnellHitchcock-distant.webp) |

## 重建和回读

本次增量基于提交 `6bfcac2501df03c09d0d8b886da8750bf2186670`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

```sh
python replay.py work/ref work/staged
python pack.py work/staged index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- work/staged work/cache index.json '.'
python check_delivery.py work/staged work/cache
python replay.py work/ref work/previous --previous
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python proof.py -- work/previous work/staged index.json cameras.json work/proof
```

[完整目录](full.json)与[单包摘要](packages.json)覆盖全校。上述打包与回读仅处理 [本批单元](index.json)。若要打包全部单元，给 `pack.py` 传入 `full.json`。两个图像输入目录分别是本次修改前后的同一批资产。重建用 CPython 3.12、NumPy、zstandard、zlib 1.3.2 和 Pillow，按最终字节摘要校验。重新烘焙可能因浮点库和分图方式产生不同字节，交付复验以本次锁定的差量重建为准。

[建模和测量代码](tools)供追溯。附加剖面测量使用 embreex、SciPy、Shapely 等依赖。可在工作副本内用 `g++ -O3 -std=c++17 -fPIC -shared tools/raster.cpp -o tools/raster.so` 构建正交投影工具。执行下列追加命令可复测地面及专项测点。

```sh
cp index.json work/index.json
python tools/grade_sections.py work work/sections
mkdir -p work/prior
cp previous.json work/prior/index.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- work/previous work/prior/cache previous.json '.'
python tools/distance_probes.py work/prior work work/probes
```



## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
