# 芝加哥大学 · 塔楼四栋与两侧长檐

本批覆盖 4 个导入单元。差量重建后，Blender 4.3.2 回读 24 份 FBX，使用 15 组同镜图复核。远档主体合计 3,117 → 1,986 三角，独立 ZIP 合计 21.51 → 22.00 MB。按十进制计，本校完整候选 88 个导入单元中，最大单包 24.79 MB。单包只含导入文件，不重复装入脚本、对照图、历史版本或源项目。

## 四栋组合与接地复测

沿用[原组合的导出边界](../20261120-completion/evidence/TowerGroup-packages-final.json)和[交界测点](../20261120-closeout)。本轮从草稿实际导出物读回，四栋各自保留坐标、单位、settings、相对 PNG 路径与原有拼合方式。改动依据为现有网格、测点与连通关系。没有新增地形测量，也未取得能确认石雕、塔顶及钟室绝对标高的施工图。

- **Mitchell Tower** 四面的中央壁柱均延伸到地面，遮住墙内已有的门窗。四面都收短到 18.768 米的上方石带，处理角部扶壁和尖顶支承。沿 +X 和 +Y 的两面每档各检查门心 11,297 点与上窗 6,161 点。旧版这些点前方都有超过 10 厘米的遮挡，改后为 0。门扇仍然存在，碰撞和通行须进编辑器另查。
- **Hutchinson Commons** 原近中档檐口在 14.80 米，端部未搭上墙顶。沿原坡向外增加 0.282 米，降低 0.208 米，保留 20 米主脊。两侧各取一条距墙内缘很近的长带，按 1 厘米间隔从上向下检查。旧近中档每档 174,048 处无屋面，修订后三档每档全部接到坡面。远档增加横竖分格、壁柱和烟囱。
- **Mandel Hall** 调整拱券、山墙、檐线与扶壁。与俱乐部接合处，最初混合档位复测发现约 0.1393 平方米同向面，出现在俱乐部远档配音乐厅近档或中档时。扶壁背部向本楼墙内延伸 16 毫米，保持外轮廓。
- **Reynolds Clubhouse** 修正东侧腰线、入口台基及六处老虎窗屋脊后端，在现有坡面内收口。远档保留十个带侧面与顶面的石垛，入口下缘止于原西墙。女儿墙和窗格仍有简化。

[四栋实测和文件散列](details/ensemble.json)包含三条接缝。逐缝穷举两栋的 3×3 档位，每种组合每缝 20 点，共 540 个检查位置，零处两侧均未命中。在名义接合面上按法向分组，同向覆盖面积为零，反向贴合单列。历史点 (13.7075, −4, 2) 周围按四向 7×7 取样，每档 196 条，三档 588 条全部先命中正面。横移 ±1 毫米再测亦然。原近档 7 条切到体块棱线的背向首命中对微小横移敏感，不能据此判断有 7 处破洞。远档从西面接近时扶壁成为前景，局部首命中位置相对旧版最多前移 7.432 米。该变化接近近中档的遮挡关系。

三档每档沿四栋名义墙脚作 17,420 条水平射线。+2.5 和 +65 厘米均全部命中，−2.5 厘米均未命中。另作[十六向外轮廓检查](details/approach)。入口、墙厚与凸出的装饰使外缘仍有差异，尤其是俱乐部。大面积底面差异主要是近中档墙壳内侧空腔与远档封底的区别，不能由此整体下移。屋面或基座的本地高程不含游戏地形。

## 窗面、材质与代价

近中档先核实 48 厘米的短回边被 70 厘米的完整回边覆盖，再清理重复部分。门窗两侧的收边到达窗层背后。窗位对应的 UV 保持一致，部分远档窗仍按老版向墙外移动约 0.498 米以贴合简化的墙面，切换时的视差仍要实机看。独立窗层只在局部共面图块调整内部三角剖分，未改窗周界和角点 UV。四栋在模拟半精度下的零面积 UV 三角面由 1,663 个降至 0。该测试模拟一种精度风险，原始浮点 UV 无此退化。通用主体图集复用、被遮蔽的结构相交与 UV 零面积分开报告。

[带透明度的 24 方向投影](details/masked)按底色透明度 0.5 截断，统计中远档主体。大食堂和音乐厅的平均投影重合率从 94.48% 和 95.12% 提至 98.97% 和 99.07%。俱乐部约 98.78%。塔楼从 98.87% 到 98.55%，沿相机方向深度差超过 1 米的投影面积从 6.75 增到 8.81 平方米。与修正后的同一中档比较，旧远档该项为 21.40 平方米。塔冠、细窄花饰和玻璃显色还需人工判定。

[接合判定](details/links)按 1 毫米分组，[可见同向共面筛查](details/facing)按交集中心取多方向射线。四栋三档均未发现分离组或外露的同向重叠中心。近中档内部仍有被遮住的同向交叠。远档[三角平面检查](details/planes)同向、反向重叠均为 0。大食堂远档压顶在方位 90°、仰角 8° 的共用画幅上出现 1 个背向像素，1024 与 2048 分辨率未复现。单栋 2941 分辨率有一处切边，围绕该点再投 14,641 条射线仅中心一条背向，均无漏空。[抽查结果](details/high-check.json)保留这处边界。

## 分项证据

