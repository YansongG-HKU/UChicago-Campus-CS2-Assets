# 芝加哥大学 · D’Angelo Law Library 折面窗与门厅

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 6 份 FBX，使用 8 组同镜图复核。远档主体合计 1,889 → 500 三角，独立 ZIP 合计 1.26 → 0.80 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 折面玻璃、南侧窗带与地面连接

[芝大图书馆](https://www.lib.uchicago.edu/law/about/facts/)记录 1987 年向南扩建 45 英尺。沿用原件折面和南翼的分界，原南部直墙段进深约 14 米。保留[法学院组合的另案证据](../20261120-law-review/README.md)。本批仅更新独栋目录，不把独栋的标高或接缝成绩套用到 Law Quadrangle。实际场地高程仍待测。

- 远档原本 1,889 个主体三角面中的末 1,399 个与窗层逐角相对，间隔 6 毫米，最大角点残差 0.021 毫米内。移除这些薄背片后，窗后仍有朝向合适的连续墙面。远档重做入口门框，合并内部踏步侧壁，保留三档折面外形，主体 11,774 / 3,110 / 500 面。旧远档两侧凸出部位的底面在 3.80 米，现按原有近中档放回 0 米。
- [窗面复原](details/operations/geometry.json)逐格确认 89 格平窗的原始连续 UV 与近中档局部映射相符，最大残差小于 0.00000022。将 1,744 个切碎的窗面三角恢复为 178 个。保留 70 个折面原有的 350 个分格，玻璃边缘缩至原有竖梃内。三档窗层各 1,146 个三角面，逐角 UV 一致。浮点 UV 无退化，模拟半精度零面积 832 → 0。三档各 75,636 个向后测点均有支撑，间隙 10 至 16 毫米。原远档部分窗面盖住了横带和实墙。重新分格后，16 视角可见窗面中远档交并比从 92.19% 提高到 97.41%。
- [回导实测](details/steps.json)近档补回六个门把手的上下短接件。近中档各六对错误接边归零，外露同向重叠中心数从 34 / 34 / 974 降至 0 / 0 / 0。毫米接触检查的离地孤立组从 6 / 0 / 70 降至 0 / 0 / 0。两侧底面每档 18,232 个测点，三道踏面每档各 5,352 个，门框每档 5,355 个。保留近中档门框的菱形截面，远档取平面，截面边缘相差最多 5 厘米。每档 25,972 个屋顶点对齐 21.30 米主屋面，远档未保留超出屋面 17 厘米的细竖梃端部。
- [24 视角中远档](details/masked/DAngeloLawLibrary.json)主体轮廓交并比均值 99.54%，深度差大于 1 米的平均投影从 1.59 降至 1.57 平方米。另按 [16 方向五档高度](details/low.json)测外墙，变化超过 1 米或单边缺失的平均投影宽度均不超过 0.053 米。此项基于水平射线，和[底面投影](details/DAngeloLawLibrary-grade.json)分开理解。保留相交的内部边、局部开边和少量轮廓边缘背面像素。无整栋水密性或实机光照结论。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [DAngeloLawLibrary](records/DAngeloLawLibrary.json) · [地面](details/DAngeloLawLibrary-grade.json) | 1889 → 500 | 1646 | 0.0 → 0.3 | 1.26 → 0.80 | [北面](views/DAngeloLawLibrary-front.webp) · [南向](views/DAngeloLawLibrary-south.webp) · [门组](views/DAngeloLawLibrary-doors.webp) · [台阶](views/DAngeloLawLibrary-lobby.webp) · [接缝](views/DAngeloLawLibrary-joint.webp) · [折面](views/DAngeloLawLibrary-fold.webp) · [窗带](views/DAngeloLawLibrary-glass.webp) · [屋面](views/DAngeloLawLibrary-top.webp) |

## 重建和回读

本次增量基于提交 `7f76799b336543134d760589b03e135e45247a83`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/law_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/DAngeloLawLibrary
cmp work/masked/Chicago/DAngeloLawLibrary.json details/masked/DAngeloLawLibrary.json
python tools/approach.py work work/street
cmp work/street/Chicago/DAngeloLawLibrary.json details/approach/DAngeloLawLibrary.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/DAngeloLawLibrary.json details/low.json
```

### 编辑器复验

从重建目录单独导入 DAngeloLawLibrary，保持相对路径及设置。平地和坡地核对三个门框、两侧墙脚和踏步。远近移动并绕过转角，查看窗间墙、竖梃、日夜材质和室内视差。另测碰撞及存档重载。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
