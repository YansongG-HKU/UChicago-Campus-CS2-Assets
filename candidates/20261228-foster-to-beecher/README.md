# Foster、Kelly、Green 和 Beecher 的屋面与连排接缝

按组合坐标从南到北复核四栋。保留旧件和同名资产的单独目录。固定在芝大草稿 `80b6f0bdefb3b69da16e6b39d9f291e92065942a`。所有高度用导出物的局部米制，轮廓和接口取自同一组模型已有的近、中档边界。离线结果不能确定现场绝对高程、实际历史构造或游戏中的切换距离。

| 单件记录 | 原近 / 中 / 远最高点 m | 新近 / 中 / 远最高点 m | 顶部复测点 | 远档主体面数改动和附层 | 中远主体平均交并比 % | ZIP 字节 |
|---|---:|---:|---:|---:|---:|---:|
| [FosterHall](evidence/FosterHall.json) | 30.85002 / 30.85002 / 30.85 | 30.85002 / 30.85002 / 30.85002 | 420 | 497 → 500 + 2007 | 99.485 → 99.511 | 6659126 → 6675295 |
| [KellyHall](evidence/KellyHall.json) | 25.23001 / 24.84002 / 24.84002 | 25.23001 / 25.23001 / 25.23001 | 1680 | 500 → 500 + 200 | 99.452 → 99.453 | 3923000 → 3870173 |
| [GreenHall](evidence/GreenHall.json) | 29.23 / 28.84 / 28.84 | 29.23 / 29.23 / 29.23 | 1680 | 499 → 499 + 334 | 99.269 → 99.259 | 5629566 → 5592879 |
| [BeecherHall](evidence/BeecherHall.json) | 25.22999 / 24.83999 / 24.83998 | 25.22999 / 25.22999 / 25.22999 | 1680 | 464 → 480 + 1723 | 98.939 → 98.94 | 3938321 → 3887822 |


独立 ZIP 合计 20,150,013 → 20,026,169 字节，减少 0.61%。解包后 21,151,810 → 21,038,098 字节。[逐成员表](members.csv)包括 24 个 FBX、40 张 PNG 和 4 份 settings。替换 21 个 FBX 和 12 张 PNG，其余逐项沿用。36 个图片引用均可按相对路径及共享映射解析。

上表的原件、替换计数和同镜图按上一轮实际入选版本比较。Foster 用[上轮双拱和尖饰试件](../20261228-foster-arches-and-spires)，其余三栋用完整技术树。为了让导入和以后选件只需一个输入，本批的 `patches` 直接从四栋完整技术树生成结果。Foster 继承的窗层和贴图也按完整技术树记录在补丁内。本批从技术树直接替换 24 个 FBX 和 14 张 PNG。完整技术树四件合计 19,885,535 字节。请勿把本批补丁叠在旧试件上。

## 接地、切档和组合

- 按原坐标在 Y = −32.9、−7.3、32.9 m 的三个交界面双侧检查。每侧从 0.12 mm 到 24 cm 取七个距离，每排 244 个测点，三档共 30,744 组，每组沿上、下和左右四个方向投射。共享宽度内底面高度均小于 5 cm，屋面均高于 15.9 m，横向双侧皆有命中。复查点覆盖连续主体，石饰、空廊与窗外挑另计。逐排数据见各栋记录中的 `joint0 / joint1 / joint2`。
- [四组错位投影](grades.csv)逐栋比较近中和中远。5 cm 地面阈值两边的接触增减均为 0。仍有凸窗、檐线和附属件的局部高差。屋顶高差大于 1 m 的中远档重合区以 Green 最大，首组约 9.31 平方米。顶部复测 5,460 点仅覆盖所选尖饰和烟囱。四栋均已找回这些测点的对应高度。
- [组合记录](evidence/FosterHall.json)的 `assembly` 包括窗层。48 个方向的远档投影中，先看到背面的点由 2,139 降至 0，其中沿同一视线找不到正面的点由 47 降至 0。新结果共 2,395,394 个有效采样。另测三对相邻楼的各 24 个局部投影，未见上述两类问题。三处接口的跨楼同向共面相交均为 0，反向装配接触另列。各栋单独测试的远档也没有检测到上述两类漏面。结果为离散投影检查。
- 三档窗面与实体的交线计数共 751 → 0。逐栋导出复读得到相同的三档窗 UV 数组摘要，单精度和模拟半精度没有零面积或翻向。主体使用旧有的可重复贴图区域，新增远档色块单独检查。原生窗附层按 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)单列，含窗总面数高于 500。每三角面以 5 行布点检查每片窗的背面，0.9 mm 至 202 mm 范围内均有支承。门窗构件前方仍有遮挡。相机移动、视差、透明和窗光须用实际着色验证。

## 四栋的改动与边界

**Foster Hall**　入口塔下原有五条边围成约 0.9483 平方米空底。近、中档各用三面封底，保留相同地基材质区。每档 1,488 个填充区样点从下向上可找到原有的 0.4 m 层。中远接触差首组由约 0.93 平方米归零。西门盒体原有十片反向面，按体心检查后转正，删除被构件遮住的内侧片。斜窗凹槽在原有交线上对接。用原墙脚和坡屋顶收住四处小山墙、两处檐底，只在翼楼斜面未覆盖处补面。按原塔轴接实三个塔顶，最高一座按中档六边截面恢复，原先有 56 个尖顶测点偏差超过 1 cm。其余两座仍用简化截面。远档离地组 9 → 0。同镜复查另含西门局部以及更密的全楼投影。远档 90,315 个窗后采样均有支承，15,740 个超过 50 mm。部分背向遮挡探针落在旧几何边线上，保留原始命中数。游戏内还需看深窗和门框斜角。