[统计表](assets.csv)含三档主体、附加层合计、原始字节数、压缩包摘要与轮廓投影。核验记录还列出逐文件摘要、单位、PNG 引用、着色法线、浮点 UV 与半精度敏感区。表中高差面积取中档和远档共同覆盖处，统计顶面高差大于 1 米的平面投影。此通用检查按几何计算，不扣除透明像素。轮廓检查包含 17 个视角。同镜图用固定色标记独立窗层、玻璃和其他特殊表面。

地面记录在同一栋建筑的局部米制坐标中，核对主体上下表面和 −0.125、0.025、0.35、1.25 米四个高度的切线。线长包含内侧面和重合线，面积包含架空层与檐口。局部切档偏差不能直接换算为实景海拔误差，也不能单凭最低点判断悬浮或穿地。

| 资产和证据 | 远档主体三角 | 远档全层三角 | 高差面积 m² | ZIP MB | 同镜 |
|---|---:|---:|---:|---:|---|
| [MitchellTower](records/MitchellTower.json) · [地面](details/MitchellTower-grade.json) | 1904 → 494 | 551 | 6.02 → 4.95 | 5.64 → 5.56 | [塔身](views/MitchellTower-elevation.webp) · [塔顶](views/MitchellTower-canopy.webp) · [入口](views/MitchellTower-entry.webp) · [四栋组合](views/MitchellTower-group.webp) · [北向](views/MitchellTower-north.webp) · [混合切档](views/MitchellTower-mixed.webp) |
| [HutchinsonCommons](records/HutchinsonCommons.json) · [地面](details/HutchinsonCommons-grade.json) | 232 → 496 | 786 | 10.28 → 9.39 | 5.42 → 5.69 | [全貌](views/HutchinsonCommons-outside.webp) · [屋面](views/HutchinsonCommons-roof.webp) · [窗洞](views/HutchinsonCommons-jamb.webp) |
| [MandelHall](records/MandelHall.json) · [地面](details/MandelHall-grade.json) | 489 → 500 | 786 | 9.92 → 9.54 | 6.15 → 6.28 | [全貌](views/MandelHall-outside.webp) · [入口](views/MandelHall-entry.webp) · [南向](views/MandelHall-south.webp) |
| [ReynoldsClubhouse](records/ReynoldsClubhouse.json) · [地面](details/ReynoldsClubhouse-grade.json) | 492 → 496 | 534 | 4.06 → 0.5 | 4.30 → 4.46 | [全貌](views/ReynoldsClubhouse-outside.webp) · [老虎窗](views/ReynoldsClubhouse-dormer.webp) · [门廊](views/ReynoldsClubhouse-porch.webp) |

## 重建和回读

本次增量基于提交 `bfd3425886b39b60995e511ed202050e9ff99331`。先按[屋面参考版](../20261226-roof-reference)说明在独立路径还原 `work/ref`，保留原目录。下列命令从当前候选目录执行，脚本按[层次表](layers.json)自动重放全部前置差量，输出目录必须尚未创建。三校分开重建，芝大独立住宅与食堂的组合场景不混入独立单元。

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
python tools/mitchell_check.py prior work work/ensemble.json
cmp work/ensemble.json details/ensemble.json
python tools/masked_lod.py prior work work/masked Chicago/HutchinsonCommons Chicago/ReynoldsClubhouse Chicago/MandelHall Chicago/MitchellTower
cmp work/masked/Chicago/HutchinsonCommons.json details/masked/HutchinsonCommons.json
cmp work/masked/Chicago/ReynoldsClubhouse.json details/masked/ReynoldsClubhouse.json
cmp work/masked/Chicago/MandelHall.json details/masked/MandelHall.json
cmp work/masked/Chicago/MitchellTower.json details/masked/MitchellTower.json
python tools/approach.py work work/street '(MitchellTower|HutchinsonCommons|MandelHall|ReynoldsClubhouse)$'
for name in MitchellTower HutchinsonCommons MandelHall ReynoldsClubhouse; do cmp "work/street/Chicago/$name.json" "details/approach/$name.json"; done
python tools/eave_recheck.py work work/high-check.json
cmp work/high-check.json details/high-check.json
```

交付补丁由逐件 SHA-256 锁定，合计 58 个，约 6.71 MB。FBX 数据按原压缩数组的异或差值或以原数组为字典的 Zstandard 帧存储，保留较小者。解码后逐字节验证。原始导出文件、草稿中间操作与本次交付分别见[文件清单](index.json)、[处理记录](details/operations)和[重建清单](patches/manifest.json)。代码还使用 Blender 自带的 io_scene_fbx 解析器。对照图用真实 FBX 配原色和法线，窗层采用固定色，不能代表游戏反射和夜间室内。

## 验收边界

2026-12-27 查阅 [Paradox 建筑资产流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)和[导入指引](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)。本项目用 500 个三角面筛查远档主体开销，分别核算独立窗层和玻璃。缩减三角面后，仍需检查真实设备上的材质、反射、采样与切换距离。离线首检累计为三校 119 个独立资产，另计宾大 Quad 34 段。编辑器及游戏仍为 0/153。

后续在获准的独立 CS2 环境逐项导入。按文件 SHA 记录版本、导入警告、平地和坡地的落地、入口碰撞、昼夜窗面、玻璃、各距离切档与保存重载。待实机和标注疑项关闭后再评估合并，当前保持草稿。
