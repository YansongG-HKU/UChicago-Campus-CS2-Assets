# 芝加哥大学 · 芝大 22 栋窗层、草面与顶点数据

本批覆盖 22 个导入单元。差量重建后，Blender 4.3.2 回读 143 份 FBX，使用 24 组同镜图复核。远档主体合计 8,921 → 8,921 三角，独立 ZIP 合计 148.31 → 144.03 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

### 贴图精度和顶点数据

- [Mansueto](details/fidelity/MansuetoLibrary.json)、[Harper](details/fidelity/HarperMemorialLibrary.json) 与 [Goodspeed](details/fidelity/GoodspeedHall.json) 的主体修正 1,965 个精度敏感三角面。另有 18 栋调整窗层、3 栋调整草面，分别消除 1,153 和 30 个风险面。每个窗角仍位于原 5 × 5 房间格。调整层逐个校验方向、最小面积和岛间相交。所有 143 份 FBX 回读的位置、索引及导入法线与前版逐项相同。
- [原始向量](details/raw-corners.json)中，Mansueto 近档和 University High School Modern 远档共修复 11 个顶点角，涉及 2 个空法线、9 个空切线和 11 个空副切线。直接解析 FBX 校验，避免导入器自动替补掩盖底层问题。
- 15 幅主体贴图的保留区共 7,827,400 次双线性采样，最大色差为零。修改区 98,250 次采样按 255 计，最大通道差 2.644 以内，平均 0.035。将 UV 另行转成半精度模拟，误差大于 3 的样本从 8,916 降到 0。半精度为额外压力测试，未推断引擎实际存储格式。对重编码的 PNG 另外核对全部像素和非压缩数据块。
- 远近档旧有遮挡及映射差仍单列。按远档向近档投影，原来未匹配的 162.19 平方米及 UV 差大于 0.0001 的 172.30 平方米仍需按墙段检查，主要集中在 Ratner 和 RGG West。本批只保证修订没有扩大这些区域。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BeecherHall](records/BeecherHall.json) · [地面](details/BeecherHall-grade.json) | 464 → 464 | 2187 | 2.61 → 2.61 | 3.95 → 3.94 | [全景](views/BeecherHall-main.webp) |
| [ClassicsBuilding](records/ClassicsBuilding.json) · [地面](details/ClassicsBuilding-grade.json) | 230 → 230 | 933 | 11.95 → 11.95 | 18.69 → 18.69 | [全景](views/ClassicsBuilding-main.webp) |
| [GoodspeedHall](records/GoodspeedHall.json) · [地面](details/GoodspeedHall-grade.json) | 428 → 428 | 656 | 2.08 → 2.08 | 12.62 → 12.53 | [全景](views/GoodspeedHall-main.webp) · [局部](views/GoodspeedHall-surface.webp) |
| [HarperMemorialLibrary](records/HarperMemorialLibrary.json) · [地面](details/HarperMemorialLibrary-grade.json) | 300 → 300 | 1184 | 87.97 → 87.97 | 23.71 → 20.04 | [全景](views/HarperMemorialLibrary-main.webp) · [局部](views/HarperMemorialLibrary-surface.webp) |
| [HaskellHall](records/HaskellHall.json) · [地面](details/HaskellHall-grade.json) | 465 → 465 | 693 | 4.03 → 4.03 | 7.81 → 7.81 | [全景](views/HaskellHall-main.webp) |
| [HenryCrownFieldHouse](records/HenryCrownFieldHouse.json) · [地面](details/HenryCrownFieldHouse-grade.json) | 118 → 118 | 2398 | 19.98 → 19.98 | 10.26 → 10.26 | [全景](views/HenryCrownFieldHouse-main.webp) |
| [IdaNoyesHall](records/IdaNoyesHall.json) · [地面](details/IdaNoyesHall-grade.json) | 499 → 499 | 719 | 8.54 → 8.54 | 7.53 → 7.53 | [全景](views/IdaNoyesHall-main.webp) |
| [InternationalHouse](records/InternationalHouse.json) · [地面](details/InternationalHouse-grade.json) | 440 → 440 | 1918 | 21.72 → 21.72 | 9.96 → 9.97 | [全景](views/InternationalHouse-main.webp) |
| [JuddHall](records/JuddHall.json) · [地面](details/JuddHall-grade.json) | 472 → 472 | 958 | 10.72 → 10.72 | 4.07 → 4.07 | [全景](views/JuddHall-main.webp) |
| [LawClassroomAdministration](records/LawClassroomAdministration.json) · [地面](details/LawClassroomAdministration-grade.json) | 500 → 500 | 1972 | 0.0 → 0.0 | 0.71 → 0.71 | [全景](views/LawClassroomAdministration-main.webp) |
| [MansuetoLibrary](records/MansuetoLibrary.json) · [地面](details/MansuetoLibrary-grade.json) | 500 → 500 | 500 | 0.0 → 0.0 | 4.23 → 3.74 | [全景](views/MansuetoLibrary-main.webp) |
| [RGGWest](records/RGGWest.json) · [地面](details/RGGWest-grade.json) | 302 → 302 | 1972 | 5.39 → 5.39 | 1.73 → 1.72 | [全景](views/RGGWest-main.webp) |
| [RatnerAthletics](records/RatnerAthletics.json) · [地面](details/RatnerAthletics-grade.json) | 500 → 500 | 1079 | 102.57 → 102.57 | 2.64 → 2.64 | [全景](views/RatnerAthletics-main.webp) |
| [RobieHouse](records/RobieHouse.json) · [地面](details/RobieHouse-grade.json) | 500 → 500 | 759 | 2.26 → 2.26 | 9.03 → 9.02 | [全景](views/RobieHouse-main.webp) |
| [RyersonLaboratory](records/RyersonLaboratory.json) · [地面](details/RyersonLaboratory-grade.json) | 252 → 252 | 562 | 16.89 → 16.89 | 8.56 → 8.55 | [全景](views/RyersonLaboratory-main.webp) |
| [SaiehWoodlawn5740](records/SaiehWoodlawn5740.json) · [地面](details/SaiehWoodlawn5740-grade.json) | 365 → 365 | 512 | 9.67 → 9.67 | 1.20 → 1.20 | [全景](views/SaiehWoodlawn5740-main.webp) |
| [SmartMuseum](records/SmartMuseum.json) · [地面](details/SmartMuseum-grade.json) | 294 → 294 | 466 | 0.0 → 0.0 | 0.21 → 0.21 | [全景](views/SmartMuseum-main.webp) |
| [UniversityHighSchoolModern](records/UniversityHighSchoolModern.json) · [地面](details/UniversityHighSchoolModern-grade.json) | 351 → 351 | 3867 | 2.21 → 2.21 | 0.68 → 0.67 | [全景](views/UniversityHighSchoolModern-main.webp) |
| [WieboldtHall](records/WieboldtHall.json) · [地面](details/WieboldtHall-grade.json) | 500 → 500 | 828 | 15.45 → 15.45 | 16.74 → 16.73 | [全景](views/WieboldtHall-main.webp) |
| [WilderHouse](records/WilderHouse.json) · [地面](details/WilderHouse-grade.json) | 449 → 449 | 703 | 1.39 → 1.39 | 1.32 → 1.32 | [全景](views/WilderHouse-main.webp) |
| [WoodlawnDining](records/WoodlawnDining.json) · [地面](details/WoodlawnDining-grade.json) | 498 → 498 | 1170 | 0.0 → 0.0 | 0.87 → 0.86 | [全景](views/WoodlawnDining-main.webp) |
| [WoodlawnResidential](records/WoodlawnResidential.json) · [地面](details/WoodlawnResidential-grade.json) | 494 → 494 | 3827 | 0.71 → 0.71 | 1.81 → 1.81 | [全景](views/WoodlawnResidential-main.webp) |

## 重建和回读

本次增量基于提交 `499d277bddbcd9e2076b29f3550841649d1e8687`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/frame_fidelity.py prior work work/fidelity
python tools/masked_lod.py prior work work/masked $(python -c 'import json;print(*json.load(open("index.json")))')
python tools/approach.py work work/street
python tools/contact_views.py work work/low
python - <<'PY'
import json
from pathlib import Path
for k in json.load(open('index.json')):
    nm=k.split('/')[1]+'.json'
    for f,d in [('masked','masked'),('street','approach'),('low','low'),('fidelity','fidelity')]:
        assert (Path('work')/f/(k+'.json')).read_bytes()==(Path('details')/d/nm).read_bytes(),(k,f)
PY
```

按栋保存[修改范围](details/operations)、[复测结果](details/fidelity)和[贴地剖面](details/low)。窗层投影与半精度测试均以实际回读结果为准。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
