# 芝加哥大学 · Bartlett Hall 拱窗、采光顶和两侧台阶

本批覆盖 1 个导入单元。差量重建后，Blender 4.3.2 回读 9 份 FBX，使用 9 组同镜图复核。远档主体合计 2,009 → 500 三角，独立 ZIP 合计 8.33 → 7.06 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 窗尖、采光顶与两侧入口

[芝大 2002 年的修缮报道](https://chronicle.uchicago.edu/020110/bartlett.shtml)记录了大型采光顶和铅条玻璃窗的保留工作。以原模型的屋顶截面、石框和门槛为尺寸依据，未推断后续玻璃配色、施工用板厚或场地绝对高程。9 份 FBX 与 5 张远档贴图有改动。独立 ZIP 从 8,334,794 降到 7,062,958 字节。

- [拱顶与窗框](details/operations/geometry.json)北端 7 米宽的拱窗顶到 17.20 米，原先最后 40 厘米藏在檐底以上的山墙中。延续墙面和拱尖开口，在 Y 31.90 米恢复承托。东窗两侧止于八角塔转角。移除逐窗复制的背片。按近档实心连接体边界排除 18 组内部窗，给外侧石框、门板和装饰嵌件补接墙面，保留落水管。中档补回 16 组原近档低位格栅。屋脊两端各收进 12 毫米。三档毫米接触检查的悬空组从 328 / 230 / 99 变为 0 / 0 / 0，外露同向重叠中心从 4 / 4 / 0 变为 0 / 0 / 0。
- [台阶和扶壁](details/steps.json)两侧原踏面与门板之间有 28.5 厘米空隙，远档缺台阶。保留原四级高度 0.24、0.36、0.48、0.60 米和踏面前缘，向墙面延伸最高一级。每档共 31,080 个踏面点和 12,480 个扶壁底面点。南门廊两处门洞各测 3,818 点。三档的塔顶均到 23.20 米，四处内平台均为 22.20 米。
- [玻璃和 UV](details/steps.json)屋脊采光顶沿原坡度改为两片封边玻璃，每片法向厚度 18 毫米，表面退到横框下 8 毫米。每档上下表面各测 31,078 点。验证 95 / 47 / 47 道内部横框和相邻透光区。三档玻璃各 24 面。两组拱窗只改变三角剖分，原 UV 坐标保留，三个窗层各 559 面，逐角位置和 UV 对齐。模拟半精度定向面积风险共 6 处降为零。窗后 36,894 个测点每档均有支撑，距离约 33 至 87 毫米。
- [远档纹理](details/operations/project.json)主体 63,091 / 38,643 / 500 面。远档的 20 个扶壁保持 63 厘米的落地进深，向檐口简化为斜面。以 1024 像素图集投影窗花、低位格栅和塔顶开口，其中细格采用 9 个子样本，瓦面使用 49 个子样本。部分石框及塔冠在斜视时较薄。仍有内部交叠、开边和共边，单面背剔及贴图缩小时的闪烁要进编辑器确认。
- [24 视角中远档](details/masked/BartlettHall.json)按实际透明通道测量，轮廓交并比 98.26% → 98.79%，深度差超过 1 米的平均投影 30.09 → 18.01 平方米。[16 方向五个高度](details/steps.json)中远档跳变超过 1 米或单边缺失的平均投影宽度最高从 6.36 米降至 0.79 米以内。窗面交并比从 78.34% 提至 84.11%。按 2 倍、4 倍方框缩小贴图时约为 81.91%、78.44%。这是离线敏感性测试。无透明度的底面投影、外轮廓和背面射线仍单列，不能用透明多边形的实心遮挡量判定透光。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [BartlettHall](records/BartlettHall.json) · [地面](details/BartlettHall-grade.json) | 2009 → 500 | 1083 | 4.52 → 9.58 | 8.33 → 7.06 | [全貌](views/BartlettHall-main.webp) · [西面和北面](views/BartlettHall-gallery.webp) · [窗尖](views/BartlettHall-arch.webp) · [东向](views/BartlettHall-east.webp) · [八角塔](views/BartlettHall-turrets.webp) · [台阶](views/BartlettHall-steps.webp) · [南门廊](views/BartlettHall-portico.webp) · [采光顶](views/BartlettHall-ridge.webp) · [扶壁和窗框](views/BartlettHall-windows.webp) |

## 重建和回读

本次增量基于提交 `61b20078697071078120418b3403fba204308a4c`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/bart_check.py prior work work/steps.json
cmp work/steps.json details/steps.json
python tools/masked_lod.py prior work work/masked Chicago/BartlettHall
cmp work/masked/Chicago/BartlettHall.json details/masked/BartlettHall.json
python tools/approach.py work work/street
cmp work/street/Chicago/BartlettHall.json details/approach/BartlettHall.json
python tools/contact_views.py work work/low
cmp work/low/Chicago/BartlettHall.json details/low.json
```

### 编辑器复验

从重建目录单独导入 BartlettHall，保留相对 PNG 和原设置。平地和坡地复查台阶、门槛、门廊、塔脚和两翼扶壁。切换日夜，从三条斜线拉远，重点看透明边缘、北端窗尖、窗框、天窗反射和塔冠。检查启用背面剔除时的薄片、碰撞及存档重载。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
