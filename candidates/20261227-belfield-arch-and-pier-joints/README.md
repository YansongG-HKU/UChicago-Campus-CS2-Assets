# 芝加哥大学 · Belfield Hall 拱口接合与双塔落地

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 6 份 FBX，使用 8 组同镜图复核。远档主体合计 320 → 500 三角，独立 ZIP 合计 3.80 → 3.26 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## Belfield 双塔的开口与落地

沿用[前次配对记录](../../docs/belfield-hall-first-pass-20261119.md)的独栋范围。[芝大项目说明](https://architecture.uchicago.edu/locations/gordon_parks_arts_hall/)把现代艺术馆和旧塔楼区分开来。本轮没有拼入 Gordon Parks Arts Hall 或恢复历史车间。尺寸沿用本资产局部坐标，艺术馆配准、现场标高和碰撞仍待验证。5 份 FBX 有差量。单包 3,801,382 → 3,259,418 字节。

- **28 个拱口**　主体近档修复相邻弧段与墙上沿之间的三角缺口。中档 12 处同类缺口，另外 16 处侧向开口原有 8 段内壁与 4 段外墙错位。按近档弧线接合中档墙面，保留窗洞宽度、拱高和内退深度。近中档各复测 112 个补面点。56 组中档平框补侧边。8 处近档花饰和山墙高窗连回窗框。
- **保留已修远档**　[原远档窗排修订](../../docs/belfield-hall-lod2-lightweight-20261119.md)保留。[校验清单](details/steps.json)中 10 张 PNG、远档窗 FBX 和设置文件的 SHA-256 均不变。近中档移除埋在两个实心凸出体内的四扇窗，现有远档已排除这四扇。各档窗层均为 594 三角面，逐角 UV 相同。共享石材纹理仍有复用，窗层在原精度和模拟半精度下都无 UV 交叠。中档主体半精度定向面积风险 64 处降为零。各档 39,204 个窗后支撑点无漏点。
- **18 个扶壁和四处尖饰**　按两端原截线补底面，扶壁贴墙伸出 24 厘米，四处脊饰均到 23.95 米，山墙上窗补十字框。各档 34,574 个底面点、22,338 个扶壁点和 9,790 个内侧凸出体测点。按 1 毫米接触判断的悬空组 85 / 133 / 4 → 0 / 0 / 0。24 视角的主体不透明背面先命中投影均为零，仍有内部交叠、开边和共边。主体三角面 25,968 / 8,256 / 500，其中远档从 320 增至 500，用于塔脚、尖饰和高窗。
- **切档**　[24 视角](details/masked/BelfieldHall.json)中远档轮廓交并比 98.12% → 98.63%，共见区域深度跳变超过 1 米的平均投影 4.40 → 4.03 平方米。五条地面附近截线在 16 方向的平均异常宽度最大值 0.2669 → 0.0175 米。窗面投影交并比 85.55% → 85.90%。沿用原远档面板，法向位移范围约 −0.022 至 +0.248 米，平面内无有意义的滑移。斜视下凹进深度和小窗分格仍会变化。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BelfieldHall](records/BelfieldHall.json) · [地面](details/BelfieldHall-grade.json) | 320 → 500 | 1094 | 0.89 → 4.06 | 3.80 → 3.26 | [两塔全貌](views/BelfieldHall-pair.webp) · [南向山墙](views/BelfieldHall-facade.webp) · [拱廊](views/BelfieldHall-arcade.webp) · [内侧接口](views/BelfieldHall-link.webp) · [北向高窗](views/BelfieldHall-upper.webp) · [侧面坡屋顶](views/BelfieldHall-crown.webp) · [塔脚和扶壁](views/BelfieldHall-plinth.webp) · [塔尖](views/BelfieldHall-peak.webp) |

## 重建和回读

本次增量基于提交 `47dea7cacfa6dee2c90da9a8ec880d109daaf878`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/belfield_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/BelfieldHall
cmp work/masked/Chicago/BelfieldHall.json details/masked/BelfieldHall.json
python tools/approach.py work work/street
cmp work/street/Chicago/BelfieldHall.json details/approach/BelfieldHall.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/BelfieldHall.json details/low.json
```

### 编辑器复验

单独导入 BelfieldHall。检查平地和斜坡上的 18 处扶壁、两端内侧的凸出体和山墙尖饰。沿内外墙分别斜视拉近拉远，检查窗洞内退、背剔、日夜发光和碰撞。重载测试存档。与 Gordon Parks Arts Hall 联调时先取得可靠共同坐标。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
