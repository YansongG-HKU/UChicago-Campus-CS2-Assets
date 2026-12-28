# 芝大六栋的屋面、入口和共墙

从芝大草稿 `4792920ea2432b2de575f8c7db53122a4d00a0bc` 另建试件。Taft House 在本批包含三档窗面，选用此版时跳过之前的 window-transition-trials。Midway Studios 与 Taft House 须按原组合位置一起查看。其余四栋独立试验。完整树和旧试件保留。

| 单件记录 | 原近 / 中 / 远最高点 m | 新近 / 中 / 远最高点 m | 顶部复测点 | 远档主体面数改动和附层 | 中远主体平均交并比 % | ZIP 字节 |
|---|---:|---:|---:|---:|---:|---:|
| [MidwayStudios](evidence/MidwayStudios.json) | 13.06 / 13.06 / 12.9 | 13.06 / 13.06 / 13.06 | 420 | 318 → 422 + 54 | 97.147 → 97.355 | 642525 → 556039 |
| [WilderHouse](evidence/WilderHouse.json) | 13.135 / 13.135 / 13 | 13.135 / 13.135 / 13.135 | 210 | 449 → 484 + 254 | 97.769 → 99.74 | 1316563 → 1031983 |
| [JohnCrerarLibrary](evidence/JohnCrerarLibrary.json) | 18.95365 / 18.95365 / 18.9 | 18.95365 / 18.95365 / 18.95365 | 3624 | 282 → 452 + 0 | 99.43 → 99.578 | 699230 → 702262 |
| [SearleChemistry](evidence/SearleChemistry.json) | 26.82 / 26.8 / 26.8 | 26.82 / 26.82 / 26.82 | 4200 | 226 → 498 + 624 | 99.565 → 99.709 | 1472758 → 1414952 |
| [WilliamEckhardtResearchCenter](evidence/WilliamEckhardtResearchCenter.json) | 38.95 / 38.9 / 38.90001 | 38.95 / 38.95 / 38.95 | 6300 | 396 → 464 + 36 | 98.665 → 98.79 | 1387670 → 1319970 |
| [TaftHouse](evidence/TaftHouse.json) | 11.575 / 11.575 / 11.57499 | 11.575 / 11.575 / 11.57499 | 210 | 481 → 497 + 226 | 97.916 → 98.119 | 1298609 → 1089257 |

合计压缩 6,817,355 → 6,114,463 字节，减少 10.31%。解包 8,529,423 → 7,803,730 字节。[101 份成员表](members.csv)内有 35 份 FBX、60 张 PNG、6 份 settings。本次替换 20 份 FBX 和 17 张 PNG，分辨率和相对名称保留。54 个 FBX 图片引用均可解析，另核对中档共享映射。FBX 单位字段有 1 和 100 两种，结合对象缩放、轴向和既有回导范围换算到米。保持四栋窗层各自的三档 UV 逐角同哈希。改动的 FBX 在 FP32 及模拟 FP16 下未见 UV 塌缩或翻转。Taft 远窗原有 6 个半精度塌缩三角面已去除。

**复查范围**。表中高度来自各档主体坐标的局部 Z。以近档已存在的封顶、屋脊和骨架为依据，对最上部可见构件发射 14,964 条垂直射线，远档命中高差均小于 0.1 mm。这是模型间的定点一致性检查，无法据此证明实景绝对标高。主体交并比取 16 个方位、3 个俯角的 288 像素正投影均值。每栋的 [分区指标](grades.csv) 另给出四种采样起点，N、M、F 分别代表近、中、远档。投影统计按主体和必要的玻璃层计算，窗面分列。低于或等于 5 cm 的接触带、两侧共同覆盖和单侧覆盖分开计量。数值受网格与遮挡影响。

## 分项定位

