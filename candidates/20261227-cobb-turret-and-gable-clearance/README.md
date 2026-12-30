# 芝加哥大学 · Cobb Lecture Hall 台阶、窗洞与塔尖

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 6 份 FBX，使用 9 组同镜图复核。远档主体合计 1,668 → 500 三角，独立 ZIP 合计 6.14 → 4.86 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 门阶、窗洞和尖塔

[芝大建筑档案](https://architecture.uchicago.edu/locations/cobb_lecture_hall/)记录了 1892 年开放的 Cobb Lecture Hall 及其朝向主庭院的立面。这里按模型局部坐标称东、西两侧。下列数值来自 FBX，不能作为实地海拔或测绘结果。改动 6 份 FBX 和 5 张远档图，独立 ZIP 从 6,143,357 减到 4,864,725 字节。

- **正门与地面**　切开穿过门板的石带，最上一级向内延到门槛。保留 0.24、0.36、0.48、0.60 米四级踏面和旧门槛高度。每档[抽测](details/steps.json)踏面 44,036 点、零高底面 64,135 点、门板 11,349 点。近中档门板 X 为 15.15 米。远档把门和石作投在同一面上，门板约前移 37 厘米，仍落在踏步内。
- **山墙与塔窗**　四组上下窗相叠约 3.11 平方米，近中档按原窗片并集开缺口，保留同一房间的纹理变换。修整塔窗、檐边、石带、窗台及圈框。避开八座角塔的窗洞，近中档各切去约 28.764 平方米的遮挡石面。窗内缩 1 毫米后，检查前后各 1 毫米厚度内的穿插。旧近中档分别检出 894、606 对，涉及各 142 组窗，修后三档均为零。每档另测 356,310 点，背衬距离约 18 到 130 毫米。三档窗层各 535 个三角形，位置及 UV 对齐。旧远档 18 个窗三角形有半精度风险，新主体和窗层均为零。
- **塔尖与烟囱**　核对 22 处尖饰和 3 处烟囱。正门两塔尖 27.00 米、八角塔尖 29.40 米，最高点 31.75 米。远档将十座塔的石质尖顶和金属细尖合为同高轮廓，缩减向内的倒角。远档两侧坡面共用斜脊。为了避开塔窗，斜脊起点沿主脊从局部 Y ±19.59 移到 ±21.145 米，仍在横向山墙的投影内。近档烟囱帽顶 31.27 米，中远档省去帽上的小件，顶高 31.17 米。各档悬空组由 324 / 294 / 227 降到零，同向重面中心可见数由 26 / 30 / 0 降到零。外壳保留开边和近中档相接构件的共边。
- **切档**　主体 57,112 / 24,800 / 500 个三角形。16 视角可见窗交并比近中档 95.43% → 95.28%，中远档 74.50% → 88.77%。按二倍和四倍方框缩小后中远档为 84.43% 和 80.94%。按[官方指南](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)的 BaseColor 透明通道，使用半值阈值近似裁切，[24 视角主体投影](details/masked/CobbLectureHall.json)轮廓交并比 98.69% → 98.93%，中远档深度突变超过 1 米的平均投影 34.44 → 30.94 平方米。五条贴地线的最大变化宽度从 2.98 米降到 0.91 米，最高一条仍有回退。把窗和透明面都算作实心的 12 视角测试则从 23.34 增至 44.68 平方米。远档 360 像素测试中背面先于正面超过 2 毫米的平均投影约 1.67 平方米。编辑器内须复看远档贴图裁切、塔窗边缘与背剔。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [CobbLectureHall](records/CobbLectureHall.json) · [地面](details/CobbLectureHall-grade.json) | 1668 → 500 | 1035 | 23.34 → 44.68 | 6.14 → 4.86 | [朝向主庭院](views/CobbLectureHall-main.webp) · [西向](views/CobbLectureHall-west.webp) · [入口](views/CobbLectureHall-entry.webp) · [台阶](views/CobbLectureHall-steps.webp) · [塔楼](views/CobbLectureHall-tower.webp) · [屋面](views/CobbLectureHall-roof.webp) · [北向](views/CobbLectureHall-north.webp) · [小山墙窗](views/CobbLectureHall-lights.webp) · [层间石带](views/CobbLectureHall-end.webp) |

## 重建和回读

本次增量基于提交 `1eb6e1ca894159c9124ed3bd5a8c0ed0a4d07ad6`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/cobb_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/CobbLectureHall
cmp work/masked/Chicago/CobbLectureHall.json details/masked/CobbLectureHall.json
python tools/approach.py work work/street
cmp work/street/Chicago/CobbLectureHall.json details/approach/CobbLectureHall.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/CobbLectureHall.json details/low.json
```

在平地和斜坡从正门沿四级踏步走到门下，复查碰撞、门槛及门板的深度变化。昼夜从院内向两翼和街侧拉远再拉近，检查小山墙上下窗、塔窗边缘、屋面交叉口、尖饰和烟囱。单独核对透明裁切、背剔和斜视闪烁，保存测试存档后重新加载。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
