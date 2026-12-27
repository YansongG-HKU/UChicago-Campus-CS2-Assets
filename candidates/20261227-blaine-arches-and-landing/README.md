# 芝加哥大学 · Blaine Hall 门拱、塔窗和台阶

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 6 份 FBX，使用 9 组同镜图复核。远档主体合计 2,338 → 500 三角，独立 ZIP 合计 6.55 → 5.24 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## Blaine Hall 的 56 个拱口

[芝大建筑资料](https://architecture.uchicago.edu/locations/laboratory_schools/)给出实验学校建筑群的背景。[芝大档案照片](https://photoarchive.lib.uchicago.edu/db.xqy?one=apf2-00859.xml)涉及 Blaine 与 High School，不能从中量出现状标高。以下均为导出网格的模型米。6 份 FBX 和 5 张远档贴图有改动，独立 ZIP 从 6,547,354 降到 5,244,811 字节。

- **门拱和窗拱**　查找 23 厘米深的洞口，同时要求相邻弧段、墙角和上沿三个边界都存在。[补面记录](details/operations/geometry.json)包含 3 个门拱和 53 个窗拱。近中档各补 56 个三角面，分别约 2.265 和 4.954 平方米。重导后每档原缺口内 224 点均落在原墙面。保留门板和玻璃洞口的尺寸。中档另重整 210 圈平面窗框。
- **双塔和两翼**　按原砌体平面和高度排除 21 组完全在两翼内部的窗，保留角部跨界窗和两扇屋顶窗。两塔内侧另有 6 组完全埋在中央体量内，室外仍有 18 扇。去掉逐窗复制的纸片，沿围墙内侧补承托，塔窗收边到塔身并封实 36 处窗台和窗楣。用 1 毫米接触测试，三档悬空组从 273 / 473 / 220 降到零，外露同向重叠中心从 9 / 7 / 0 降到零。内部交叠、开边与共边仍见[回导记录](details/steps.json)。
- **门前地坪**　保留七级台阶的起点和标高，从 0.21 米到 0.84 米。平台伸到南墙，统一两塔、两翼和台阶下的底面。三档各测 49,319 个踏面点、49,028 个底面点、3,069 个门楣点和 5,910 个高窗点。中央尖顶 27.75 米，两塔 24.55 米。按 16 个方位扫描，五条贴地水平线上中远档相差超过 1 米或单边缺失的平均投影宽度，最大值从 5.1581 米降到 0.1488 米。大面积底面缺口已补齐，低位外沿的垂直投影仍有区别，可对照[四个高度的截线](details/BlaineHall-grade.json)。
- **窗面和 UV**　各档均为 1,269 个窗面三角形，位置、逐角 UV 和房间格一致。十组拱顶重分三角形，极窄侧图块的 UV 单坐标改变量最大约 0.000036。各档窗后 83,754 点，距离约 1.76 至 55.01 毫米，无漏点。主体及窗面半精度定向面积风险由 397 处降至零。中远档窗面投影交并比 80.48% → 87.27%，对贴图做 2 倍和 4 倍方框平均后约为 86.06% 和 81.26%。
- **远档**　主体三角面 64,021 / 24,853 / 500。[远档投影](details/operations/project.json)沿用原石材、瓦面、门户和分格，采用 1024 像素图集，细框用 25 个子样本、瓦面用 49 个子样本。按实际透明通道算[24 视角](details/masked/BlaineHall.json)，中远档轮廓交并比 98.34% → 99.44%，深度跳变超过 1 米的平均投影 16.60 → 14.85 平方米。实心平面测试会把透明窗孔计入遮挡。另以 360 像素复测真实透明通道，背面比正面靠前超过 2 毫米的平均投影为 0 / 0 / 0.949 平方米。屋脊细饰、老虎窗和斜视窗格仍要检查背剔与贴图缩小后的稳定性。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BlaineHall](records/BlaineHall.json) · [地面](details/BlaineHall-grade.json) | 2338 → 500 | 1769 | 5.02 → 19.64 | 6.55 → 5.24 | [全貌](views/BlaineHall-main.webp) · [庭院](views/BlaineHall-court.webp) · [中央山墙](views/BlaineHall-front.webp) · [七级台阶](views/BlaineHall-stairs.webp) · [西向](views/BlaineHall-west.webp) · [两层窗排与首层拱口](views/BlaineHall-arcades.webp) · [塔窗](views/BlaineHall-turret.webp) · [老虎窗](views/BlaineHall-dormers.webp) · [屋脊](views/BlaineHall-ridge.webp) |

## 重建和回读

本次增量基于提交 `65296e7be4c834503204294e36233301c782e3ce`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/blaine_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/BlaineHall
cmp work/masked/Chicago/BlaineHall.json details/masked/BlaineHall.json
python tools/approach.py work work/street
cmp work/street/Chicago/BlaineHall.json details/approach/BlaineHall.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/BlaineHall.json details/low.json
```

### 编辑器复验

单独导入 BlaineHall，保留设置与相对 PNG。先在平地看七级台阶、门槛和窗框，再在坡地看双塔根部和内院接地。日夜各从正面、斜侧、背面拉远再靠近，观察三道门、拱肩、塔窗、屋顶窗、尖饰和石墙透明通道。启用背面剔除检查窄边和拱尖。试碰撞，保存并重载存档。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
