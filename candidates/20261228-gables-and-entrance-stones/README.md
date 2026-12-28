# Alumni House、Culver Hall 与 Erman Biology Center

这批独立试件固定在芝大草稿 `4e1f756330b89af04d51025f178dc0dbf846c2c7`。保留完整技术树和旧证据。Culver 与 Erman 采用原组合坐标，不能逐件重新居中。两栋外侧的入口塔可在组合视图中对照。仍有窗面遮挡、门前装饰、实地高程和实机验证事项。

| 单件记录 | 原近 / 中 / 远最高点 m | 新近 / 中 / 远最高点 m | 顶部复测点 | 远档主体面数改动和附层 | 中远主体平均交并比 % | ZIP 字节 |
|---|---:|---:|---:|---:|---:|---:|
| [AlumniHouse](evidence/AlumniHouse.json) | 14.78 / 14.78 / 14.7 | 14.78 / 14.78 / 14.78 | 420 | 301 → 271 + 200 | 98.393 → 99.07 | 1912735 → 1335952 |
| [CulverHall](evidence/CulverHall.json) | 27.4 / 27.4 / 27.3 | 27.4 / 27.4 / 27.4 | 420 | 308 → 500 + 280 | 98.089 → 99.274 | 4594077 → 3453911 |
| [ErmanBiologyCenter](evidence/ErmanBiologyCenter.json) | 24.6 / 24.6 / 24.55 | 24.6 / 24.6 / 24.6 | 840 | 328 → 492 + 280 | 98.241 → 99.119 | 4594903 → 3452606 |

独立 ZIP 合计 11,101,715 → 8,242,469 字节，减少 25.75%。解包后 12,209,048 → 9,203,451 字节。[逐成员表](members.csv)包括 18 个 FBX、30 张 PNG 和 3 份 settings。替换 15 个 FBX 和 8 张 PNG，其余逐项沿用。27 个图片引用均可按相对路径及共享映射解析。

## 三档比对

高度取换算到米后的主体局部 Z。1,680 个朝上的近档屋顶测点用相同平面坐标复查，中、远档的垂直偏差均小于 0.1 mm。只使用近档或中档已有构件作为比对依据，不能据此确认实地绝对标高。48 个正投影视角覆盖 16 个方位和 3 个俯角。表中远档主体与附层分计。逐件的 [分区对照表](grades.csv) 列出四种错位网格的结果。地面接触带按 5 cm 计算，屋面差异统计双方顶部都高于 2 m 且高差大于 1 m 的区域。

- **Alumni House**　近档窗棂的背缘收至窗面，凸窗转角收齐。中档两道拱线由近档的十八段轮廓替换，修复拱腹重复面和内侧衬面。窗面几何和 UV 不变，近档 64 条、中档 92 条交线归零。每档 26,680 个拱窗测点没有穿空，12,288 个侧窗测点的背面超前从近档 108 个、中档 72 个降到 0。远档将 77 组离墙衬面与后方实墙逐角核对，检查 6,765 个不透明样点后去除。恢复屋脊、烟道收口和四级入口踏面。
- **Culver Hall**　按近档补齐屋脊、成对烟道及顶部尖杆。入口塔补上门槛石，近中档沿墙脚补底 2.05 m²，远档收窄埋入主楼的底边，塔身沿墙脚扩宽 10 cm。按既有屋面结构恢复 13 组出檐，入口石板原来近档 193、中档 560、远档 1,920 个落空测点归零。中远档屋面差异由 20.32–20.96 m² 降至 6.42–6.74 m²。
- **Erman Biology Center**　修复对侧门廊、石板、入口塔底、13 组出檐和屋顶尖杆。恢复两个高 3 cm 的烟道压顶。中远档屋面差异由 18.39–19.05 m² 降至 8.63–9.18 m²。
- **两栋入口**　门顶、花饰和附柱逐项检查。每栋塔面与主体脱离的多面装饰组由近档 38、中档 7 组降为 0。远档正面附着层有 15 mm 间隔，将四边接回原墙。原远档木门被绘成蓝灰玻璃。用近档射线取样 14,157 和 14,399 个远档图集像素，对应区域没有其他 UV 共用。保留原贴图尺寸、门区法线和原有相对命名。
- **两栋窗面与出檐**　入口塔后的低窗各一扇。近、中档各取 253 个方向，每个方向 150 条视线。两栋合计 151,800 条均被挡住，去掉内部窗面。各自 13 扇老虎窗沿坡屋面交线收起。近中档每栋每档 18,720 个裁掉区域的测点有前方遮挡，远档另核实窗台和不超过 21 mm 的实面支撑。Culver 的交线 30 / 30 / 30 和 Erman 的 30 / 30 / 8 均归零，三档窗面各 280 面。每处出檐取中档的前缘和峰顶位置。逐组用 180 条上下射线证实底面在主屋顶内部，省下的两面用于向前延伸 26 cm 的檐下封板。
- **接地和预算**　各栋每档 6,144 个踏面点命中，四次错位采样的中远档地面接触损失和新增均为 0。远档主体未检出悬浮组或新增的贴图区重叠。三栋各自的窗面 UV 按三角逐角比对，同楼三档哈希一致。改动的 FBX 未见单精度或模拟半精度 UV 塌缩或翻转。