- **Midway Studios**　按中档位置恢复两处天窗、屋脊和入口雨棚。把 27 组离墙衬面转到已有外墙，保留 7,235 个相应图集采样。门槛按近档两块实材重做，近中远各 3,000 个门槛和 3,000 个雨棚测点全部命中。横杆背缘回到窗面，近档交线 324 → 0。
- **Wilder House**　补两处烟道收口、坡檐与门廊的山墙和四级踏步，柱头原有 6 cm 断口闭合。三档各 3,120 个踏面及 800 个柱头测点均命中。九个中档拱洞沿近档弧线重建，41,499 个拱窗测点的穿空由 18 降至 0。近中档交线 252 / 306 → 0 / 0。远档移除 43 组离墙衬面。门廊后缘与简化窗之间保留 1.5 mm 余量，侧向效果仍须实机验证。
- **John Crerar Library**　恢复两座采光顶的交叉骨架及五块平天窗，替换 80 组离墙衬面并将颜色转移到现有图集。入口四级踏步和栏杆归位。中档有落点而远档缺面的面积在四个起点为 16.85–18.04 m²，修后均为 0。4,096 个踏面及 5,120 个平天窗测点均命中。近中档有独立玻璃，远档保留烘焙材质。
- **Searle Chemistry**　恢复四个十二边形顶盖、檐边、双雨棚与六根柱，西侧三根也纳入远档。中远档超过 1 m 的屋面损失由 4.73–5.82 m² 降至 0。近中远窗层与实体交线 4 / 4 / 21 → 0 / 0 / 0。远档裁掉的窗层中，11,784 个测点有前景遮挡，另 976 个落在贴合的窗台区。三档各 624 面，裁切沿用近档 UV。
- **William Eckhardt Research Center**　补六处收口、四根柱及北侧内楼板和墙后返边。2,304 个柱脚点和 25,690 条穿过北侧玻璃的无遮挡射线都命中。首组地面接触损失从 2.79 降至 0.80 m²。远档 464 面主体加 36 面玻璃，保留整体轮廓和顶缘优先级。
- **Taft House**　恢复七级台阶、凸窗檐边及门扇和窗框烘焙。逐档复测 5,824 个踏面点，另有末级底面 1,280 点及凸窗顶 3,360 点。中档十处拱线按近档 18 段轮廓重做，133,400 个测点中的穿空 50 → 0。近中档剔除重复拱面和相触内面，修正窗棂，封上 2 cm 的凸窗顶缝。三档窗面交线 176 / 342 / 8 → 0 / 0 / 0。远窗 280 → 226 面。老虎窗在屋面处裁齐，保留原有图集映射。
- **组合缝**　[组合记录](evidence/MidwayStudios.json) 中的 seams 包括原远档与试件九种档位搭配。每组 16,384 条竖向探针命中。加入窗层后，36 视角累计 5,397,848 个覆盖像素未见背面超前或单面穿空。原远档有 6 个背面超前像素，其中 5 个穿空。两个部件拆开或不加载窗层时可见室内背面，不能单独按封闭独栋核验。

## 仍需留意

远档主体的脱离组 153 → 0。对重叠区域中心进行多方位采样，可见同向重叠对 213 → 0。以上有采样边界，内部相触面、调色板 UV 复用及拓扑边界仍存在。远档主体均在 500 面内。含独立窗层时 Wilder、Searle 和 Taft 分别有 738、1,122、723 面。按 [建筑资产规范](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings) 将窗层单列，保留实际总数供预算复核。

Eckhardt 的西侧小挑边和十三根窄柱外突仍有简化。四种起点下接地差约 0.80–1.61 m²，屋面损失约 3.81–3.97 m²。Taft 部分转角及 Wilder 的细檐差异仍在记录中。两栋玻璃楼的框架穿过独立玻璃面，线段统计另存 model0 / model1，需在编辑器看深度和透明度。窗层交并比在主楼轮廓指标之外，整栋外形一致无法排除斜视下的亮窗跳变。

## 同镜图

333 幅图以实际读回网格和 BaseColor 离线投影，每行固定镜位，列标在图上。蓝色标示窗层或玻璃覆盖。部分对照单独显示底图。图集细节、投影像素和哈希可用 measure.mjs 复核。

