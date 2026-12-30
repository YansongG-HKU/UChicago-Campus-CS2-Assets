# D’Angelo 法律图书馆折面端梃

[前版](../20261229-law-library-and-hall/)的远档屋面为 21.30 米，未表现超出屋缘的竖梃。近中档顶高为 21.47 米。此次只改远档主体和四个远档 PNG，窗层、近中档、门、踏步、檐底与 settings 保持原文件。变更由差量与独立脚本两条路径复建并用 Blender 回导。五个变动文件的 SHA-256 吻合。

| 复验项 | 前版 | 候选 |
|---|---:|---:|
| 近 / 中 / 远主体三角面 | 11,774 / 3,110 / 486 | 11,774 / 3,110 / 500 |
| 远档含 1,010 面窗层 | 1,496 | 1,510 |
| x 方向最大外伸，米 | ±21.45 | ±21.69 |
| 远档最高点，米 | 21.30 | 21.47 |
| 中远档最小 / 平均轮廓 IoU | 0.990083 / 0.995098 | 0.993246 / 0.996761 |
| 导入 ZIP，字节 | 760,308 | 753,875 |

* **D1 两侧转角已复验。** [中档实物截面](operations/blades/DAngeloLawLibrary.json)位于 x≈±21.55、y≈−6.05 米。恢复两个决定外轮廓的金属端梃，保留 80 毫米外边、280 毫米进深、4.496 米下端和 21.47 米上端。内侧收成三角截面，新增 16 面。其余 33 条细梃仍由远档贴图表达。未抬高整片屋面。
* **D2 地脚和贴图已复验。** y=−19 米处，原远档 0、4、8、9 号面平接，合并为两面并核对面积。保留基座石材与上部颜色的分界。端梃五通道采自原中档均色区。远档 UV 单精度和模拟半精度均无大于 1e−9 的叠对，三档窗层保留各自原文件。远档与近档的窗 UV 按顺序逐值相同。主体加窗层面数保留预算提示。
* **已知边界。** [三档结构](measures/DAngeloLawLibrary-detail.json)在 1 毫米下未检出独立架空组。源 FBX 未见面积逾 1 平方毫米的同向共面叠对。Blender 回导后近中档各有两处，最大 1.069 平方毫米以内。远档同阈值无命中，108 个不透明视角背向首命中为零。窗边向主体的两个原命中在地层侧翼，保持不变。
* [6 个机位、18 帧](views.md)逐帧核对。按 160 像素宽度的中远档平均绝对色差，[上端](measures/DAngeloLawLibrary-projection.json)从 6.66 降至 4.87，下端从 6.58 降至 4.38，地脚局部从 0.13 上升到 0.39，满量程 255。此处仍能分辨截面简化和贴图重采样。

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
