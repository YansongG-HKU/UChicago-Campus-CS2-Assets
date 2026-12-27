# 芝加哥大学 · Neubauer Collegium 西门、窗棂与北门雨棚

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 6 份 FBX，使用 8 组同镜图复核。远档主体合计 445 → 500 三角，独立 ZIP 合计 3.18 → 3.00 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 西门、窗棂和雨棚

[校方建筑档案](https://architecture.uchicago.edu/locations/neubauer_collegium_for_culture_and_society/)确认伍德劳恩大道 5701 号建筑于 1930 年建成，2015 年完成改建。下列尺寸均来自本次 FBX 局部坐标，不能据此判定实地海拔。改动 6 份 FBX 和 5 张远档图，独立 ZIP 从 3,183,265 减到 3,002,552 字节。

- **两座门廊**　补齐近中档每档两处拱口与墙面之间的三角缺口。在原 23 厘米进深的边界内取 8 个测点，各档均命中对应面。保留拱形门板和更深一层的衬面，重接扶手和门边。地面以下约 2 至 4 厘米的两处门框只截去低于零的部分。两侧三级踏步仍高 0.21、0.315、0.42 米，最上级接到门槛。远档恢复门板、台阶、斜扶手和北门雨棚的两根立柱。
- **高程**　三档各测踏面 40,194 点、扶手脚 224 点、门洞 20,898 点、底面 48,138 点、北门 11,935 点。5 条压顶各测 169 点，核对菱形上半截和脊高 17.06、18.36、18.86、16.06、14.66 米。对照[实测](details/steps.json)，五条贴地线上的中远档投影差异最大值由 2.4063 米降到 0.2888 米。该值统计深度突变超过 1 米或单侧缺失的水平宽度。
- **窗体**　中档 108 根横档比近档高 5 厘米。按原截面重建外露两面，恢复 216 根细横档，重整 108 圈窗框。每档以 48,000 条射线检测翼墙内部 10 组窗，限定在加上共用地面和外窗的封闭测试条件下。只去掉这些被包围的窗，保留其余交界处。改用内衬墙后，每档 12,408 点均有支撑，间距约 18 毫米。三档各 188 个窗面三角形，位置和 UV 对齐。主体与窗层未检出半精度下的退化风险。主体悬空组 108 / 183 / 88 降至零，可见同向重面中心 11 / 11 / 0 降至零。
- **切档**　主体 18,908 / 11,272 / 500 个三角形。1024 像素图集分开投影墙面与内退窗棂，保留斜视下的深度差。16 视角窗面交并比近中档 80.00% → 98.88%，中远档 80.53% → 89.78%。二倍和四倍方框缩小后中远档为 84.83% 和 80.85%。按实际透明通道复测[24 视角](details/masked/NeubauerCollegium.json)，轮廓交并比 98.22% → 99.14%，深度突变超过 1 米的平均投影 4.43 → 2.13 平方米。360 像素背面测试中，远档最先命中背面且比前向面近 2 毫米以上的平均投影约 0.00095 平方米。西门最细的格栅只保留在近档，中远档保留主竖框和横档。[共面统计](details/planes/NeubauerCollegium.json)里的 2 对反向面是北门雨棚后缘紧贴墙体的接触面，共约 0.72 平方米。檐口边缘和远档细窗棂仍需在编辑器复看。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [NeubauerCollegium](records/NeubauerCollegium.json) · [地面](details/NeubauerCollegium-grade.json) | 445 → 500 | 688 | 3.49 → 1.44 | 3.18 → 3.00 | [西侧全貌](views/NeubauerCollegium-main.webp) · [东向](views/NeubauerCollegium-east.webp) · [台阶](views/NeubauerCollegium-steps.webp) · [门廊](views/NeubauerCollegium-portal.webp) · [山墙细部](views/NeubauerCollegium-gables.webp) · [内侧转角](views/NeubauerCollegium-courtyard.webp) · [北向](views/NeubauerCollegium-north.webp) · [屋脊剖面](views/NeubauerCollegium-ridge.webp) |

## 重建和回读

本次增量基于提交 `8978d7d29e26c371e5988ca90ccc509a217da46a`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/neubauer_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/NeubauerCollegium
cmp work/masked/Chicago/NeubauerCollegium.json details/masked/NeubauerCollegium.json
python tools/approach.py work work/street
cmp work/street/Chicago/NeubauerCollegium.json details/approach/NeubauerCollegium.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/NeubauerCollegium.json details/low.json
```

平地和斜坡分别从两个西门上行，核对台阶、扶手、门下沿和碰撞。绕到北门检查雨棚与立柱。日夜沿两翼斜视拉近拉远，检查门拱漏光、窗棂消隐、屋脊与檐口背剔。保存测试存档并重载。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
