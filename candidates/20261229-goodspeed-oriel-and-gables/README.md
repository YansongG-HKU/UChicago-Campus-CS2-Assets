# Goodspeed Hall 西凸窗、山墙与烟囱

基于同楼近中档的轮廓和背衬校正远档。原版和本次候选均从原始文件复建，另一路由前版重新切面、烘焙、压缩并回导。10 个更改成员的 SHA-256 均吻合。[试导入 ZIP](sizes.json) 从 12,526,321 减至 11,703,893 字节。原近中档共用 BaseColor 无损减小 463,987 字节。无新增纹理层，settings 未变。

| 位置 | 主体三角面 | 窗面 | 局部最高点 m | 1 mm 内未接回主体的架空组 | 边穿入窗内超过 0.1 mm |
|---|---:|---:|---:|---:|---:|
| 近档 | 25,439 → 24,881 | 234 → 228 | 23.735 → 23.735 | 191 → 0 | 198 → 0 |
| 中档 | 11,327 → 10,943 | 234 → 228 | 23.730 → 23.735 | 141 → 0 | 92 → 0 |
| 远档 | 428 → 268 | 228 → 228 | 23.600 → 23.735 | 14 → 0 | 0 → 0 |

## 局部问题与验证结果

* **G1 近中档西窗已复验。** 在 x 约 −7.41 至 −6.66、y 约 4.216 至 6.916 米的凸窗处缩回穿出的平墙饰件，校准九根横梃后缘。侧框后接 18 毫米至背衬，逐档核了 36 个角和 z=8 米的六个中间剖分点。仅在接回侧框后，才去掉封在内部的三间窗面和内块。对每档旧窗层 72–77 号面各取 528 点，144 方位 × 14 仰角，仅以保留的不透明墙体作遮挡，未发现通向外部的射线。[切面与遮挡记录](operations/oriel/)
* **G2 檐线、镶板和顶盖已复验。** 修正窗侧深度、门环搭接和斜饰带，烟道处留出镶嵌环。远档恢复十个山墙、两处脊端及折面凸窗，烟囱移回 y≈6.831 米。99 扇远窗仅调整进深，最大位移 57.001 毫米，保留 UV 和法线。三档窗层的 UV 三角形集合一致。远档 912 个窗面样点均在背后 5 厘米内命中主体。[实际截面](operations/west-bay/sections.json)
* **G3 远档开口与重叠已复验。** 主体含窗层共 496 面。按中档重投 1024 像素见方的五通道图组，每纹素 4×4 采样。远档主体的开边 259 → 0，同向共面重合 10 → 0。原远档含共享 UV，新图集在单精度和模拟半精度下均无面积超过 1e−9 的 UV 叠对。[三档数据](measures/GoodspeedHall-detail.json)

## 切档与保留项

[17 个方向](measures/GoodspeedHall-transition.json)的中远档平均轮廓 IoU 从 0.987253 升至 0.989003，最差视角从 0.961675 略降至 0.961414。屋顶相差逾 1 米的共同投影面积 2.083 → 0.503 平方米，底部同类差值在一档低于 35 厘米的范围内为 0.827 → 0。11 个机位共 [54 张同镜图](views.md)，RGB 逐值核对。画面按线性光缩至 160 像素宽，[中远档平均绝对色差](measures/GoodspeedHall-projection.json)的正面为 6.08 → 2.99，西面 5.65 → 2.85，满量程 255。

[逆向探针](openings.json)仍有 9、29、0 条窗边触及主体。正向探针均落在窗框边界 0.0034 毫米以内。近中档仍有开边和多面共边。108 个不透明主体视角中，远档背向首命中像素从 2 变为 4。对新三档候选面另做 64 方位 × 14 仰角 × 每面 120 个点的局部射线复核，背面没有确认外露。栅格和射线的差异、简化窗框后增加的可见窗面积仍留作引擎复测。

## 重建和复测

Linux x86_64、Blender 4.3.2 含 io_scene_fbx、g++、[依赖版本](requirements.txt)。在本目录中运行。FULL 指向已核过 SHA-256 的 [12 月 27 日完整候选](../20261227-chicago-windows-and-vertex-frames/)实物根目录，下一层为 Chicago。WORK 是未创建的工作目录。前版本选择见 [previous.json](previous.json)，前后版本都从 FULL 独立重建。请勿按日期反复叠加差量。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python additional.py "$WORK" "$T"
python rebuild.py "$WORK" "$T"
```

分别验证[归档和 FBX 回导](readback.json)、[几何与同镜图](measures/)、[主体远档 UV、窗面及背面](addendum.json)和[几何生成与贴图](operations/)。无图模式可省略 --render。复现文件与 RGB 摘要需相同版本、渲染设备和浮点环境。测量使用局部米制坐标，不能代替场地实测。按 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)分别列主体和含附层的三角面数。尚需在获准的 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 中查看比例、地形贴合、昼夜、玻璃、切档、碰撞及存档重载。三校实机 0/153。

本楼另运行 `python good_check.py "$WORK" "$T"` 复核近、中、远档的贴窗位置与局部可见性。
