# 芝加哥大学 · 庭院、屋面与四栋接缝

本批覆盖 6 个导入单元。差量重建后，Blender 4.3.2 回读 36 份 FBX，使用 23 组同镜图复核。远档主体合计 14,964 → 2,955 三角，独立 ZIP 合计 36.15 → 39.05 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

### 两座庭院建筑

- **Burton Judson Courts** 对照近中档重建远档屋面、檐线和塔顶。24 道窄口的深色测点 0 → 624/624，间隔未误涂 520/520。塔顶平台 1,628 个测点的底色中位数从棕色回到中档的深灰色。重置独立窗片的局部支撑和 UV，远档到近档的 4,584 个窗面采样均取得对应。按地面记录，中档贴地而远档抬高逾两米的投影从 3,419.70 降到 0.10 平方米。[逐点记录](details/courts/BurtonJudsonCourts.json)
- **Ida Noyes Hall** 以中档断面重做远档 11 个拱口、9 段 1.14 米窗台与两处通路。保留四处烟道和七级台阶，远档踏面采样从 0 变为 1,365/1,365。近中档各去掉两条与墙面脱离的装饰条，保留贴墙的下层线脚。远档沿用 1,024 像素图集，在闲置区域处理开口，图片透明度按大于 0.5 预览。贴地投影损失从 2,579.85 降到 0.27 平方米。[拱廊、入口与烟道](details/courts/IdaNoyesHall.json)

### Foster、Kelly、Green、Beecher

四栋沿用同一局部坐标，不对独栋施加平移。保留合并前的独立外墙，把三个交界处缺失的封板向本栋内收 0.02 米，按原顶点补五处凸窗托座缺面。对于对应近中档的 162 处菱形线脚，只将内棱向墙内延伸 0.055 米。远档保留 25 处尖拱小窗的投影，1,275 个窗内测点与 850 个窗外测点均符合深浅分区。Foster 三座小塔尖顶在三档分别维持 30.85、28.05 和 27.05 米。

- [拼缝与窗层](details/quad.json)按三条接缝、九种两侧档位组合、每组 22,572 个测点复验。两侧均未命中外向表面的次数 407,088 → 0，合计 609,444 次配对。独立摆放仍需复核 Foster 装饰背后的局部朝向。四栋近远档对应测试覆盖 31,936 个远档窗面采样，未见缺失或 UV 超差。西向组合图按 Green 标注，Kelly 加一档、Foster 加两档、Beecher 同档，越过远档后从近档重新计。
- [Green 门洞与 Kelly 窗洞](details/green.json)中档共翻正 1,936 个三角面，保留顶点与 UV 对应。逐面与同位置近档核对后，方向相反的邻边对从 Green 1,184、Kelly 752 均降至 0。三档都把 Green 两侧灯具移回门框，恢复门板、拱头和二级台阶。原来横穿门板的窗框已避开门洞。每档灯具 1,190 个探针和门头 413 个探针均命中。近档门环等突出细节仍遮住部分门板。
- [九根烟囱](details/stack.json)按每根每档 83 × 83 个测点检查。八处旧底面与坡屋面间有空隙，最大 1.586 米。按原轴线延长到底面低于坡面最低接触处约 0.025 米，已有支撑的不抬高。远档统一用近中档共同顶盖的单截面，避免叠置烟囱。复验 186,003 点，未测到正间隙。近档烟囱顶小管约 0.01 米的分离另列，未将其计作烟囱底面。

