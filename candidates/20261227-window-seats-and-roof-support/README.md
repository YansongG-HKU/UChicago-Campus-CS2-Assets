# 芝加哥大学 · 屋顶承托与采光带

本批覆盖 13 个导入单元。差量重建后，Blender 4.3.2 回读 85 份 FBX，使用 17 组同镜图复核。远档主体合计 4,986 → 4,986 三角，独立 ZIP 合计 38.23 → 35.92 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

### 基座、屋顶与采光带

- **William Eckhardt Research Center** 远档低层顶面由 6.00 米升至 6.10 米，上层底面由 6.10 米降至 5.90 米，复现近中档已有的 0.20 米搭接。另将三档机房底部接回屋面，原间隙 0.01 至 0.03 米。独立玻璃文件未改动。
- **Henry Hinds Laboratory** 在两个较近档共同的封顶高度 22.61 米补足远档屋顶的 0.21 米差值。保留原设备底标高 22.50 米。
- **Keller Center** 三档 11 排采光屋面以同一底边接回屋顶。底边从 13.730 米延至 13.665 米，略低于 13.670 米的顶板，原脊高 15.07 米。近中档玻璃随坡面下沿调整，保留现有坐标与纹理对应。

[三栋的断面测量](details/foundations.json)共 229,788 个位置，间隙大于 0.1 毫米的测点从 148,252 个降至零。这里的米数都是模型局部值。参考 [HOK 项目说明](https://www.hok.com/projects/view/university-of-chicago-william-eckhardt-research-center/)和[芝大建筑名录](https://architecture.uchicago.edu/locations/henry_hinds_laboratory_for_geophysical_sciences/)辨认体块，尺寸依据导出文件。

### 烟囱与设备底面

[分层承托记录](details/bearing.json)列出十栋共 55 处构件与档位组合。于实际投影内复查 250,996 个点，正间隙从 249,970 个降至零。每个底边伸入所测坡面最低接触点约 9 毫米。顶点水平位置、上部轮廓和 UV 对应保留。

- Chapin 的一座烟囱与 Hutchinson Commons 的两座烟囱都修了三档。最大间隙分别约 1.513 米与 1.081 米。
- Searle 四组、Kovler 两组修三档，原间隙分别 40 和 10 毫米。Gordon Parks 三组修近远档，原间隙 25 毫米。Woodlawn 四组修近档，原间隙 100 毫米。
- Foster、Green、Kelly、Beecher 近档分别有 6、4、4、4 处烟囱顶小管离座 10 毫米，本次一并接回。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BeecherHall](records/BeecherHall.json) · [地面](details/BeecherHall-grade.json) | 464 → 464 | 2187 | 2.61 → 2.61 | 3.95 → 3.95 | [屋面](views/BeecherHall-roof.webp) |
| [ChapinOldBuilding](records/ChapinOldBuilding.json) · [地面](details/ChapinOldBuilding-grade.json) | 190 → 190 | 588 | 2.08 → 2.08 | 2.70 → 2.14 | [屋面](views/ChapinOldBuilding-roof.webp) |
| [FosterHall](records/FosterHall.json) · [地面](details/FosterHall-grade.json) | 494 → 494 | 6225 | 4.21 → 4.21 | 6.39 → 6.39 | [屋面](views/FosterHall-roof.webp) |
| [GordonParksArtsHall](records/GordonParksArtsHall.json) · [地面](details/GordonParksArtsHall-grade.json) | 496 → 496 | 687 | 1.79 → 1.79 | 0.69 → 0.62 | [屋面](views/GordonParksArtsHall-roof.webp) |
| [GreenHall](records/GreenHall.json) · [地面](details/GreenHall-grade.json) | 499 → 499 | 829 | 9.09 → 9.09 | 5.63 → 5.63 | [屋面](views/GreenHall-roof.webp) |
| [HutchinsonCommons](records/HutchinsonCommons.json) · [地面](details/HutchinsonCommons-grade.json) | 232 → 232 | 522 | 10.28 → 10.28 | 5.73 → 5.42 | [屋面](views/HutchinsonCommons-roof.webp) |
| [KellyHall](records/KellyHall.json) · [地面](details/KellyHall-grade.json) | 500 → 500 | 700 | 2.78 → 2.78 | 3.92 → 3.92 | [屋面](views/KellyHall-roof.webp) |
| [KovlerGymnasium](records/KovlerGymnasium.json) · [地面](details/KovlerGymnasium-grade.json) | 248 → 248 | 318 | 1.98 → 1.98 | 0.69 → 0.58 | [屋面](views/KovlerGymnasium-roof.webp) |
| [SearleChemistry](records/SearleChemistry.json) · [地面](details/SearleChemistry-grade.json) | 226 → 226 | 814 | 5.15 → 5.15 | 1.75 → 1.47 | [屋面](views/SearleChemistry-roof.webp) |
| [WoodlawnResidential](records/WoodlawnResidential.json) · [地面](details/WoodlawnResidential-grade.json) | 494 → 494 | 3827 | 0.71 → 0.71 | 2.10 → 1.81 | [屋面](views/WoodlawnResidential-roof.webp) |
| [HenryHindsLaboratory](records/HenryHindsLaboratory.json) · [地面](details/HenryHindsLaboratory-grade.json) | 391 → 391 | 729 | 1.0 → 1.0 | 1.29 → 1.29 | [远景](views/HenryHindsLaboratory-distant.webp) · [屋面](views/HenryHindsLaboratory-roof.webp) |
| [KellerCenter](records/KellerCenter.json) · [地面](details/KellerCenter-grade.json) | 356 → 356 | 1340 | 4.24 → 4.24 | 1.56 → 1.30 | [远景](views/KellerCenter-distant.webp) · [屋面](views/KellerCenter-roof.webp) |
| [WilliamEckhardtResearchCenter](records/WilliamEckhardtResearchCenter.json) · [地面](details/WilliamEckhardtResearchCenter-grade.json) | 396 → 396 | 432 | 4.44 → 4.44 | 1.82 → 1.39 | [远景](views/WilliamEckhardtResearchCenter-distant.webp) · [剖面](views/WilliamEckhardtResearchCenter-section.webp) · [屋面](views/WilliamEckhardtResearchCenter-roof.webp) |

