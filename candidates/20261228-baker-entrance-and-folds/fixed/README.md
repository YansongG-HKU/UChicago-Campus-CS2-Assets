# Baker Dining | 只用于固定组合

固定试件需要同时摆放 `20261226-roof-reference` 的 CampusNorthResidential。其文件清单锁定在 [测试记录](evidence/BakerDining.json) 的 residence 中。场景 `campus_north_baker` 材质补丁后 SHA-256 为 `a94fb0b130c8b97366014fb847cb67db432ba96a86b10a941bc99725d6ec8a02`，只沿用[原摆位](placement-metres.json)。矩阵按行列出，作用于列向量。原点是住宅原点，局部 Z 向上，位移以米计。试件为独立的餐厅模型差量，没有修改原组合文件、住宅或旧版本。

每档仅比独栋试件删除两片背靠背共墙中的餐厅面，单档面积 125.311884 m²。剩余各面的世界坐标、UV、面序和法线逐个比较。不得将此版单独导入，不得挪动相对位置或再套用独栋差量。

[等比例剖面](section.svg)沿共墙起点往末端的 43.271% 处截取。深蓝为住宅，橙色虚线为餐厅。左列原件按给定摆位放在一起，右列为固定试件。每档在 0 至 5.8 m 的 21.6055 m 墙段检查 5 个站位 × 6 个高度，加测 353 × 95 独立错位网格。三档合计 90 与 100,605 个采样，原住宅侧均命中，未测到第二片共面的餐厅墙或法线反向。稠密网格最远偏差 0.0067 毫米。计算只针对主体面，限给定的几何容差。

近、中档各有 5 个 5.7 m 处的斜向收边命中，法线投影约 −0.707。远档的斜收边在同一高度有交点进入住宅一侧约 0.130 m。计作构造相交，未把它算作双墙或据此削平檐口。住宅有局部突出物，阴影、背面和碰撞均需用组合实测。单独摆放请使用[独栋版](../README.md)。

## 组合复验

先在上级目录按[主说明](../README.md)还原独栋试件。继续从上级目录运行。$NORTH 是包含 Chicago/CampusNorthResidential 的根目录。这里的输入仍是 work/current，固定版输出到新目录。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
python "$P/delta.py" apply work/current work/fixed fixed/patches
node seam.mjs work/trial work/fixed "${NORTH:?}" work/current
python "$P/pack.py" work/fixed fixed/index.json work/fixed-zips work/fixed-sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/fixed work/fixed-cache fixed/index.json .
python fixed/check_return.py work/fixed-cache work/fixed-sizes.json
```

直接复核使用三档两件主体的实际 FBX，并且核对住宅附层模型。全输入重放会额外校验所有 PNG 与 settings。本轮住宅整包缺远档底色 PNG，不替换文件或跳过完整重放的哈希要求。未取得本次试件的 Blender 回导、编辑器或游戏结果。
