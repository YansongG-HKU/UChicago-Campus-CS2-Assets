# Mansueto Library 连廊、玻璃和穹顶

从 [12 月 27 日候选](../20261227-chicago-windows-and-vertex-frames/)直接重建。变更五个 FBX 和三张远档 PNG，逐文件摘要见 [manifest](patches/manifest.json)。设置、单位和其余纹理不变。已对前后两套实际导入目录分别进行 Blender 原生回导，[九个机位、42 帧](views.md)复渲 RGB 一致。近、中档的玻璃按独立层保留，远档材质烘焙在主体上。

| 实测 | 旧版 | 候选 |
|---|---:|---:|
| 主体三角面（近 / 中 / 远）| 76,380 / 6,020 / 500 | 76,629 / 6,321 / 500 |
| 玻璃三角面（近 / 中） | 9,192 / 3,264 | 9,332 / 3,404 |
| 模型最高点 m（近 / 中 / 远） | 10.7605 / 10.680 / 10.668 | 10.7605 / 10.7605 / 10.7605 |
| 完整单栋 ZIP 字节 | 3,743,930 | 3,795,494 |
| 中远档 17 向最低 / 平均轮廓 IoU | 0.988037 / 0.994135 | 0.991856 / 0.994556 |
| 中远档最差视角深度差 P90 | 0.2495 m | 0.2482 m |
| 远档主体 UV 相交对 / 同向共面交集 / 采样背面像素 | 12,247 / 22 / 938 | 0 / 0 / 0 |
| 含玻璃的悬离组数，1 mm 接触容差（近 / 中 / 远）| 151 / 44 / 0 | 0 / 0 / 0 |

## 依据与实测范围

[芝大学图书馆](https://www.lib.uchicago.edu/mansueto/tech/dome/)、[项目图纸索引](https://www.lib.uchicago.edu/mansueto/history/drawings/)及[设计方](https://jahn.studio/work/joe-and-rika-mansueto-library/)用于核对钢管网架、玻璃穹顶与玻璃连廊关系。接头、托板和收边的精确尺寸没有独立测绘。按原有玻璃坡度、门柱和边框连接，保留穹顶主体曲面，用近档中心顶件定位中、远档。三张 1024 远档贴图从现有钢件、玻璃重采样，顶件为简化形体。

- 依据[回导后的射线复测](junction.json)，连廊接头上方每档 147,561 点，以原屋面和玻璃坡面中较高者为基准。偏低超过 10 cm 的点从 138,630 / 137,562 / 85,143 降至零。偏高超过 20 cm 的点仍为零。两边接头各 26,428 点、侧墙各 163,566 点、端门 93,248 点、六个斜向测区及底部 42,039 点均未检出超限漏点。底面只核对本地零平面。
- 补齐侧面分格、门框间空档和连廊上缘。近档两只拉手的四个接头各 256 点，平均间隔由 19.001 mm 降到约 0.002 mm。另就位中档 16 处玻璃边、近中档各 11 处分隔玻璃，接回座椅背和隔断脚等构件。三张悬空桌以已有桌端 160 mm 厚度补简化支板。单看主体仍有两组拉手，接在玻璃层上。
- [160 像素同镜色差](measures/MansuetoLibrary-projection.json)中接头正面 MAE 从 22.37 降至 13.53，侧面从 23.31 降至 14.70。南侧和俯视分别增加 0.0013、0.0297。中远档屋面高差超过 1 m 的投影从零增至 0.02 m²，两个样点靠近连廊上缘立柱。远档仍有 14 条边界边。近中档框架和玻璃交叉边仍有 38,971 / 2,251 条，中档有一处微小同向共面交集。实体相接无法证明玻璃着色正确，尤其要复核斜视、夜景和门端。
- [96,186 面](precision.json)单精度与半精度未发现 UV 零面积、微小面或翻转。此结论限于指定版本的离线读回。资料没有给出场地基准和玻璃实测厚度，不能据此签收。

## 重建和复测

Linux x86_64、Blender 4.3.2 含 io_scene_fbx、g++、[依赖版本](requirements.txt)。在本目录中运行。FULL 指向已核过 SHA-256 的 [12 月 27 日完整候选](../20261227-chicago-windows-and-vertex-frames/)实物根目录，下一层为 Chicago。WORK 是未创建的工作目录。前版本选择见 [previous.json](previous.json)，前后版本都从 FULL 独立重建。请勿按日期反复叠加差量。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python additional.py "$WORK" "$T"
python rebuild.py "$WORK" "$T"
python m_check.py "$WORK" "$T"
```

分别验证[归档和 FBX 回导](readback.json)、[几何与同镜图](measures/)、[主体远档 UV、窗面及背面](addendum.json)和[几何生成与贴图](operations/)。无图模式可省略 --render。复现文件与 RGB 摘要需相同版本、渲染设备和浮点环境。测量使用局部米制坐标，不能代替场地实测。按 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)分别列主体和含附层的三角面数。尚需在获准的 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 中查看比例、地形贴合、昼夜、玻璃、切档、碰撞及存档重载。三校实机 0/153。
