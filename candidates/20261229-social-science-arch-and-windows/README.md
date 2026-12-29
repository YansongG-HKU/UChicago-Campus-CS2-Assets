# Social Science Research Building 北门、屋顶和窗面

以[窗面切换试件](../20261227-window-transition-trials/)为比较对象。替换 6 个 FBX，重烘 5 张远档 1024 贴图。沿用设置与相对 PNG 路径。实际回导前后两套 FBX，[十个视角、58 帧](views.md)复渲一致。ZIP 包含三档、贴图和设置，不含研究用证据。

| 读回结果 | 旧版 | 候选 |
|---|---:|---:|
| 主体三角面，近 / 中 / 远 | 84,044 / 14,672 / 497 | 89,444 / 18,952 / 496 |
| 远档另计窗面 / 含窗合计 | 428 / 925 | 430 / 926 |
| 单栋 ZIP 字节 | 7,670,239 | 6,728,063 |
| 远档最高点 m | 30.90 | 31.00 |
| 主体悬离组，1 mm 接触容差 | 561 / 213 / 7 | 0 / 0 / 0 |
| 同向共面交集，回导后 | 560 / 436 / 2 | 0 / 0 / 0 |
| 中远档 17 向最小 / 平均轮廓 IoU | 0.977043 / 0.988375 | 0.977721 / 0.991354 |
| 中远档屋顶高差超过 1 m 的投影 m² | 16.72 | 4.03 |
| 远档主体 UV 相交对 / 采样背面像素 | 53,726 / 484 | 0 / 0 |

## 核对内容

- [芝大档案北入口](https://photoarchive.lib.uchicago.edu/db.xqy?one=apf2-07467.xml)及[院系施工说明](https://socialsciences.uchicago.edu/news/upcoming-renovation-social-science-research-building)用于核对地点与时期。档案无精确标高，未确认施工后的实时外观。根据存留的拱脚、门柱、两个檐口和窗边复接构件，未把新增尺寸视作历史测绘。
- 北门保留通道。补齐山墙和拱脚回折，按近档烟囱顶定位远档。每档[入口顶面 60,480 点、拱脚 16,692 点、平台 58,017 点、顶盖 10,197 点](portal.json)在 0.5 mm 容差内。原入口顶面与拱脚均超限，原远档顶盖全部超限。保留局部 0.18 m 平台。
- 近中档补齐 88 处直窗、12 处拱窗和 24 处折角窗回边。就位窗台、窗饰、线脚和老虎窗饰带。只裁去实体墙内的窗片角部。每档原穿入 2,340 个采样点，现为零。其余 127,285 点全部保留，UV 最大变化 0.000000044。各档 6 条穿窗边均变成边界接触。远档 UV 三角集合与近档相同，顺序不同。共 110,182 面经过单精度和半精度检查，未检出翻转、退化或微小面。
- [160 像素同镜对比](measures/SocialSciencesResearch-projection.json)十个机位的中远档平均绝对色差都降低，北门从 19.88 降至 11.56。远档保留简化窗，窗棂仍会消失。最差视角深度差 P90 仍为 0.4002 m。裁剪相交面后主体边界边从 826 / 826 / 147 变为 2,123 / 1,911 / 144，仍有内部反向接触。采样与几何检查不能证明全封闭，需重点复查低角度、背面剔除和窗面夜景。

## 重建和复测

Linux x86_64、Blender 4.3.2 含 io_scene_fbx、g++、[依赖版本](requirements.txt)。在本目录中运行。FULL 指向已核过 SHA-256 的 [12 月 27 日完整候选](../20261227-chicago-windows-and-vertex-frames/)实物根目录，下一层为 Chicago。WORK 是未创建的工作目录。前版本选择见 [previous.json](previous.json)，前后版本都从 FULL 独立重建。请勿按日期反复叠加差量。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python additional.py "$WORK" "$T"
python rebuild.py "$WORK" "$T"
python social_measure.py "$WORK" "$T"
```

分别验证[归档和 FBX 回导](readback.json)、[几何与同镜图](measures/)、[主体远档 UV、窗面及背面](addendum.json)和[几何生成与贴图](operations/)。无图模式可省略 --render。复现文件与 RGB 摘要需相同版本、渲染设备和浮点环境。测量使用局部米制坐标，不能代替场地实测。按 [Paradox 建筑流程](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)分别列主体和含附层的三角面数。尚需在获准的 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 中查看比例、地形贴合、昼夜、玻璃、切档、碰撞及存档重载。三校实机 0/153。
