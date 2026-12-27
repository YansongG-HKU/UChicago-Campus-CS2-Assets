# 三校导入核对表 · 2026-12-27

**Editor 和游戏实测 0 / 153，保留草稿。** 本表锁定下方三份模型提交，供离线复核和独立试导入。只读汇总已有的 Blender 4.3.2 实物回读记录与差量清单。本目录不含模型，整目录均不装进游戏。

[试验登记](tests.csv) · [逐栋三档及包体](readback.csv) · [局部上下表面](probes.csv) · [单档边缘](edges.csv) · [六栋旧版对照](legacy/README.md)

| 模型基线与重建入口 | 单元 | FBX / PNG | ZIP 合计 MB | 最大单包 MB | 远档主体 > 500 | 含附层 > 500 |
|---|---:|---:|---:|---:|---:|---:|
| [芝大 dd886d1](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261227-chicago-windows-and-vertex-frames) | 88 | 551 / 880 | 472.23 | 24.79 | 2 | 69 |
| [哥大 b45012d](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/b45012d51d3135048dce76486c3cc9237d8d0c2c/candidates/20261227-morningside-apse-and-sills) | 19 | 152 / 191 | 196.30 | 23.67 | 0 | 17 |
| [宾大 eec1f04](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/eec1f04edfa2bd7dcc1bb4d3eb986203b9c69986/candidates/20261227-quad-corner-and-arcade) | 46 | 284 / 460 | 321.40 | 20.51 | 0 | 22 |

119 个独立资产加宾大 Quad 34 段。ZIP 按百万字节计，独立 ZIP 合计 989,927,908 字节。网格、贴图和每件一份 settings.json 共 2,671 个文件。包体不表示显存。本次核对了 36 层补丁涉及的 202 条资产版本衔接记录，并逐件匹配每个 FBX 的最终摘要、三角数和引用。复核清单不能替代在新目录解码和读回文件。

请从本目录的 tests.csv 开始新记录。[早期登记表](../editor.csv)的 153 个单包中，已有 142 个 ZIP 摘要发生变化。上级 pilot 目录中的 Baker 样包也属于旧版，不能用它验收本表的屋面或组合接缝。

## 先检查哪些导入单元

| 组 | 单元 | 重点 |
|---|---:|---|
| A | 9 | [Hill](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/eec1f04edfa2bd7dcc1bb4d3eb986203b9c69986/candidates/20261227-hill-court-and-north-edge)、[Baker](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261227-entrance-roof-glass) 与住宅，以及[六栋哥大玻璃](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/b45012d51d3135048dce76486c3cc9237d8d0c2c/candidates/20261227-entrance-roof-glass)。共 72 份 FBX，独立 ZIP 合计 62.87 MB。 |
| B | 6 | Saieh、Harper、Mitchell、Mandel、Hutchinson 和 Reynolds。塔楼四件先分别导入，再按对接关系测试。 |
| C | 13 | 两栋主体顶高偏差超过 1 米的资产、Booth、弧窗、挑边、体育场与连廊等。 |
| D | 125 | 其余逐件复核。Quad 各段也要与相邻段放在一起检查。 |

**A 组复验要点**

