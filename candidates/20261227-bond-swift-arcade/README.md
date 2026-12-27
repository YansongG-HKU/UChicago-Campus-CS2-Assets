# 芝加哥大学 · Bond Chapel、Swift Hall 和五跨连廊

本批覆盖 3 个导入单元。差量重建后，Blender 4.3.2 回读 12 份 FBX，使用 11 组同镜图复核。远档主体合计 4,597 → 1,494 三角，独立 ZIP 合计 34.33 → 30.32 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 三件组合与高程

采用已冻结的 BondSwiftEnsemble 共用米制坐标。正 Y 指向 Swift Hall。下述地坪、窗位、屋面与落地点都相对模型原点。[修缮方项目记录](https://www.berglundco.com/projects/cloister-rebuild-and-restoration)给出的连廊名义尺度为 25 × 50 英尺，模型主跨采用 7.62 × 15.24 米。雕饰外伸量、两端接入深度和各标高沿用现有模型与实测截面。建筑资料另见校方的 [Bond Chapel](https://architecture.uchicago.edu/locations/bond_chapel/) 和 [Swift Hall](https://divinity.uchicago.edu/news/swift-hall-100)。

- **连廊**　调整 16 组玫瑰花饰、叶饰和墙脚，让装饰与石骨架相接，分开上下两条共面暗带。中央保留实体通道，远档两侧共八扇尖拱窗改用中档投影的透明度裁切。三档各有 8,051 条射线横穿中央通道，全部通畅。11,455 个内侧测点每档均命中 0.20 米地坪和 5.04 米屋顶。近档首个上方命中最低 3.142 米，中远档为 4.76 米。按 218,592 个侧窗测点计，中远档实体投影交并比从 42.76% 升到 86.33%。全不透明测试的最低比值仅为 69.76%，应在实机核对透明度、阴影、边缘闪烁与夜景。
- **礼拜堂**　使尖拱、蔷薇窗、尖叶和压条接入原有石窗。东门上方五组拱饰归位，去掉遮盖门扇的薄面，退回穿门的内基座。三档分别复验四级踏面 2,912 点，标高 0.24、0.36、0.48、0.60 米。保留山墙、扶壁和两端顶饰后，远档主体从 401 增至 498 个三角面。
- **Swift Hall**　东侧翼楼转角的两组墙面共面，交叠的窗和石饰产生黑带。按原有总宽分开墙段，调整交界两侧六扇窗和扶壁。窗位为局部模型推算。把 16 个老虎窗落到屋面，远档保留 14 个带窗老虎窗。三档分别复验五级门阶 3,395 点、四根烟囱顶各 475 点，冠顶为 23.46 米。中远档最低命中高度相差超过 5 厘米的面积由约 760 降到 62.37 平方米，残差包含墙内交叉与省略的小挑檐。
- **独立窗层**　Swift Hall 按原窗棂位置分切，沿用原 UV 映射，三档窗层顶点与 UV 逐三角一致。各档窗层从 495 增为 1,047 个三角面，远档主体由 2,808 降至 500，合计 1,547。各档 69,102 点均有背衬，距离 4.12 至 8.26 毫米。部分采样点仍受窗框及相邻构件遮挡。16 个视角的中远档可见窗层交并比约从 67.87% 升至 75.37%。

### 接口与切换

南端屋板与礼拜堂内收的窗面有约 12 厘米的缝，屋板南缘局部延至 Y = −8.604 米，贴入窗面约 9 毫米。两端各 9 种档位组合，实际共有宽度各取 293 列、3 个低位和 4 个屋板标高。共 36,918 次轴向配对，在两件上均有命中，分离从 3,744 次降至零。组合间外露同向共面交片中心为零。北端西侧约 2.01 米临空，未算作接缝。北端与 Swift 的原有进深相交保留，不能据轴向重叠判断人物通行或碰撞。

| 模型 | 地上分离组，近 / 中 / 远，改前 → 改后 | 24 视角中远档平均轮廓交并比 | 平均深度差超过 1 米的面积 |
|---|---|---|---|
| 礼拜堂 | 278 / 35 / 16 → 0 / 0 / 0 | 94.35% → 99.22% | 22.57 → 3.65 平方米 |
| 连廊 | 28 / 16 / 0 → 0 / 0 / 0 | 97.73% → 98.73% | 2.31 → 1.79 平方米 |
| Swift Hall | 45 / 28 / 196 → 0 / 0 / 0 | 95.95% → 99.28% | 45.34 → 32.29 平方米 |

分离组按 1 毫米邻接判定，包含旧背衬。轮廓按贴图透明度作双面首命中统计。连廊中远档深度差第 95 百分位从 0.140 增到 0.145 米，Swift Hall 的截尾平均深度差由 0.177 增到 0.237 米。模型仍有内部开边和嵌套。礼拜堂及 Swift 近中档各有 5 和 8 处极小的共面交片中心，合计面积各小于 0.00005 平方米。需在编辑器复查实景高程、掠射视角、窗层遮挡及异步换档。

[回导实测与接缝](details/joint.json) · [按透明度比较](details/masked) · [接地剖面](details/approach) · [窗层 UV](details/windows-uv.json) · [修改记录](details/operations)

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BondSwiftCloister](records/BondSwiftCloister.json) · [地面](details/BondSwiftCloister-grade.json) | 1388 → 496 | 496 | 0.0 → 0.21 | 8.49 → 7.65 | [窗间墙](views/BondSwiftCloister-bays.webp) · [连廊](views/BondSwiftCloister-walk.webp) · [joint](views/BondSwiftCloister-joint.webp) · [mix](views/BondSwiftCloister-mix.webp) |
| [BondChapel](records/BondChapel.json) · [地面](details/BondChapel-grade.json) | 401 → 498 | 498 | 12.81 → 5.25 | 11.09 → 10.22 | [入口](views/BondChapel-entry.webp) · [light](views/BondChapel-light.webp) · [nave](views/BondChapel-nave.webp) |
| [SwiftHall](records/SwiftHall.json) · [地面](details/SwiftHall-grade.json) | 2808 → 500 | 1547 | 25.23 → 25.08 | 14.75 → 12.46 | [庭院](views/SwiftHall-court.webp) · [approach](views/SwiftHall-approach.webp) · [end](views/SwiftHall-end.webp) · [junction](views/SwiftHall-junction.webp) |

