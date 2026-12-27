# 三处远档窗面 · 独立试件

**本组不改变现行候选清单。** 只替换三份 `_LOD2_Win.fbx`。基于[芝大草稿 2d4eecc](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/2d4eeccf32b8a6d43e3f8fc40a89a7bd4b335f6c/candidates/20261227-chicago-windows-and-vertex-frames)。后续若已有完整候选包含同一处理，请以该版为准，勿再叠加。请先核对 `patches/manifest.json`。

本组用二进制 FBX 解析器检查输出文件，按仓库差量格式重放并逐字节比较。原档 18 份 FBX 对应已记录的 Blender 4.3.2 回读。本次更改的三份文件**尚未跑 Blender 与原生 Python 解码链**，下方给出复验流程。CS2 Editor 及游戏仍为 0 / 153。禁止把试件当作导入合格记录。

| 对照图 | 远档主体 | 远档窗层 | 远档全层 | 窗层字节 | 原独立 ZIP → 试件估算 MB |
|---|---:|---:|---:|---:|---:|
| [Taft House](views/TaftHouse.svg) | 481 | 280 → 226 | 761 → 707 | 21,372 → 16,940 | 1.299 → 1.294 |
| [Jones Laboratory](views/JonesLaboratory.svg) | 401 | 532 → 341 | 933 → 742 | 34,540 → 22,876 | 3.495 → 3.484 |
| [Social Science Research Building](views/SocialSciencesResearch.svg) | 497 | 458 → 428 | 955 → 925 | 28,668 → 23,996 | 7.675 → 7.670 |

单件只含实际导入文件。MB 按百万字节计。估值用原 ZIP 实测大小加上同名成员 DEFLATE 6 的长度差，独立 ZIP 仍须重建。三栋主体均不超过 500 面，计入窗层后三栋都超过 500 面。依照 [CS2 建筑管线](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)保留远窗房间映射，分别列出两种计数，暂不声称全层预算已达标。

## 观察和修改

- [Taft](measurements/TaftHouse.json) 屋顶窗下缘原有一片沿屋面倾斜的窗层，近、中档实际是竖窗受屋面遮挡。恢复本地 Y = 17.145 m 的竖窗，保留坡屋面遮挡。两视角远档与中档可见窗区的交并比分别由 65.85% 和 55.99% 变为 100%。两组结果也按当前远档底色透明通道的 0.5 阈值复核。加密取样时，窗后间隔小于等于 1 mm 的站点由 12 个变为 0 个。
- [Jones](measurements/JonesLaboratory.json) 部分窗面曾沿斜墙折出。试验先把窗面压平，发现窗角会进墙，因此弃用该方案。最终用近档原三角的线性映射裁掉 4 处被斜墙挡住的边条，顶层保留上口。四处窗面沿 X 正向移 3 mm 避开交线。所裁窄条约 1.260 m²。[遮挡复核](measurements/JonesLaboratory-shadow.json)中，近、中档去往远档的密集取样各有 42 个未配对位置，均落在边条内且正向被遮挡。窄条另按每档 30 个方向、每向 1,680 条视线检查，均能遇到朝向视点的实体面。这些结果是离散检查，不能外推为任意角度均已通过。切档试验须特别核对上口和侧视斜墙。
- [社会科学研究楼](measurements/SocialSciencesResearch.json) 拱窗外沿的小片原来落后同扇窗约 120 mm，斜看出现细缝。将窗层按近档几何和 UV 连续放到 Y ≈ 11.813 m。161,784 个背墙测点的间隔约 18 至 138 mm，无漏接。中档窗框比远档细，倾斜视角仍能看出窗框简化。

## 范围与判断

- 共 1,270 → 995 个窗面，文件 84,580 → 63,812 字节。主体、原单位和变换、模型名称、近中档、贴图、共享与相对引用均保留。窗层单独使用已有的专用材质设置。FP16 模拟中，原 127 个零面积面和 3 个翻面均已消除。对 FP32 和 FP16 都复查了方向、5 × 5 格及面积大于 10⁻⁹ 的 UV 重叠。半精度属于压力测试。
- 同镜图为网格正交投影，顺序为中档、原远档和试件远档。按像素比较窗面与主体的深度，窗面须在前方超过 0.7 mm 才计可见。图中灰色按法线着色。底色镂空另列，未模拟游戏里的灯光和室内视差。数值采用原始局部米制坐标，Blender 世界变换会带来微米级差异。
- `measurements` 中的 `comparison` 使用相同重心网格。每面背墙 378 点，最近墙面与正面遮挡分开。窗层对应按每面 4 点和 66 点、法线夹角余弦大于 0.97、最大距离 2.1 m、UV 阈值 0.0001 分别查找。面积按面上样点均分，仅作诊断。未命中面积不等于实际裁去面积。存档的坐标与视角可供独立复测。
- `check_trial.py` 只复核 Blender 缓存、面数、几何、UV、单位、引用、ZIP 内容与体积，不能替代遮挡复查、编辑器试导或游戏体验。

## 复验

使用已有的 [完整基线重放流程](../20261227-chicago-windows-and-vertex-frames)，把所有更新至该版的芝大目录记为 `work/current`。下列命令在本目录运行，使用 Python 3.12、NumPy、zstandard、zlib 1.3.2、Pillow、Shapely 2 和 Blender 4.3.2。所有输出路径须为新目录。不要把本目录当作 ProjectFiles。

```sh
P=../20261227-chicago-windows-and-vertex-frames
python "$P/delta.py" apply work/current work/trial patches
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_trial.py work/trial work/cache work/zips
```

完成后仍需检查窗框和玻璃的日夜表现、远近切换、坡地、入口碰撞与保存重载。未经实机确认不合并。
