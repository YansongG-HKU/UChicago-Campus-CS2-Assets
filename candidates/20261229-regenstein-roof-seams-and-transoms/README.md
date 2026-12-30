# Regenstein Library 的屋面高差、窗楣与南门

[同镜图](views.md) · [Blender 回读](readback.json) · [剖面与遮挡](contact.json) · [角法线](operations/normals.json) · [图像校验](frames.csv)

延续[前版](../20261227-regenstein-folds-and-entry/README.md)的五段屋面与入口。馆方的[建筑介绍](https://www.lib.uchicago.edu/spaces/joseph-regenstein-library/)和[五十周年史料](https://www.lib.uchicago.edu/about/news/innovation-grand-scale-revisiting-regenstein-library-50/)提供外形参考。下列数值来自前后两版 FBX 的局部坐标，不代表实地测量。底片、屋面和窗带互相校核，保留前版可回放记录。

| 导入件 | 前版 | 本版 |
|---|---:|---:|
| 单包 ZIP 字节 | 9,816,077 | 10,048,080 |
| 解包字节 | 10,417,984 | 10,677,570 |
| 近 / 中 / 远主体三角面 | 47,889 / 21,241 / 500 | 52,972 / 27,944 / 499 |
| 窗层 | 2,326 / 2,326 / 2,326 | 4,640 / 2,348 / 2,348 |
| 玻璃层 | 108 / 108 / 108 | 108 / 108 / 108 |
| 同向共面重叠对，Blender 回读 | 2 / 2 / 12 | 0 / 0 / 0 |
| 主体与窗层内部交叉，超过 1 mm | 675 / 393 / 25 | 0 / 0 / 0 |
| 112 个方向的主体背面命中，双精度复核 | 836 / 3,596 / 0 | 0 / 0 / 0 |
| 3120 格中远档首表面差超过 1 m 的投影面积，m² | 90.6688 | 6.7912 |
| 同网格绝对高差积分，m³ | 232.4864 | 60.9336 |

## 与上一版的差异

- [近档](operations/masonry/repairs0.json)按原立面补侧封和凹槽端面，合并同材质且纹理坐标连续的共面片。[中档](operations/masonry/repairs1.json)闭合 262 条横构件，窗台带由 420 mm 对到 380 mm，保留南阶的 420 mm 踏面进深。用同一位置的屋顶缺口复核 12 处底片，避免从屋顶看到底板背面。闭合后分开尖角处共用的法线。文件中三档共 9 份 FBX，逐一复查角法线。
- [窗片](operations/primary/windows.json)按原竖梃、门洞和窗横档裁分并插值原 UV，再留出 0.18 mm 边缘净距。三档分别用 4,389,440 / 2,221,208 / 2,221,208 个点向背墙取样，支撑间距 13.45 至 13.56 mm。正反方向边线交叉复查均为零。三档门玻璃字节未改。
- [窗层 UV 对照](room-uv.json)中档与远档逐角一致。近档细横梃后方裁掉一小条窗面，浮点 UV 覆盖面积比中档少约 1.33%。近档到中档 306,240 点全部匹配，中档反查 154,968 点中有 1,390 点未遇到近档窗面，逐点复核全被横梃覆盖。可比点最大 UV 分量差小于 0.00002。三档窗层在浮点与半精度下均无面积超过 10⁻⁹ 的重叠对。
- [远档](operations/distant/RegensteinLibrary-far.json)保留五片台地，按对应标高重做四处屋面立边，在门口保留三道开口、平台和收边。重新采样 1024 方图，三张 PNG 内容发生改变。主体与窗层各改三份 FBX。三档相加 91,075 面，远档含附属层为 2,955 面。499 面仅指远档主体。
- 四条屋面直段每档 51,508 个测点，最大横向偏差近中档约 6.003 → 0.508 mm，远档 550 → 0.003 mm 以内。每档六级踏面计 30,732 点，另查平台、三处门玻璃与后墙、竖梃、五片屋面和六处设备顶。共同底面每档 1,029,995 点无漏射或反向，零面偏差在 0.011 mm 内。
- 近中档各加查 319 个方向，首命中分别 106,999,684 / 106,487,322 个，双精度复核未确认可见背面。远档加查 240 个方向，针对面片的独立射线复核由 4 个背面共 304 次命中降为零。采样只覆盖记录中的位置与角度。

组装体保留反向接触，Blender 回读近中远仍有 42,722 / 18,644 / 203 条开放边，21 / 21 / 0 条多面共边，含分片接缝，未认定水密。中远档仍有凹槽深度、细栏和屋面投影差异。实机还需检查窗视差、斜坡接地、阴影和切档。

## 从先前输入重建

使用 Linux x86_64、Blender 4.3.2、g++ 和[依赖](requirements.txt)。FULL 指向本校 12 月 27 日技术候选根目录，其下为 Chicago。WORK 是未使用的新路径。在本目录依次执行，前后两版分别从同一输入还原。仅将 [after 侧清单](index.json)列出的模型、纹理与 settings.json 放进导入目录。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python additional.py "$WORK" "$T"
python rebuild.py "$WORK" "$T"
python certificate.py "$WORK" "$T"
python room.py "$WORK" "$T"
```