## 重建和回读

本次增量基于提交 `bdc369d2d3fa9767f5de3dacf1e8e4410eb3e317`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
g++ -O3 -std=c++17 -shared -fPIC tools/support_scan.cpp -o tools/tri_ties.so
mkdir -p prior
python - <<'PY'
import json,pathlib
d=json.load(open('patches/manifest.json'))['assets']
rows=json.load(open('index.json'))
pathlib.Path('prior/index.json').write_text(json.dumps({k:dict(base=v['base'],final=d[k]['original']) for k,v in rows.items()}))
PY
mv work/previous prior/staged
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- prior/staged prior/cache prior/index.json '.'
python tools/window_integrity.py work work/windows-uv.json
cmp work/windows-uv.json details/windows-uv.json
python tools/cloister_check.py prior work work/joint.json
cmp work/joint.json details/joint.json
python tools/masked_lod.py prior work work/masked Chicago/BondSwiftCloister Chicago/SwiftHall Chicago/BondChapel
python tools/approach.py work work/street
for name in BondSwiftCloister SwiftHall BondChapel
do
  cmp work/masked/Chicago/$name.json details/masked/$name.json
  cmp work/street/Chicago/$name.json details/approach/$name.json
done
```

编辑过程见 [连廊](tools/cloister_detail.py)、[礼拜堂](tools/bond_detail.py)、[Swift Hall](tools/swift_detail.py) 和 [独立窗层](tools/swift_panes.py)。以差量重放后的回导结果为准。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
