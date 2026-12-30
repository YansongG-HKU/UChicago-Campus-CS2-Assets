# 芝加哥大学 · UV 修复试件

**离线候选。** 仅用于复验。CS2 Editor 及游戏仍为 0/153。未改变学校首检数、旧包或源场景。输入取自[三校独立底包](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/85b40d9e14c08d3b3bb1fe5a40b3b0a7af883193/candidates/three-campus-portable)。

改动涉及 Booth Harper Center、Cathey Dining、David Rubenstein Forum 和 William Eckhardt Research Center 的 10 份无贴图玻璃。Eckhardt 近中各有 109 个极小三角。其余玻璃按半精度失稳范围重排。没有挪动建筑主体。

本校 4 项，10 份 FBX，实际改动 8739 个三角的 UV。保留原三角顺序、顶点、回读法线、对象变换、单位、材质连接和 settings。修改含显式切线的文件时同步重建对应切线与副切线。三校中需改贴图的项目仅在原尺寸图集的未使用区域写入采样块。ZIP 和解包目录分别按十进制 MB 计，体积衡量不覆盖运行内存。

| 资产与读回 | 原退化三角 | 全部调整三角 | 独立 ZIP MB | 图示 |
|---|---:|---:|---:|---|
| [BoothHarperCenter](evidence/measurements/BoothHarperCenter.json) | 0 | 63 | 3.041 → 3.009 | [玻璃 UV](evidence/views/BoothHarperCenter-glass.webp) |
| [CatheyDining](evidence/measurements/CatheyDining.json) | 0 | 18 | 0.434 → 0.430 | [玻璃 UV](evidence/views/CatheyDining-glass.webp) |
| [DavidRubensteinForum](evidence/measurements/DavidRubensteinForum.json) | 0 | 188 | 1.014 → 1.011 | [玻璃 UV](evidence/views/DavidRubensteinForum-glass.webp) |
| [WilliamEckhardtResearchCenter](evidence/measurements/WilliamEckhardtResearchCenter.json) | 0 | 8470 | 1.807 → 1.818 | [玻璃 UV](evidence/views/WilliamEckhardtResearchCenter-glass.webp) |

### 结果和边界

- 逐项以 Blender 4.3.2 在关闭图像搜索时重新导入。按 UV 两倍面积绝对值 ≤ 1e−14 和 < 1e−12 分别检查，调整后均为 0。调整区经 float16 往返保持精确。半精度用于稳健性测试，未假定游戏实际采用该编码。其余未改区域仍存在模拟风险。
- [全部玻璃层](glass.json)以三角 UV 面积 ≤ 1e−9 复验极小面。对大于此阈值的面检查正交叠面积 > 1e−9 的对数。修复后两项均为 0。主体的相同常量采色块可复用，不能由此推断主体 UV 岛全局无重叠。
- 带图层在既有近中共用图集内留出 32 或 64 像素对齐块，避开原 UV 包围矩形及 48 至 64 像素外扩，保留边缘保护区。真正常量按双线性采样重建，非零渐变和有材质的玻璃逐块回采。底色按 sRGB 解码、线性光混合、重新编码，其他通道按数据值处理。全部编辑的带图三角各验证 10 个点。记录同时保留另一种直接混合编码值时的偏差。该替代算法在 Low 的极端边界可达 28/255，仍须验证实际导入器、深层 mip、反射及昼夜。
- 玻璃图为等比例 UV 平面图，针尖尺寸用点突出。同镜为 Blender Cycles 诊断，使用底色与法线，特殊着色器用固定色作图层标记。几何和逐通道的复验独立进行，图像仅作辅助。

### 复现

使用[底包重建说明](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/85b40d9e14c08d3b3bb1fe5a40b3b0a7af883193/candidates/three-campus-portable/REPLAY.md)中的 folders 为输入，在本目录执行。运行环境采用 CPython 3.12.14、zlib 1.3.2、NumPy 2.3.5、zstandard 0.25.0、Pillow 13.0.0。zlib 输出须与原环境一致，否则会拒绝摘要不符的结果。命令生成独立的新目录，只包含本轮本校改动项。

```sh
python delta.py apply /path/to/folders /tmp/ChicagoUV patches
python pack.py /tmp/ChicagoUV index.json /tmp/ChicagoZIP /tmp/Chicagosizes.json
```

[单件体积及 ZIP 摘要](assets.csv) · [补丁及原件摘要](patches/manifest.json) · [文件级候选摘要](index.json)

完整三校读回见[逐件表](all.csv)、[汇总](summary.json)和[生成步骤](REPLAY.md)。
