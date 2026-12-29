# 芝加哥大学的硬边法线复查

[逐件同镜，146 帧](views.md) · [渲染误差](lighting.json) · [风险面编号、重建记录和坐标散列](creases.json) · [逐件前版](previous.json) · [新散列](index.json) · [Blender 回导](readback.json) · [尺寸](sizes.json)

草稿基点为 `f480b7c801f7d02a3a90eeef110bd6003fd54aac`。本批包含 12 个独立单元、75 份 FBX、708,454 个三角面。调整其中 25 份 FBX 的索引。ZIP 合计 70,066,037 → 69,967,537 字节，净变化 -98,500 字节。以下面数均为实际导出量，窗层及玻璃计入全层。

| 单件 | 涉及层 | 修前风险面 | 远档主体 / 全层 | ZIP 前 → 后，字节 | 同镜最大平均色差 |
|---|---|---:|---:|---:|---:|
| [RatnerAthletics](views.md#ratnerathletics) | 近主体、远主体 | 28 | 500 / 1002 | 2,892,570 → 2,893,045 | 0.002264 |
| [RobieHouse](views.md#robiehouse) | 远主体 | 2 | 500 / 766 | 8,777,216 → 8,777,211 | 0.000000 |
| [RockefellerChapel](views.md#rockefellerchapel) | 近主体、中主体 | 558 | 500 / 500 | 22,999,495 → 23,011,489 | 0.000000 |
| [RyersonLaboratory](views.md#ryersonlaboratory) | 近主体、中主体 | 388 | 498 / 746 | 6,249,284 → 6,261,190 | 0.000610 |
| [SaiehWoodlawn5750](views.md#saiehwoodlawn5750) | 近主体、中主体 | 10 | 371 / 447 | 828,954 → 716,774 | 0.040745 |
| [SnellHitchcock](views.md#snellhitchcock) | 近主体、中主体 | 18 | 500 / 1533 | 6,417,534 → 6,416,302 | 0.104530 |
| [StuartHall](views.md#stuarthall) | 近主体、中主体 | 12 | 500 / 1148 | 15,781,067 → 15,781,190 | 0.000000 |
| [TaftHouse](views.md#tafthouse) | 近主体、中主体 | 132 | 497 / 723 | 1,089,240 → 1,091,352 | 0.000000 |
| [WilderHouse](views.md#wilderhouse) | 近主体、中主体 | 184 | 484 / 738 | 1,034,095 → 1,036,306 | 0.000052 |
| [WilliamEckhardtResearchCenter](views.md#williameckhardtresearchcenter) | 近主体、中主体 | 772 | 464 / 500 | 1,322,005 → 1,332,698 | 0.000000 |
| [WoodlawnDining](views.md#woodlawndining) | 近窗、中窗、远主体 | 8 | 498 / 1170 | 864,736 → 864,284 | 0.000006 |
| [WoodlawnResidential](views.md#woodlawnresidential) | 近主体、中主体、远主体 | 38 | 494 / 3827 | 1,809,841 → 1,785,696 | 0.001001 |

## 什么发生了变化

Blender 原生导入时，硬边几侧可能共用同一个顶点，但各面角分别有正确法线。若下游工具改用点法线，平均方向可能背离面、近于零或者与面角法线相反。以点法线对面法线的最小点积低于 −0.01、三角面三个角的点积绝对值全部低于 0.01、点法线对原面角法线的最小点积低于 −0.98 三项的并集筛查。只对这些面涉及的点，按原法线索引分组。

- 风险面共 2,150 → 0。新增 12,441 个同位置点编号，保留所有原顶点及其顺序。只写顶点、三角形索引和边索引。还原这三项后逐节点比较。UV、面角法线、切线、材质、纹理、单位、轮廓、各档落地高度和三角数保持不变。FBX 版本沿用 7400, 7500。
- 逐个文件从旧版重建并对比二进制。Blender 回导后的每个面角位置与 UV 一致，原生解码面角法线的最大角差为 0.0236288°。Cycles 固定相机与光照，56/73 对图像的 RGB 像素完全相同，最大单幅平均绝对差为 0.104530/255。无明显色差的单元仅计作点法线兼容性改进。另存 96、160、240 像素宽的相邻档比较。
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
