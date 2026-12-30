# 芝加哥大学 · Lillie House 门窗、铁梯和九级门阶

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 6 份 FBX，使用 5 组同镜图复核。远档主体合计 1,719 → 500 三角，独立 ZIP 合计 1.80 → 1.85 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 门窗、铁梯与局部高程

- 原图集使用估算的砖饰和窗位。横向砖带在窗洞处没有断开，部分压住了窗面。按独立窗层的开口范围重分近档 36 条、中档 9 条砖带，保留原砖材质。每档 8,976 个窗面采样点均有背衬，距离约 6 至 12 毫米。全部三份独立窗层与上一批逐字节相同。近中档的窗洞收边各延伸 8 毫米，原来的中竖条及四个门环移到门扇上。仍有窗棂、凸窗与相邻构件遮挡部分采样点，详见逐档统计。
- 延长靠墙一侧的砖饰、窗套和铁梯平台，补足踏步后缘，令扶手两端与对应平台栏杆相接。近中档各有一部分砖饰完全藏在南侧附屋内，已删除。近、中、远档在地面以上、距其他主体构件 1 毫米以外的独立组数从 372、198、65 降到 0、0、0。这个计数包括原有的分离窗背衬，不能直接当作悬空构件总数。外露同向共面交片中心从 892、593、151 降到零，24 个视角的首个命中面未发现可见反向面。
- 局部地面取模型的零点。入口最下一级底面从 0.08625 米落到地面，保持 9 级踏面标高。三档分别通过 2,970 个踏面点、605 个最低级底面点、1,380 个烟囱冠顶点和 595 个屋脊点。旧远档省略的菱形屋脊恢复至 15.134 米，烟囱顶至 14.5935 米。最高处与两侧斜面的实测误差均小于 0.01 毫米。误差基准是导入前的几何截面。
- 近档主体 25,244 → 25,728，中档从 11,644 调至 12,584，保留 11 个地下室窗台、3 层平台和 2 段铁梯。远档用实心薄斜面概括铁梯，简化门阶两侧石墙，窗套和砖带烘焙到 1,024 像素图集。远档主体闭合，实际浮点和模拟半精度下的远档图集都未检出重叠或退化。

[实测截面与窗层](details/lillie.json) · [地面横测](details/approach/LillieHouse.json) · [可见性](details/back/LillieHouse.json) · [切档视角](details/masked/LillieHouse.json) · [操作纪录](details/operations)

### 取舍与待核

平面投影中，中远档顶面高差超过 1 米的面积由 1.23 降至 0.97 平方米。16 个方位、距地 25 毫米的 6,094 个测位中近中档命中一致，远档因西侧低窗台省略少了 6 个边缘命中。24 个斜视方向按透明度和双面首命中统计，中远档平均深度差超过 1 米的面积由旧版的 1.39 增至 2.08 平方米。以增加了铁梯和窗台的新中档为同一基准，原远档为 4.85 平方米。西侧窗台、铁梯、入口台阶和前后两道门窗遮挡保留为实机切换观察项。近中档墙身与独立背板有边界，未按水密实体认定。

本次使用首轮已冻结的源脚本、参考记录以及本轮回导截面。原始 Lillie House 资料把尺寸和背面布置列为照片估算。[建筑史资料页](https://jeanguarino.com/portfolio/university-of-chicago-heritage-building-reports/)列出该建筑，原始图片在当前下载环境返回 403。未据此补画被遮挡的建筑细节，绝对高程、结构与人员通行需另核。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [LillieHouse](records/LillieHouse.json) · [地面](details/LillieHouse-grade.json) | 1719 → 500 | 636 | 1.23 → 0.97 | 1.80 → 1.85 | [整体](views/LillieHouse-overview.webp) · [门洞](views/LillieHouse-door.webp) · [铁梯](views/LillieHouse-rail.webp) · [屋面](views/LillieHouse-roof.webp) · [立面](views/LillieHouse-wall.webp) |

## 重建和回读

本次增量基于提交 `1c7ea008f95f72e3d13d0bce15750fee0fcfca0f`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/lillie_check.py prior work work/lillie.json
cmp work/lillie.json details/lillie.json
python tools/masked_lod.py prior work work/masked Chicago/LillieHouse
cmp work/masked/Chicago/LillieHouse.json details/masked/LillieHouse.json
python tools/approach.py work work/street
cmp work/street/Chicago/LillieHouse.json details/approach/LillieHouse.json
```

模型修改过程依次见 [近中档](tools/lillie_detail.py)、[远档](tools/lillie_shell.py)和[材质传递](tools/lillie_atlas.py)。对照统计以重放出的文件为准。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
