# 三校 153 个独立试导入包 · 2026-12-26

**草稿，CS2 Editor 和游戏实测 0/153。** 119 项独立建筑资产的离线首检沿用旧台账。宾大 Quad 34 段分开计。此轮复验实际候选文件，未对 119 栋重新测绘，也未增加首检数。未上传游戏、合并或发布。

[逐栋数据及 ZIP 摘要](evidence/assets.csv) · [最终文件及差量 SHA-256](patches/index.json) · [实际 Blender 回读](evidence/fbx-readback.json) · [贴图解码](evidence/png-decoded.json) · [路径修改](evidence/localized.json) · [重建](REPLAY.md) · [Editor 待验表](editor.csv)

## 包体与复验

每份 ZIP 只含一个 ProjectFiles 子目录。所有主体、附属网格、原尺寸 PNG 及 settings 随单栋移动。原始场景、参考图、替代版本和审查图单独保留。体积按十进制 MB，指磁盘文件，不代表显存、游戏内存或游戏生成的最终包体。

| 学校 | 目录 | FBX | PNG | 单件 ZIP MB | 最大解包 MB | ZIP 合计 MB |
|---|---:|---:|---:|---:|---:|---:|
| 芝加哥大学 | 88 | 551 | 880 | 0.15–24.96 | 25.50 | 484.08 |
| 哥伦比亚大学 | 19 | 152 | 191 | 2.75–26.37 | 26.73 | 237.86 |
| 宾夕法尼亚大学 | 12 + 34 | 284 | 460 | 1.45–23.82 | 24.28 | 415.66 |
| 合计 | 153 | 987 | 1,531 | 0.15–26.37 | 26.73 | 1,137.59 |

- 最重的是 Uris Hall。芝大有 15 个小于 1 MB，最小 Cochrane Woods 仍有 1,982 / 504 / 244 个主体三角、三档各 22 个窗层三角和十张贴图。保留简模原貌，没有为凑体积增面。
- 711 个跨目录设置引用已移回本地。370 份 FBX 的 4,098 个 PNG 字符串字段完成本地化，逐字段核验编码前后树结构和非目标值。包含哥大 Avery 中档两个原先无法解析的图片。Cobb Gate 的法线图通过原图和重压图的 RGB 全像素比对。原来就能在合包中解析的共享路径不计作丢图。
- Blender 4.3.2 关闭图像自动搜索后，逐件读回并对照最终文件摘要。893 份 FBX 7400、94 份 7500，保留各自单位与变换。全部主体三档齐全、三角数非递增。按 Blender 三角面积 ≤ 1e−10 筛查未发现零面积三角，无缺失 UV 层、非有限值或超出 0–1 容差 1e−5 的 UV 分量。分层材质可以没有绑定图片。1,531 个 PNG 按 SHA-256 去重后实际解码 982 张，逐份核对五个角色与三档合计 2,295 个文件或本地别名。
- 从路径已整理的独立底包到最终版，38 个目录另有 51 份 FBX 和 12 张图集变动，全部解包合计从 1,202,757,994 降至 1,202,447,964 字节。差量包含全校汇总所选的可选局部修正。与较早的合并网格或跨楼共用材质包，内容和单件口径均不同。
- 153 份 ZIP 全量解压读回并按逐成员摘要对照。仓库保留约 6.46 MB 的三校差量 ZIP、重建工具和一个可直接试导入的芝大样包，避免复制整套约 1.14 GB 的相同内容。

## 芝大

[Baker Dining 独立试导入 ZIP](pilot/BakerDining.zip) · [同镜图](evidence/baker-roof.webp) · [测点](evidence/baker-check.json) · [生成与验证](tools/baker.py)

![左为中档，中为原远档，右为修正远档](evidence/baker-roof.webp)

