# 芝加哥大学的硬边法线复查

[逐件同镜，134 帧](views.md) · [渲染误差](lighting.json) · [风险面编号、重建记录和坐标散列](creases.json) · [逐件前版](previous.json) · [新散列](index.json) · [Blender 回导](readback.json) · [尺寸](sizes.json)

草稿基点为 `732ba04af75bf8c2f707ca7a70b130d91e811b27`。本批包含 12 个独立单元、77 份 FBX、1,085,331 个三角面。调整其中 22 份 FBX 的索引。ZIP 合计 57,571,525 → 54,259,230 字节，净变化 -3,312,295 字节。以下面数均为实际导出量，窗层及玻璃计入全层。

| 单件 | 涉及层 | 修前风险面 | 远档主体 / 全层 | ZIP 前 → 后，字节 | 同镜最大平均色差 |
|---|---|---:|---:|---:|---:|
| [BakerDining](views.md#bakerdining) | 近主体、中主体 | 10 | 500 / 551 | 317,338 → 317,702 | 0.000000 |
| [BillingsHospital](views.md#billingshospital) | 近主体、中主体 | 106 | 253 / 5439 | 10,398,403 → 8,737,752 | 0.061715 |
| [BlaineHall](views.md#blainehall) | 近主体、远主体 | 10 | 500 / 1769 | 5,244,811 → 5,245,188 | 0.059160 |
| [BurtonJudsonCourts](views.md#burtonjudsoncourts) | 远主体 | 3 | 499 / 1537 | 10,303,303 → 10,303,297 | 0.000000 |
| [CampusNorthResidential](views.md#campusnorthresidential) | 近主体、中主体 | 4 | 498 / 4046 | 5,143,536 → 4,463,819 | 0.000000 |
| [CatheyDining](views.md#catheydining) | 近玻璃、中玻璃 | 46 | 402 / 402 | 428,676 → 431,041 | 0.000000 |
| [ChapinOldBuilding](views.md#chapinoldbuilding) | 近主体、中主体 | 35 | 190 / 588 | 2,138,731 → 2,139,806 | 0.000859 |
| [ChicagoLyingIn](views.md#chicagolyingin) | 近主体、中主体 | 1214 | 500 / 1384 | 5,424,785 → 4,468,730 | 0.017807 |
| [CobbLectureHall](views.md#cobblecturehall) | 近主体、中主体 | 8 | 500 / 1035 | 4,864,725 → 4,864,975 | 0.000000 |
| [EckhartHall](views.md#eckharthall) | 近主体、中主体 | 488 | 499 / 766 | 5,978,250 → 5,990,819 | 0.000714 |
| [FosterHall](views.md#fosterhall) | 远主体 | 2 | 500 / 2507 | 6,716,722 → 6,716,783 | 0.000846 |
| [GordonParksArtsHall](views.md#gordonparksartshall) | 近主体、中主体 | 16 | 499 / 599 | 612,245 → 579,318 | 0.000000 |

## 什么发生了变化

Blender 原生导入时，硬边几侧可能共用同一个顶点，但各面角分别有正确法线。若下游工具改用点法线，平均方向可能背离面、近于零或者与面角法线相反。以点法线对面法线的最小点积低于 −0.01、三角面三个角的点积绝对值全部低于 0.01、点法线对原面角法线的最小点积低于 −0.98 三项的并集筛查。只对这些面涉及的点，按原法线索引分组。

- 风险面共 1,942 → 0。新增 13,447 个同位置点编号，保留所有原顶点及其顺序。只写顶点、三角形索引和边索引。还原这三项后逐节点比较。UV、面角法线、切线、材质、纹理、单位、轮廓、各档落地高度和三角数保持不变。FBX 版本沿用 7400, 7500。
- 逐个文件从旧版重建并对比二进制。Blender 回导后的每个面角位置与 UV 一致，原生解码面角法线的最大角差为 0.0057930°。Cycles 固定相机与光照，51/67 对图像的 RGB 像素完全相同，最大单幅平均绝对差为 0.061715/255。无明显色差的单元仅计作点法线兼容性改进。另存 96、160、240 像素宽的相邻档比较。
- 本批未改变建筑高程或测绘基准。主体远档均在 500 个三角面以内，附层另计。实际导入预算、材质、日夜、斜坡、碰撞、切档和存档重载仍待有许可的 CS2 环境验证。三校实机进度 0/153。

## 重放

使用 Linux、Blender 4.3.2、g++ 及[固定依赖](requirements.txt)。FULL 为已核对的技术树，内含 Chicago 子目录。各版按自身清单直接从该树生成，WORK 为尚不存在的新目录。请保留每件的设置文件与同目录的相对贴图。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
```

省略 --render 可单独复验模型。相同渲染需相同引擎、CPU 环境与依赖。核验帧的 RGB 摘要见 [frames.csv](frames.csv)。