**Kelly Hall**　直窗、斜窗和窗后座原本在转角穿插。沿斜面法向同步调整背板和窗面，位移 0.192 m，保留正面和原立面外轮廓。裁齐侧窗与上层窗边，交线 311 / 137 / 154 → 0 / 0 / 0。端墙下缘接至原底板，上部保留内退。修整与檐线相交的墙顶。简化老虎窗内折面，保留原来分开的窗位。远档补齐四根烟囱口。

**Green Hall**　两个凸窗的近中档分别按现有斜边向内补约 1.5093 平方米底板。两档合计 14,640 个补底区原位射线证实原先没有 5 cm 内的底面。近档门框两侧各收拢 48 mm 至中档肩线，消除门边空缝，去掉门板内部贴合面。沿梁下和转角裁齐 22 组窗面，交线 71 / 71 / 7 → 0 / 0 / 0。近中档裁下区域各有 17,959 个样点，正向均被实体遮挡。远档有 17,680 个位置背后约 18 mm 处为实体，进入简化窗台区域。远档十字饰用三角截面，烟囱口保持近档外接尺寸。屋顶和端墙下缘接实。斜角可见窗面积的中远平均交并比约 51.38% → 49.42%，原因包括窗后退距和远档简化。门框、梁下留白与斜窗为切换检查重点。

**Beecher Hall**　凸窗同样只调整斜面和对应支承，复核时发现一片仅 0.0000575 平方米的窗角因法向偏差未随背板移动，已补齐。每档 25,845 个窗后测点均在 50 mm 内。南端封板按底板与屋面端点归位，老虎窗简化内侧，恢复四根烟囱口。远档可见同向共面重叠由三对降到零。

## 同镜复核

共 216 幅离线图，三列对应图头标注的版本和档位。每一行固定相机和光照。蓝色用于识别窗面，实际材质、夜景和自动切档由编辑器及游戏验证。

### FosterHall

[Overall elevation](views/FosterOverview.svg) · [West door and return](views/FosterDoors.svg) · [Tower and finial](views/FosterSpire.svg) · [Four small gables](views/FosterGables.svg) · [Octagonal tower footing](views/FosterFoot.svg) · [Return walls under the eaves](views/FosterHips.svg)

### KellyHall

[Overall elevation](views/KellyOverview.svg) · [Pots and chimney caps](views/KellyPots.svg) · [Upper roof of LOD1](views/KellyMiddle.svg) · [Bay, reveals and jambs](views/KellyReveal.svg) · [Long range recesses](views/KellyRecess.svg) · [End wall and eaves](views/KellyJoin.svg)

### GreenHall

[Overall elevation](views/GreenOverview.svg) · [Pots and chimney caps](views/GreenPots.svg) · [Upper roof of LOD1](views/GreenMiddle.svg) · [Bay, reveals and jambs](views/GreenReveal.svg) · [Long range recesses](views/GreenRecess.svg) · [West arch and steps](views/GreenEntry.svg)

### BeecherHall

[Overall elevation](views/BeecherOverview.svg) · [Pots and chimney caps](views/BeecherPots.svg) · [Upper roof of LOD1](views/BeecherMiddle.svg) · [Bay, reveals and jambs](views/BeecherReveal.svg) · [Long range recesses](views/BeecherRecess.svg) · [End wall and eaves](views/BeecherJoin.svg)


## 独立重放

输入以 [完整技术树](../20261227-chicago-windows-and-vertex-frames) 为准。先在新位置重建完整候选，保留原导出。将包含 `Chicago` 子目录的根设为环境变量 `FULL`。每份试件都对照 [逐成员 SHA-256](patches/manifest.json) 的 `original`。用上次 Foster 的单独试件为测量对照，导入只使用本批的最终版本。按 [来源记录](source.json) 追溯归档来源，按 [索引](index.json) 核对最终成员。此目录中的 Zstandard 替换帧含实际 FBX 或 PNG 字节，原 settings 和其余成员从锁定输入读取。

在本目录执行以下命令。输出使用全新工作目录。复验工具为 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。打包压缩器版本可能影响 ZIP 哈希，实际成员必须逐一匹配。 

```sh
set -eu
P=../20261226-roof-reference
mkdir work
mkdir -p work/current/Chicago
NAMES='FosterHall KellyHall GreenHall BeecherHall'
for a in $NAMES
do
  cp -R "${FULL:?}/Chicago/$a" work/current/Chicago/
done
python "$P/delta.py" apply work/current work/trial patches
mkdir -p work/technical/Chicago
cp -R work/current/Chicago/FosterHall work/technical/Chicago/
python "$P/delta.py" apply work/technical work/compare ../20261228-foster-arches-and-spires/patches
for a in KellyHall GreenHall BeecherHall
do
  cp -R "work/current/Chicago/$a" work/compare/Chicago/
done
for a in $NAMES
do
  node --max-old-space-size=4096 measure.mjs work/compare work/trial "$a"
done
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

本次使用云端 JavaScript 对真实二进制文件进行解码、改写、压缩、重读和同镜比较。完整技术树对照已保存的 Blender 回导摘要。Foster 的比较件来自上一版离线导出，其旧试件摘要与原技术树分列。新试件的原生 Node.js 命令、Python 重包和 Blender 回导留待独立复验。审查脚本、测量记录及对照图不进入导入包。

在获准的独立 CS2 环境中，每次只放入一套同名试件。保留 ProjectFiles 下各栋的相对 PNG 及 settings。记录编辑器和游戏版本、输入哈希、日志、测试地形、镜头和距离。日夜分别核对平地与坡地落地、入口碰撞、玻璃、窗光、遮挡、双向切档，保存测试存档并重载。三校编辑器和游戏实测仍为 0/153。未发布。
