# Jones Laboratory 入口、山墙和烟道

基于本栋的 [12 月 27 日窗面候选](../20261227-window-transition-trials/)。本次差量含六个真实 FBX 和五张远档贴图的变更，详见[逐文件 SHA-256](patches/manifest.json)。保持导入设置和主材质命名。独立重建后 Blender 原生回导，46 张同镜 Cycles 图重现。[九个机位](views.md)按近、中、远档对比。这里的高度均相对模型原点。

| 项目 | 原档 | 本候选 |
|---|---:|---:|
| 主体三角面（近/中/远） | 24,378 / 6,966 / 401 | 24,892 / 7,868 / 176 |
| 窗面（近/中/远） | 331 / 331 / 341 | 323 / 323 / 323 |
| 远档合计 | 742 | 499 |
| 远档最高点 | 25.00 m | 25.14 m |
| 单栋 ZIP 字节 | 3,483,914 | 3,138,039 |
| 中远档 17 向最小轮廓 IoU | 0.958724 | 0.978938 |
| 屋面高差超过 1 m 的主体投影面积 | 2.573 m² | 0.987 m² |
| 接地缺失超过 1 m 的投影面积 | 0.356 m² | 0 |
| 最差视角的深度差 P90 | 0.2168 m | 0.2835 m |

- 将旧斜门廊重叠的台阶实体合成连续台面，保留近、中档踏步和 1.6 m 平台。远档以两条斜面代替踏步。对台面上方 0.9 mm 处逐点向下测量，35,847 个位置中偏差大于 0.5 mm 或未击中的近/中/远档数为 2 / 0 / 0，原远档为 35,847。近档两点原本就在窗台交界，最大 0.628 mm。另列从高处投射时先遇到栏杆等构件的点。三根烟道各 1,739 点，三档均命中且高差在 0.5 mm 内，见 [entry.json](entry.json)。
- 将斜墙截断的窗与窗框对正。四个原窗完全位于墙后，用旧窗对修改前后主体分别复测，每个三角面 300 个位置、96 个方位、14 个仰角，均没有外露命中。仅移除这四扇和被封住的框。修正四组拱窗侧面绕序，最终三档主体同向共边错误均为零。窗面 UV 三档同域，主体边穿入窗内的数量由 13 / 13 / 0 降到零。[33,905 个三角面的精度检查](precision.json)覆盖单精度和半精度。
- 依照现有扶手端点及接头补五段简直支撑，沿两盏灯的轴线补 90 mm 方形挂件。另从模型已有外缘补三处山墙侧壁。这些尺寸由模型连接关系推得。[校方档案](https://photoarchive.lib.uchicago.edu/db.xqy?one=apf2-04601.xml)和[院系主页](https://cam.uchicago.edu/)仅供入口形态参考，无法证实支架细部尺寸或现场标高。
- [光栅对照](measures/JonesLaboratory-projection.json)中九个视角的 160 像素中远档色差均下降，入口 MAE 24.72 → 12.56。注意深度 P90 退步，近中档仍有极小同面交集，远档有八处反向接触，远景纹理无法保留所有栏杆与凹凸。需实机查看昼夜、斜坡、台阶和窗光。尚未通过游戏验收。

## 重建和复测

Linux x86_64、Blender 4.3.2 含 io_scene_fbx、g++、[依赖版本](requirements.txt)。在本目录中运行。FULL 指向已核过 SHA-256 的 [12 月 27 日完整候选](../20261227-chicago-windows-and-vertex-frames/)实物根目录，下一层为 Chicago。WORK 是未创建的工作目录。前版本选择见 [previous.json](previous.json)，前后版本都从 FULL 独立重建。请勿按日期反复叠加差量。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python additional.py "$WORK" "$T"
python rebuild.py "$WORK" "$T"
python j_measure.py "$WORK" "$T"
```

分别验证[归档和 FBX 回导](readback.json)、[几何与同镜图](measures/)、[主体远档 UV、窗面及背面](addendum.json)和[几何生成与贴图](operations/)。无图模式可省略 --render。复现文件与 RGB 摘要需相同版本、渲染设备和浮点环境。测量使用局部米制坐标，不能代替场地实测。按 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)分别列主体和含附层的三角面数。尚需在获准的 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 中查看比例、地形贴合、昼夜、玻璃、切档、碰撞及存档重载。三校实机 0/153。