- Hill 三档主体顶点最高处为 23.95 米。桥面、沟底、院台、北侧绿带和屋面支点见[专项记录](https://github.com/YansongG-HKU/Penn-CS2-Assets/blob/eec1f04edfa2bd7dcc1bb4d3eb986203b9c69986/candidates/20261227-hill-court-and-north-edge/details/north.json)。游戏内复核桥下净空、南墙边缘剔背、近远档栏杆及地形影响。
- Baker 的[三个铺装点与一个坡面点](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261227-entrance-roof-glass/controls.json)相对观测残差为 +0.924、+1.132、+0.794 和 −0.064 米。历史 XY 配准 RMS 约 0.53 米。庭院高差和采光窗上下缘尚未定标。独栋必须保留外墙。[固定组合](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261227-entrance-roof-glass/paired)的住宅锁定清单与本快照的 20 个住宅文件相符。固定组合仅按其原矩阵与独立补丁复测，不能与独栋互换。
- Dodge、Hamilton、Kent、Mathematics、Philosophy、Pupin 的 12 个近中档玻璃对象在当前记录中均无普通图片引用。[Hamilton 西翼修订](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/b45012d51d3135048dce76486c3cc9237d8d0c2c/candidates/20261227-hamilton-terrace-and-west-wing)移动了两档灯罩。采用当前 SHA，检查支座、折射与透明顺序。

**合并前仍需处理**

- [建筑资产规范](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)的公开索引在 2026-12-27 给出建筑 LOD2 的 500 三角目标。Booth 主体 2,960、Saieh 主体 4,257，含附层分别为 8,397、7,197。108 件含附层大于 500，不据主体面数推定全包合规。Wistar 的中档合计 3,502，远档合计 4,131，需先处理远档窗片分割。
- 当前仓库读回中，没有测到两倍面积低于 1e−12 的浮点 UV 三角面，也没有测到几何面积不大于 1e−10 平方米的三角面。987 份 FBX 的对象各有一层 UV。将 UV 另行转为半精度后出现零面积的单元有芝大 15、宾大 5。这里只统计压缩后面积恰为零的面，方向翻转和其他小面积判据应另查。模拟不代表引擎实际格式。
- Judd 的三档主体顶高为 25.25、25.25、24.00 米，Kent Chemical 为 29.60、29.60、28.40 米。需定位顶端构件，避免整体拉伸。Ryerson 连廊与 Kent 北讲堂仍需实景依据。[McClelland 的现状改造](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/eec1f04edfa2bd7dcc1bb4d3eb986203b9c69986/candidates/20261227-quad-corner-and-arcade)与代理模型不符，不能用上下院高差推定天窗或露台高度。

## 从固定提交重建

每校从表中对应提交的仓库根目录执行。先按[三校底包说明](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/three-campus-portable/REPLAY.md)建立经校验的原始 folders。下面用芝大举例，替换 SCHOOL 和 REV 即可重放另外两校。QA 指向本核对表目录。FOLDERS 为含学校子目录的绝对路径。要求保留真实 LFS 对象，按[参考版环境](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261226-roof-reference)固定依赖，不能用空指针替代。输出路径每次新建。

```sh
set -eu
: "${QA:?set QA to the absolute directory containing tests.csv}"
: "${FOLDERS:?set FOLDERS to the absolute folders path}"
SCHOOL=Chicago
REV=20261227-chicago-windows-and-vertex-frames
# Columbia   20261227-morningside-apse-and-sills
# Penn       20261227-quad-corner-and-arcade
ROOT="$PWD/candidates/20261226-roof-reference"
C="$PWD/candidates/$REV"
W=$(mktemp -d "$PWD/asset-review.XXXXXXXX")
python "$ROOT/delta.py" apply "$FOLDERS" "$W/ref" "$ROOT/patches"
python "$C/replay.py" "$W/ref" "$W/staged"
(cd "$W/staged" && sha256sum --strict --check "$QA/$SCHOOL/import.sha256")
python "$C/pack.py" "$W/staged" "$C/full.json" "$W/zips" "$W/sizes.json"
python - "$W/sizes.json" "$C/packages.json" <<'PY'
import json, pathlib, sys
actual, expected = [json.loads(pathlib.Path(f).read_text(encoding="utf-8")) for f in sys.argv[1:]]
if actual != expected:
    raise SystemExit("Package mismatch")
PY
blender -b -t 1 --factory-startup --disable-autoexec --python-exit-code 1 --python "$C/scan_blender.py" -- "$W/staged" "$W/cache" "$C/full.json" '.'
```

使用完整的 `full.json` 重建与扫描。各轮根目录的 `index.json` 只覆盖该轮改动。不要顺次套用多份全量快照。每校的 [Chicago](Chicago/meshes.csv)、[Columbia](Columbia/meshes.csv)、[Penn](Penn/meshes.csv) 网格表保留实际文件名、FBX 版本、UnitScaleFactor、三角数及相对 PNG 名称。692 份单位值为 1，295 份为 100。导入后对象缩放均为 1，不要再统一乘以 100。图片栏空白表示该对象未直接引用普通图像，仍保留整包 PNG 和设置。

## 复测坐标与判读

[逐项结果](readback.csv)以 `model_commit` 和 `record_path` 指向各校的原始记录。主体边界与全层轮廓分列。所有主体三档的最低点最大差均小于 0.1 毫米。局部离地仍要逐处判断。模型 Z 为 Blender 局部米制高度，不是海拔。

- [1,610 个取样位置](probes.csv)源自中远档共同覆盖区。顶面均高于 2 米且高差超过 1 米，或底部投影相差超过 5 厘米。差值为远档减中档。底面包括门洞、架空板和檐底，不能把面积全部当作悬浮。
- [996 个边缘位置](edges.csv)只在一档测到超过 2 米的顶面。未命中的高度与差值留空。两表均列每个已记录区域的代表点及范围，并非全量栅格。共 137 个单元具备这套局部记录，其余 16 个单元只报已有测量。窗投影或局部记录缺失时保留空栏。
- 三档顶高相同仍可能发生切档跳变。先在 Blender 按 XY 复投，检查覆盖的实际构件及透明材质，再从对应方位在游戏内逐级拉远、拉近。几何投影没有扣除透明像素。窗层偏差列为从远档投向近档、每个三角取四点的面积估计，UV 阈值为 0.0001。

## 游戏验收

使用有授权、可运行 Cities: Skylines II 和内置 Editor 的独立测试机。按 [Paradox Asset Importer 说明](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)，对未压缩的重建目录设置 Project Root。Assets Folder 逐项选择 `staged/学校/单元`，或选独立解压后的 `ProjectFiles/单元`。选择匹配的建筑预设。保留全部三档、特殊层、相对图片与 settings.json，记录导入日志与尺寸。

1. 在空白地图的平地与斜坡分别放置，昼夜各复查入口、落地、玻璃、窗格、接缝和背面。固定机位保存截图。
2. 分别从近到远、从远到近经过全部切档。记录轮廓、窗口跳变、阴影、闪烁和透明排序。检查碰撞、通行和地形接合。
3. 保存本地测试存档，重载后复查同一机位。在 [tests.csv](tests.csv) 的副本中逐格记录 PASS、FAIL 或 BLOCKED，并填写游戏版本、存档、证据、复核者和时间。未执行项保留 NOT_RUN。文件或设置改变后必须按新的完整摘要重测。本轮不上传至模组平台，不发布。