本次调整依据已导出的同栋近中档、窗片和相邻边界。芝大摄影档案中的 [Green Hall](https://photoarchive.lib.uchicago.edu/db.xqy?one=apf2-03010.xml) 和[女宿舍群](https://photoarchive.lib.uchicago.edu/db.xqy?one=apf2-08446.xml)只作资料线索，未取得可量测原图。没有推断海拔、历史窗高或新增缺乏依据的构件。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BurtonJudsonCourts](records/BurtonJudsonCourts.json) · [地面](details/BurtonJudsonCourts-grade.json) | 3039 → 499 | 1645 | 32.72 → 29.91 | 11.74 → 11.63 | [远景](views/BurtonJudsonCourts-distant.webp) · [入口](views/BurtonJudsonCourts-entry.webp) · [西向](views/BurtonJudsonCourts-west.webp) · [塔楼](views/BurtonJudsonCourts-tower.webp) |
| [IdaNoyesHall](records/IdaNoyesHall.json) · [地面](details/IdaNoyesHall-grade.json) | 1044 → 499 | 719 | 23.52 → 8.54 | 6.21 → 7.53 | [远景](views/IdaNoyesHall-distant.webp) · [回廊](views/IdaNoyesHall-cloister.webp) · [端部](views/IdaNoyesHall-ends.webp) · [台阶](views/IdaNoyesHall-steps.webp) |
| [BeecherHall](records/BeecherHall.json) · [地面](details/BeecherHall-grade.json) | 1720 → 464 | 2187 | 3.8 → 2.61 | 3.68 → 3.95 | [远景](views/BeecherHall-distant.webp) · [屋面](views/BeecherHall-roof.webp) |
| [FosterHall](records/FosterHall.json) · [地面](details/FosterHall-grade.json) | 5933 → 494 | 6225 | 4.22 → 4.21 | 5.86 → 6.39 | [远景](views/FosterHall-distant.webp) · [屋面](views/FosterHall-roof.webp) · [剖面](views/FosterHall-section.webp) |
| [KellyHall](records/KellyHall.json) · [地面](details/KellyHall-grade.json) | 1236 → 500 | 700 | 4.09 → 2.78 | 3.67 → 3.92 | [远景](views/KellyHall-distant.webp) · [屋面](views/KellyHall-roof.webp) |
| [GreenHall](records/GreenHall.json) · [地面](details/GreenHall-grade.json) | 1992 → 499 | 829 | 9.44 → 9.09 | 5.00 → 5.63 | [远景](views/GreenHall-distant.webp) · [东向](views/GreenHall-east.webp) · [西向](views/GreenHall-west.webp) · [塔楼](views/GreenHall-tower.webp) · [托座](views/GreenHall-bracket.webp) · [山墙](views/GreenHall-gable.webp) · [门洞](views/GreenHall-door.webp) · [屋面](views/GreenHall-roof.webp) |

## 重建和回读

本次增量基于提交 `6660d5f763d1b4d3e3554b11f14318177b4cba84`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
mkdir -p prior
cp index.json prior/index.json
python replay.py work/ref prior/staged --previous
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- prior/staged prior/cache index.json '.'
python tools/quad_audit.py prior work work/quad.json
python tools/check_green.py prior work work/green.json
python tools/court_audit.py prior work details/config work/courts
python tools/chimney_seats.py verify prior work work/stack.json
cmp details/quad.json work/quad.json
cmp details/green.json work/green.json
cmp details/stack.json work/stack.json
diff -qr details/courts work/courts/Chicago
```

### 数据与限制

- [双庭院建模记录](details/operations)与[四栋调整过程](details/prior-operations)为工序记录，后者在调整烟囱之前生成。[烟囱定位](details/final-stack)记录最后一次顶点修改。正式候选逐文件摘要以 [index.json](index.json) 为准。图中未显示的质感变化、压缩过滤和远档透明窗仍需实机确认。
- [远档平面重叠](details/planes)仍含少量内侧窗台交叠，Kelly 约 0.198、Beecher 约 0.176、Foster 约 0.005 平方米。另列外露背面和对向接触用于实机排查，不按面积直接删面。Green 近中档各有 4/3,192 个上窗探针先被别的构件遮挡。Green 一处门洞附近约 3.24 平方米的最低表面差异和拱廊开口的地形碰撞仍需实测。
- 远档主体达标不代表独立层开销也低。Foster 包含独立窗面后仍有 6,225 个远档三角面。应复核更远距离下的玻璃、窗口与轮廓收益。浮点 UV 未见零面积，模拟半精度仍存在小岛风险。另有 11 栋芝大远档主体待处理。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