## 重建和回读

本次增量基于提交 `d31c2c11928cec1848974ebaefdf9d794ec009a6`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

```sh
python replay.py work/ref work/staged
python pack.py work/staged index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- work/staged work/cache index.json '.'
python check_delivery.py work/staged work/cache
python replay.py work/ref work/previous --previous
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python proof.py -- work/previous work/staged index.json cameras.json work/proof
```

[完整目录](full.json)与[单包摘要](packages.json)覆盖全校。上述打包与回读仅处理 [本批单元](index.json)。若要打包全部单元，给 `pack.py` 传入 `full.json`。两个图像输入目录分别是本次修改前后的同一批资产。重建用 CPython 3.12、NumPy、zstandard、zlib 1.3.2 和 Pillow，按最终字节摘要校验。重新烘焙可能因浮点库和分图方式产生不同字节，交付复验以本次锁定的差量重建为准。

[建模和测量代码](tools)供追溯。附加剖面测量使用 embreex、SciPy、Shapely 等依赖。可在工作副本内用 `g++ -O3 -std=c++17 -fPIC -shared tools/raster.cpp -o tools/raster.so` 构建正交投影工具。执行下列追加命令可复测地面及专项测点。以下使用一次性的工作树，先完成上面的同镜图再移动对照目录。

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
python tools/canopy_audit.py prior work work/foundations.json
python tools/roof_seats.py verify prior work work/bearing.json
cmp work/foundations.json details/foundations.json
cmp work/bearing.json details/bearing.json
```

### 仍需复核

[窗面单精度和模拟半精度](details/windows-uv.json)分列。原浮点 UV 无零面积。Gordon Parks 远档窗层有两个极小三角，24 个采样射线先遇到不同 UV 的平行窗片。按 UV 反查，24 点均能在近档找到同朝向、横向误差小于 3 毫米的对应面。进一步检查重复窗层和实际显示。本次未改这些窗片。另见[接触分组](details/links)、[外露背面](details/back)、[局部平面](details/planes)与[高度调整过程](details/operations)。接触图是排查线索，门窗层和装饰分离不自动判为缺陷。

Hutchinson 仍有约 501 平方米共同覆盖区的底面高度差超过 5 厘米，需按低层及相邻建筑逐面核对。没有据此压平有意设置的台阶或地坪。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。本批维持原三角面数，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
