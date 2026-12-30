# 芝加哥大学 · Regenstein Library 南入口、屋面与凹槽墙面

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 9 份 FBX，使用 8 组同镜图复核。远档主体合计 3,832 → 500 三角，独立 ZIP 合计 9.95 → 9.82 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 五片屋面、深槽石墙和南入口

[馆方简介](https://www.lib.uchicago.edu/spaces/joseph-regenstein-library/)及[五十周年回顾](https://www.lib.uchicago.edu/about/news/innovation-grand-scale-revisiting-regenstein-library-50/)可供核对石灰岩凹槽、分段体量和南入口。以下数值均在导出模型的局部坐标中测得，不能据此推断芝加哥场地绝对标高。修改 7 份 FBX 和 9 张贴图，保留原近中档门玻璃、文件名及设置。ZIP 从 9,945,673 字节降至 9,816,077 字节。

- [主体处理](details/operations/geometry.json)以五片原屋面确定相交墙段所属的楼层，清理墙肋和窗洞重复的五处交界。补齐两处西向转角的 38 厘米石脚，按零高截面封闭柱底。中档去掉 43 条横跨底层凹槽的多余饰带，保留入口竖向分格。收回超出设备外壳的格栅，将四座小型通风设施落回屋面。主体从 50,470 / 22,950 / 3,832 面改为 47,889 / 21,241 / 500 面。三档外露重叠中心、毫米接触检测的悬空组及同向错误接边均为零。仍有内部相交面、开放边和多面共边，不能视为水密模型。
- [窗与背墙](details/steps.json)移除逐窗复刻的背片 2,758 / 2,758 / 2,748 面，按屋面折线重建连续背墙并留出三组门洞。近中档窗面同向重叠面积各从 297.61 平方米降至零。在两个档次的墙体上多方向测试，仅移除两档均遮挡的 106 组内角窗。原有 28 处一层碎片按原房间分区恢复连续映射。三档窗层各 2,326 面，逐角 UV 一致。每档 153,516 个背向测点均有支撑，间距 1.49 至 13.56 毫米。主体模拟半精度定向面积异常共 9,092 处降至零，窗层、玻璃层各自的原精度与半精度 UV 检查均无退化或相交。
- [入口和屋顶测点](details/steps.json)逐档验证六级踏步，共 30,732 点，每级上升 0.14 米、进深 0.42 米。远档恢复近档玻璃深度，移回 0.5165 米。每档 15,753 个测点分别命中玻璃和内厅后墙。五片屋面为 25.73、27.93、30.13、27.93、17.23 米。三档设备顶点均达 30.88 米。
- [地面附近](details/low.json)16 方向、5 个高度的近中档复测均未发生超过 1 米的跳变或单侧缺失。中远档仍有 12.39 至 12.54 米平均投影宽度未对齐，集中在细长凹槽。按[底面投影](details/RegensteinLibrary-grade.json)另测，中远档高差超过 5 厘米的重合区域从 13.33 降至 0.83 平方米。
- [远档取舍](details/masked/RegensteinLibrary.json)将多数 0.95 米深的凹槽折算到 0.55 米处并投影石材明暗。24 视角主体深度差超过 1 米的平均面积由 319.00 降至 160.24 平方米，轮廓交并比由 98.80% 变为 98.65%。16 视角窗面交并比近中档从 95.49% 提至 97.93%，中远档从 52.88% 提至 56.49%。远档仍会露出更多玻璃，内角窗有水平收窄，踏步栏杆仅在较近时保留。需要实际切档观察。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [RegensteinLibrary](records/RegensteinLibrary.json) · [地面](details/RegensteinLibrary-grade.json) | 3832 → 500 | 2934 | 5.67 → 92.74 | 9.95 → 9.82 | [入口](views/RegensteinLibrary-entry.webp) · [全馆及正门](views/RegensteinLibrary-main.webp) · [北侧各段屋面](views/RegensteinLibrary-back.webp) · [平台及台阶](views/RegensteinLibrary-stair.webp) · [入口采光窗](views/RegensteinLibrary-panes.webp) · [屋面](views/RegensteinLibrary-roof.webp) · [立面](views/RegensteinLibrary-wall.webp) · [东向](views/RegensteinLibrary-east.webp) |

## 重建和回读

本次增量基于提交 `64efdb54a04b66ec56840a68784fb5b272f6d43a`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/reg_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/RegensteinLibrary
cmp work/masked/Chicago/RegensteinLibrary.json details/masked/RegensteinLibrary.json
python tools/approach.py work work/street
cmp work/street/Chicago/RegensteinLibrary.json details/approach/RegensteinLibrary.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/RegensteinLibrary.json details/low.json
```

### 编辑器复验

从重建目录单独导入 RegensteinLibrary。保留相对贴图和设置，在平地与斜坡核对平台、六级踏步、门扇及北侧柱脚。沿南轴和两条对角线移动，检查石墙深槽、玻璃和窗内视差，重点观察暗部闪烁、斜视窗宽、栏杆消失及夜间材质。另测碰撞、保存与重载。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
