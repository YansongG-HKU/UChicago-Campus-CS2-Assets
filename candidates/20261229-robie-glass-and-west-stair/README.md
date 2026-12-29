# Robie House 的西侧楼梯、烟道和窗框

[逐项记录](evidence/RobieHouse.json)覆盖 6 个 FBX 和 4 张远档贴图的差量。ZIP 从 9,023,995 降至 8,680,992 字节，减少 343,003 字节。导入目录 9,127,149 字节。原点和地面不变。以现存近中档可见构造为准，未核定当地绝对标高。

| 项目 | 近档 | 中档 | 远档 |
|---|---:|---:|---:|
| 主体三角面 | 15,972 → 17,742 | 4,188 → 4,285 | 500 → 500 |
| 独立窗层 | 192 → 266 | 192 → 266 | 259 → 266 |
| 主体穿窗线段 | 470 → 0 | 370 → 0 | 116 → 0 |
| 首个交点为背面 | 1,715 → 0 | 137 → 0 | 751 → 0 |
| 背后无正面 | 71 → 0 | 101 → 0 | 22 → 0 |
| 压顶 1,050 点对齐 | 1,050 → 1,050 | 0 → 1,050 | 0 → 1,050 |

背面计数按像素计。近中档各用 90 个方位和仰角组合，远档另见 `test.far.side`。所有尺寸均为模型坐标米。

## 处理依据

- 近档烟道压顶的五条盖板在端部相交。切齐短边，去掉接合端盖，压顶同向重叠由 44 对降为 0。中档保留同样的分隔和高度。远档原是封平的实心顶，现有两个凹槽、外挑和下沿。三档每档 4,118 个烟道底面测点都落在相同的原始高度。远档舍去近档下方的细腰线。
- 为留足面数，移除了三处斜屋面内部的 12 个三角面。每个屋面先核对边界顶点和 2,550 个向上采样，再确认墙顶完全在檐口内。东侧按现有玻璃位置保留四框八格。远档 13 片悬空饰面转到对应墙的既有纹理，复制 32,249 个像素位置，按切线方向转换法线。远档未接地连通组由 21 降至 0，同向和反向共面面积检测均为 0。
- 西楼梯按中档的踏步坐标保留 0.36、1.80、3.24 米三个水平面，用两段坡面代替其余细阶。每档的 1,287 个上向表面测点全中，中远档四组门槛错位平均 11.968 → 0 平方米，落地轮廓损失与新增分别从 4.805 和 0.229 平方米降至 0。
- 在近中档补全外露窗侧、局部门洞和收边。窗层按檐口、椽条及框后遮挡裁切，三档共用相同的窗 UV 数据。相对原近档参考面裁去 37.176 平方米，包含原来深埋的区域。近中档分别检查 52,992 个窗面位置，其中 5,889 和 5,877 个位置对应被裁部分，所测视线均未见原可见窗面丢失。远档窗层同向重叠从 9 对、1.487 平方米降至 0。六个网格均未检测到单精度或模拟半精度 UV 零面积、微小面积和翻转。

## 需要复查的差异

48 个相同视角下，中远档主体轮廓平均交并比 0.980428 → 0.988994，窗层 0.757560 → 0.788267。主体深度差超过 5 厘米的像素从 228,281 降到 130,347。差异并未全部消失。中远档下表面差超过 5 厘米的区域仍约 41.035 平方米，顶面差超过 1 米约 3.656 平方米。

近中档窗层交并比 0.841494 → 0.838355，近中档下表面差超过 5 厘米的面积 18.973 → 21.076 平方米。窗框遮挡与裁切需要在带光照的场景中再比对。新增收边没有测得与原面重叠，但近中档主体仍含原有装饰叠面及接触。整件同向计数分别为 3,222 和 648 对，反向为 1,346 和 155 对。未将这些接触一概裁掉，也未认证原主体全部 UV 岛相互独立。远档算上独立窗层共 766 个三角面，需同时观察导入器统计。

## 同镜对照

共 81 幅图。每行使用相同的正交镜头和固定光向，将 FBX 正面按 BaseColor 的透明度投影。每像素四次采样，独立窗层以蓝色标记。图中不包含地形、动态日照、材质视差或引擎切换。

### RobieHouse

[Three ranges from the street and the court](views/RobieCourts.svg) · [Divided chimney and the two well floors](views/RobieFlues.svg) · [Glass below the upper fascia and rafters](views/RobieEaves.svg) · [West pier, lantern and staircase return](views/RobieWest.svg) · [Four east bay frames and eight glass seats](views/RobieBays.svg) · [Bands transferred onto existing walls](views/RobieLiners.svg) · [Reopened returns and terraced wing strips](views/RobieLead.svg) · [West terrace and three preserved levels](views/RobieSteps.svg) · [Garage doors and reveal returns](views/RobieReturns.svg)

## 独立复验

输入锁定到草稿 `0e24dfec762b9d9a478a82f43394c6407b6340bb`。先按[技术树说明](../20261227-chicago-windows-and-vertex-frames)重建完整候选，将包含 `Chicago` 子目录的根目录设为 `FULL`。请保留所有原件。按[差量清单](patches/manifest.json)检查每个原始输入哈希，直接重建本批版本。对照件分别重建到空目录。参阅[来源](source.json)、[成员](members.csv)、[四组错位测量](grades.csv)和[最终哈希](index.json)。

以下步骤需要 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。在本目录运行，输出目录必须是新建目录。压缩器版本可能影响 ZIP 摘要。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
mkdir work
mkdir -p work/current/Chicago
for a in RobieHouse
do
  cp -R "${FULL:?}/Chicago/$a" work/current/Chicago/
done
python "$P/delta.py" apply work/current work/trial patches
node --max-old-space-size=4096 measure.mjs work/current work/trial RobieHouse
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

本批在云端用 JavaScript 完成真实文件的解码、导出、压缩、重新解析及图像测量。技术树沿用已记录的 Blender 回导摘要。独立试件使用其导出记录。新试件仍需按上方命令完成原生工具重放、Blender 回导和 CS2 验收。

仅把试件的 ProjectFiles 与 settings 放入独立授权环境。记录导入日志和哈希，检查平地、斜坡、日夜、双向切档、窗光、入口、碰撞以及保存重载。三校 Editor 和游戏实测保持 0/153。未合并或发布。