- MidwayStudios　[MidwayFront](views/MidwayFront.svg) · [MidwayCrown](views/MidwayCrown.svg) · [MidwayPaint](views/MidwayPaint.svg) · [MidwayLights](views/MidwayLights.svg) · [MidwayPorch](views/MidwayPorch.svg) · [MidwayJamb](views/MidwayJamb.svg)
- WilderHouse　[WilderFront](views/WilderFront.svg) · [WilderStone](views/WilderStone.svg) · [WilderLiners](views/WilderLiners.svg) · [WilderGables](views/WilderGables.svg) · [WilderWest](views/WilderWest.svg) · [WilderPosts](views/WilderPosts.svg) · [WilderArch](views/WilderArch.svg)
- JohnCrerarLibrary　[CrerarFront](views/CrerarFront.svg) · [CrerarRoof](views/CrerarRoof.svg) · [CrerarAtlas](views/CrerarAtlas.svg) · [CrerarLanterns](views/CrerarLanterns.svg) · [CrerarEntry](views/CrerarEntry.svg)
- SearleChemistry　[SearleFront](views/SearleFront.svg) · [SearleMiddle](views/SearleMiddle.svg) · [SearleFar](views/SearleFar.svg) · [SearleDoor](views/SearleDoor.svg) · [SearleSills](views/SearleSills.svg) · [SearleRoof](views/SearleRoof.svg) · [SearleEast](views/SearleEast.svg)
- WilliamEckhardtResearchCenter　[EckhardtFront](views/EckhardtFront.svg) · [EckhardtMiddle](views/EckhardtMiddle.svg) · [EckhardtFar](views/EckhardtFar.svg) · [EckhardtPiers](views/EckhardtPiers.svg) · [EckhardtBalcony](views/EckhardtBalcony.svg)
- TaftHouse　[TaftFront](views/TaftFront.svg) · [TaftTrim](views/TaftTrim.svg) · [TaftEntrance](views/TaftEntrance.svg) · [TaftDormer](views/TaftDormer.svg) · [TaftDoor](views/TaftDoor.svg) · [TaftArch](views/TaftArch.svg) · [TaftCuts](views/TaftCuts.svg)

## 独立重放

输入以 [完整技术树](../20261227-chicago-windows-and-vertex-frames) 为准。先在新位置重建完整候选，保留原导出。将包含 `Chicago` 子目录的根设为环境变量 `FULL`。每份试件都对照 [逐成员 SHA-256](patches/manifest.json) 的 `original`。同一栋只选一个独立试件。按 [来源记录](source.json) 追溯归档来源，按 [索引](index.json) 核对最终成员。此目录中的 Zstandard 替换帧含实际 FBX 或 PNG 字节，原 settings 和其余成员从锁定输入读取。

在本目录执行以下命令。输出使用全新工作目录。复验工具为 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。打包压缩器版本可能影响 ZIP 哈希，实际成员必须逐一匹配。

```sh
set -eu
P=../20261226-roof-reference
mkdir work
mkdir -p work/current/Chicago
NAMES='MidwayStudios WilderHouse JohnCrerarLibrary SearleChemistry WilliamEckhardtResearchCenter TaftHouse'
for a in $NAMES
do
  cp -R "${FULL:?}/Chicago/$a" work/current/Chicago/
done
python "$P/delta.py" apply work/current work/trial patches
for a in $NAMES
do
  node --max-old-space-size=4096 measure.mjs work/current work/trial "$a"
done
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

本次使用云端 JavaScript 对真实二进制文件进行解码、改写、压缩、重读和同镜比较。输入对照已保存的 Blender 回导摘要。新试件的原生 Node.js 命令、Python 重包和 Blender 回导留待独立复验。审查脚本、测量记录及对照图不进入导入包。

在获准的独立 CS2 环境中，每次只放入一套同名试件。保留 ProjectFiles 下各栋的相对 PNG 及 settings。记录编辑器和游戏版本、输入哈希、日志、测试地形、镜头和距离。日夜分别核对平地与坡地落地、入口碰撞、玻璃、窗光、遮挡、双向切档，保存测试存档并重载。三校编辑器和游戏实测仍为 0/153。未发布。
