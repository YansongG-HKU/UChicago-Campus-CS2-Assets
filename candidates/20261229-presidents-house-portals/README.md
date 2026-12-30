# 校长官邸的两座入口和 43 处窗洞

[17 个机位的 87 帧同镜图](views.md)覆盖屋脊、山墙、老虎窗、腰线、门洞和两组踏步。old 为前版，trial 为本版，0、1、2 分别表示近、中、远档。单件 ZIP 从 2,906,000 降到 **2,694,866 字节**，减 7.27%。保留贴图尺寸、原设置和相对引用。[哈希清单](index.json)包括六份 FBX，独立构建后 11 个改动文件逐项一致。

| 三角面 | 近档 | 中档 | 远档 |
|---|---:|---:|---:|
| 主体 | 5,792 → 5,688 | 2,196 → 3,936 | 229 → 412 |
| 窗 | 86 → 88 | 86 → 88 | 86 → 88 |
| 现合计 | 5,776 | 4,024 | **500** |

## 实物修复

- [南入口](views.md#south)与[西入口](views.md#west)原远档只用两张棕色矩形表示。核对现有近、中档相同站位后恢复门扇的拱线、门框外挑、南侧四级和西侧三级踏步。踏面相对模型地坪分别为 0.18 / 0.36 / 0.54 / 0.72 米和 0.16 / 0.32 / 0.48 米。每档分别对底面、踏面和踢面采样 61,425 点，远档从全数错位或无命中降至 0，近中档也全部通过 0.05 毫米的内部一致性检查。近、中档门框下缘接到真实踏面，门上石线的背棱接回墙面。见[节点实测](contact.json)。
- [两侧窗洞](views.md#east)用原有近档石质剖面、墙线和背板定位。近、中档 43 组收口接入既有墙面，窗框靠背板一边留出 4 毫米避免切入玻璃。保留原窗面深度。中档补回对应近档窗棂实体，代价计入表内。[近档](operations/jambs/Chicago/PresidentsHouse/housing0.json)和[中档](operations/jambs/Chicago/PresidentsHouse/housing1.json)记录内部接合面、接缝分点及不超过 0.021 毫米的坐标归整。房屋没有整体平移。
- [西向腰线](views.md#belt)按近中档恢复到远档。只裁去三档均被实体腰线覆盖的 2.90 × 0.24 米窗带。每档 236,574 个角度和位置组合均未逃出遮挡。保留部分共 40,392 个对应点，最大 UV 差 0.000000113，位置偏差低于 0.001 毫米。三档回读窗面交线组从 1 / 1 / 0 降至全 0。见[裁切与遮挡复核](operations/lights/Chicago/PresidentsHouse/belt.json)。
- 远档按修正后中档材质重投影，1024 方图、每有效像素 16 次分层采样、5 像素保护边。主体 UV 正面积重叠对从 7,154 降到 0，半精度同样为 0。近中档原有的石材等共用色块继续复用，不计作独立展开。六份回读网格没有退化、量化翻转或微小 UV 面。见[远档图集](operations/distant/Chicago/PresidentsHouse-far.json)和[精度记录](precision.json)。

## 验证与边界

- 913 × 681 底部射线的近远接地投影损失从 8.3528 平方米降至 0，反向新增接地同样为 0。局部底面约 0 米，最高点 22.31 米。测点采用本模型的相对位置，没有实地水准测量依据。
- 同一套 133 个视角筛查中，近中远三档可见背面像素从 501 / 4,393 / 774 降为 0。按 1 毫米接合容差筛出的脱离地面支承链的组从 86 / 130 / 21 降为 0。三档反向共面重叠均清零，远档同向也清零。近中档各剩 7 对切边微差，成对投影合计约 0.00000112 平方米。前版远档的 21 组含窗后衬片。
- 近中远网格仍有 349 / 349 / 58 条开放边，包含端面接墙、几何拼片等。近档开放边比旧版多 52 条。部分远档屋饰和窗棂用贴图表示，檐口局部画面误差有增加。近远非接地投影仍有差别。请结合[转档数据](measures/PresidentsHouse-transition.json)、[成像指标](measures/PresidentsHouse-projection.json)和[檐口同镜](views.md#eaves)复查。按[官方建筑管线](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)记录分层预算。仍需在 CS2 中实际验证日夜窗面、贴图过滤、坡地、近远切档、碰撞及存档重载。

## 可重复验证

使用 Linux x86_64、Blender 4.3.2、g++ 及[固定版本依赖](requirements.txt)。从本目录运行。FULL 是 12 月 27 日已核对的技术树，内含 Chicago 目录。WORK 指向不存在的新目录。每个候选直接从 FULL 和自身清单复原，前版由脚本独立还原。保留各件目录内的设置和相对 PNG。

```sh
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 RAYON_NUM_THREADS=1
T=../20261227-chicago-windows-and-vertex-frames
python replay.py "$FULL" "$WORK" "$T" --render
python audit.py "$WORK" "$T"
python additional.py "$WORK" "$T"
python rebuild.py "$WORK" "$T"
python certificate.py "$WORK" "$T"
```