Baker 历史单体的近中档都有两处 3 × 4 m 屋顶体量，草地层已有对应留空。远档缺少该处轮廓。保留原远档 230 个三角，按原中档位置、法线、UV 及切线移入 20 个三角。原 690 个面角不动，新增 60 个面角回读吻合。主体从 31,116 增至 31,772 字节，其余 19 文件不变。600 点测试显示原屋面 5.80 m，补后顶面 6.80 m，草地在两个范围内命中 0。独立复核每处被屋面和底面覆盖 12 m²。图为 Blender Cycles 正交局部同镜，主体使用原 BaseColor，草地和窗采用辨识色。

以上为与这一版近中档的一致性修补。没有据此认定构件用途或实景高度。原组合场景的对接、庭院和采光窗高程仍待证，不把此单体套到其他版本。Ryerson 连廊、Kent 北讲堂、Harper 局部背面及相关历史版本差异仍需独立依据。Mandel Hall 近中远主体顶界分别为 23.40 / 22.449 / 22.00 m，近档局部屋脊细节跨档简化。Blaine、Belfield、Judd、Kent 的顶界差也超过 1 m，列入切档观察。

## 哥大及宾大

- [哥大 19 栋与穹顶证据](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/fb9a0c2d451f9e9ba6f4b9a00e846f58bd68940d/candidates/columbia-consolidated-audit)包含 Low Library 中远档 38,656 组测点，圆顶局部平均绝对高差由 56.1 降至 3.6 cm，远档 806 → 862 三角。汇总版本同时采用 [Hamilton 与 Pupin 的 60 面局部试件](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/9f7c54b9511ebd3d55550f8276533f14c73e24d6/candidates/columbia-consolidated-audit/swatch)。Lerner 中档发光图与近档完全同字节，汇总版本改用同目录别名。
- [宾大 30 段 Quad](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/4202a335c980ff498b71e9cb8c960d95410fa63e/candidates/quad-ridge-lighting)修正 1,440 处远档角法线，复核 50 座既有烟囱，Ashhurst、Baird 两段另修 18,732 个点式 UV 三角。保留四个不同源的特殊分段。
- [Houston、Irvine、Steinberg–Dietrich](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/3b495fb89e9ca46c80038431d2b1d49bcabb7401/candidates/20261226-penn-native-uv)修正 57,770 个点式 UV 三角及 52,536 个失效副切线角，22,092 个窗后采样有承托。Houston 四处凸窗仍简化，翼脊相差 0.4 m。[Van Pelt](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/3b495fb89e9ca46c80038431d2b1d49bcabb7401/candidates/van-pelt-palette)修正同一采色组的 103,964 个三角，独立复验最大同镜色差 1/255。Hill College House 主体底界从近中的 −0.30 m 变为远档的 −0.05 m，顶界跨档相差 1.45 m，需观察地形和屋顶构件。

## 待验与限制

三校共修正 180,526 个点式 UV 三角。以 UV 两倍面积绝对值 ≤ 1e−14 统计，仍有 171,997 个，分布在 Dodge、Hamilton、Low、Mathematics、Pupin 和 Van Pelt。哥大单校报告另用 1e−12 阈值，多计 Hamilton 的 8 个非零小三角。点式采色、彩色玻璃及局部图集复用需分别判读。仅对已验证色块或有安全空位的局部重建，不能将余项一概解释为破面，亦不能判为全部合规。未全量验证 UV 重叠、隐藏面、碰撞或真实游戏着色。

包围盒、模型内测点、局部同镜和三档存在性不足以证明实景尺寸、转档观感或编辑器可用。请在独立获准的 CS2 环境使用 [Paradox Asset Importer 流程](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)（2026-12-26 核对）。逐件解压，Project Root 选 ProjectFiles，Assets Folder 选内层单栋，按用途选择 Prefab Preset，先在测试项目试导入。记录版本、导入日志、平地和坡地、日夜玻璃、三档进退切换、碰撞及保存重载截图。Tower 四件及 Baker 与住宅的拼合应采用经核对的组合坐标。运行结果填写 [逐件清单](editor.csv)。不发布或替代游戏验收。