## 仍需确认的部分

侧视时，近中档的窗棂、回廊、内衬和远档烘焙墙面之间仍有遮挡差。中远档可见窗面投影平均交并比为 Alumni 69.46%、Culver 62.30%、Erman 63.53%。窗台、屋檐和地脚的最低非接地面并不处处一致。上述指标必须与实机切档和夜间发光情况一起判断。保留旧网格内相接的反向面、独立窗衬和局部装饰分组，未据离线投影认定整件封闭。近中档的装饰件与玻璃分开统计，窗面遮挡和接触带指标各有采样误差。

## 同镜复核

共 198 幅离线图，三列对应图头标注的版本和档位。每一行固定相机和光照。蓝色用于识别窗面，实际材质、夜景和自动切档由编辑器及游戏验证。

### AlumniHouse

[Four treads and the front porch](views/AlumniEntry.svg) · [Ridges and chimney caps](views/AlumniRidges.svg) · [Silhouette and setback](views/AlumniOverall.svg) · [Window line and backing sheets](views/AlumniWindows.svg) · [Two arched openings / reveal](views/AlumniArch.svg) · [Jambs and side seats](views/AlumniBay.svg)

### CulverHall

[Entry threshold near / surface contact](views/CulverHallThresholdN.svg) · [Stone landing and salvaged tread](views/CulverHallThresholdM.svg) · [Entrance tracery and gable](views/CulverHallPortal.svg) · [Steps and tower outline](views/CulverHallApproach.svg) · [Ridge, cap and finial heights](views/CulverHallRoof.svg) · [Dormer sills and pitch](views/CulverHallWindows.svg) · [All proposed levels](views/CulverHallRange.svg) · [Tower footprint and underside](views/CulverHallApron.svg)

### ErmanBiologyCenter

[Entry threshold near / surface contact](views/ErmanBiologyCenterThresholdN.svg) · [Stone landing and salvaged tread](views/ErmanBiologyCenterThresholdM.svg) · [Entrance tracery and gable](views/ErmanBiologyCenterPortal.svg) · [Steps and tower outline](views/ErmanBiologyCenterApproach.svg) · [Ridge, cap and finial heights](views/ErmanBiologyCenterRoof.svg) · [Dormer sills and pitch](views/ErmanBiologyCenterWindows.svg) · [All proposed levels](views/ErmanBiologyCenterRange.svg) · [Tower footprint and underside](views/ErmanBiologyCenterApron.svg)

## 独立重放

输入以 [完整技术树](../20261227-chicago-windows-and-vertex-frames) 为准。先在新位置重建完整候选，保留原导出。将包含 `Chicago` 子目录的根设为环境变量 `FULL`。每份试件都对照 [逐成员 SHA-256](patches/manifest.json) 的 `original`。同一栋只选一个独立试件。按 [来源记录](source.json) 追溯归档来源，按 [索引](index.json) 核对最终成员。此目录中的 Zstandard 替换帧含实际 FBX 或 PNG 字节，原 settings 和其余成员从锁定输入读取。

在本目录执行以下命令。输出使用全新工作目录。复验工具为 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。打包压缩器版本可能影响 ZIP 哈希，实际成员必须逐一匹配。 

```sh
set -eu
P=../20261226-roof-reference
mkdir work
mkdir -p work/current/Chicago
NAMES='AlumniHouse CulverHall ErmanBiologyCenter'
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
