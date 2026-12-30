# 芝大六件资产的法线与短边修复

[126 张同镜图](views.md) · [着色对比](lighting.json) · [原始面号与位移](creases.json) · [轮廓与边界](projection.json) · [三档记录](readback.json) · [变更前](previous.json) · [可还原差量](patches/)

原生 Blender 4.3.2 回导时，有 25 个三角面至少一个面角法线不满足单位长度检查，另有屋面等处出现共享点着色报警。只改 11 份主体，三档共 36 份 FBX 逐一重建。面角长度异常和受平均顶点法线影响的 1,072 个三角面报警均降到零。两种计数可重叠。对照 [硬边与短边处理清单](selection.json) 和 [全部成员摘要](index.json) 可定位到具体档次。所有 PNG、设置、窗面和玻璃均沿用前版。

## 处理及边界

只有列入清单的文件才做数值碎面修复。最短边小于 12 微米且面积小于 0.00005 m² 的三角面参与短边合并。邻接面统一落在覆盖面积最大的既有端点。保留硬边两侧各自的顶点编号关系、原面序及逐角 UV 和法线，重算发生位移处的切线。删除 156 个合边后退化的三角面，原始表面积合计 0.000328970 m²。其余 115 个相邻面有端点变化。FBX 最大位移 10.9566 微米，回导后为 11.6019 微米，原生面角法线最大变化 0.0100022°。Foster Hall 重点处理了与约 0.504 m² 屋面共用点的薄片。Classics 与 Alumni 的近中档也复查了旧面角问题。

每份变更主体以 25 个方向、672 像素方图对齐前后投影。59,435,421 个有效像素中无新增、无丢失，前后深度差超过 1 毫米的为零。按 10 与 100 微米两个虚拟焊接网格，在 FBX 及回导坐标检查边归属，两档计数均无恶化。采样未见破口，仍保留原有构件的开放接边。全部三档 FP32 与额外 FP16 模拟中 UV 面积不大于 10⁻⁹ 或转换翻面的三角面为零。总三角面 385,273 → 385,117。

## 大小与切档

六个 ZIP 合计 51,169,989 → 51,399,396 字节，增加 229,407 字节。按 [Paradox 建筑制作说明](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings) 分列远档主体及含附层的总面数。下表亮度差采用两个整体机位，线性光缩至 160 像素后取 8 位色域 RGB 平均绝对差，越小越接近。画面以固定色标记窗面。

| 资产 | 合并后删除 | 原有异常面角涉及的面 | 远档主体 / 含附层 | ZIP 字节 | 近中档差 | 中远档差 |
|---|---:|---:|---:|---:|---:|---:|
| [AlumniHouse](views.md#alumnihouse) | 1 | 1 | 271 / 471 | 1,337,701 → 1,351,299 | 2.1019 → 2.0905 | 6.3266 → 6.3031 |
| [ClassicsBuilding](views.md#classicsbuilding) | 16 | 2 | 500 / 727 | 16,169,970 → 16,209,154 | 0.5148 → 0.4237 | 5.7223 → 5.5552 |
| [FosterHall](views.md#fosterhall) | 14 | 0 | 500 / 2507 | 6,675,295 → 6,716,722 | 2.1041 → 2.0835 | 3.2486 → 3.1723 |
| [GatesBlakeHall](views.md#gatesblakehall) | 28 | 4 | 498 / 1016 | 13,920,848 → 13,922,067 | 0.8167 → 0.8167 | 1.5651 → 1.5651 |
| [SaiehHall](views.md#saiehhall) | 88 | 15 | 500 / 1090 | 12,391,832 → 12,526,797 | 1.4813 → 1.4428 | 2.8728 → 2.8209 |
| [UniversityHighSchoolModern](views.md#universityhighschoolmodern) | 9 | 3 | 342 / 3858 | 674,343 → 673,357 | 0.1661 → 0.1661 | 2.4083 → 2.4083 |

## 复验

使用 Linux、G++、Blender 4.3.2 及 [依赖版本](requirements.txt)。FULL 指向已核验的 [12 月 27 日候选](../20261227-chicago-windows-and-vertex-frames/)实物根目录，下一层为 Chicago。WORK 为新的空路径。在本目录执行下列命令。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python geometry.py "$WORK" "$T"
```

前后版本各自由同一基线生成。第二步独立重算变更并比对文件字节，第三步检验点位和投影。省略 --render 可跳过 Cycles 复画。实机验收仍为 0/153，待 [Editor](https://cs2.paradoxwikis.com/Assets%3A_Importing) 导入与存档重载复核。
