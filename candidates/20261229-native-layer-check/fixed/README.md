# Baker Dining · Campus North 原组合专用

[独栋](../) · [前后同镜](views.md) · [三档编辑](edits.json) · [成员](index.json) · [回导](readback.json) · [ZIP](sizes.json) · [原矩阵](../../20261228-baker-entrance-and-folds/fixed/placement-metres.json) · [共墙剖面](../../20261228-campus-north-bridge-and-green-roofs/section-c17.svg)

原组合材质补丁输入 SHA-256 为 `a94fb0b130c8b97366014fb847cb67db432ba96a86b10a941bc99725d6ec8a02`。[组合编辑](../../20261120-cloud/baker_assembly_seam.py)之后的[场景记录](../../20261120-cloud/evidence/baker-combo.json)为 `9ee8604ed54bf7d3229625754e734d1f74a76f9be251974ea3ff8ec5413c86a6`。本次在 Blender 打开后者，核对 6 个主体变换。重导两组真实 FBX 并按这些矩阵组合。

近中远主体为 4,188 / 752 / 498 个三角面，窗与草层另计。三份主体只修正平滑记录长度。共 5,438 个三角面，原坐标与 UV 逐值一致。全包 20 个成员，目录 517,408 字节，ZIP 317,200 字节。三个机位对照各 327,680 像素，RGB 无差异。三档各 30 个控制点和 33,535 个密集点，无漏接、双墙或朝向错误。最大定位差 0.0067 毫米。仅按给定矩阵及[住宅版本](../../20261228-campus-north-bridge-and-green-roofs/)成立。仍保留已记录的斜檐构造相交，须检查背面及碰撞。

## 分开重建

本次使用 Linux、Blender 4.3.2、Python 3.12.14、zlib 1.3.2、zstandard 0.25.0、NumPy 2.3.5、Pillow 13、Shapely 2.2.0 和 Node 24.22.3。复现 ZIP 字节和压缩数组须使用相同的压缩环境。下方 `FULL` 指含学校子目录的 12 月 27 日完整候选根目录，须有实际文件。使用新的 `WORK` 路径，勿使用已安装的游戏目录。 在[独栋目录](../)运行。重绘时可在最后一行附上已经核对过摘要的 `CampusNorthBaker_seam.blend` 路径，以重新核验六个矩阵。不要用独栋文件替代组合场景。

```sh
T=../20261227-chicago-windows-and-vertex-frames
R=../20261228-campus-north-bridge-and-green-roofs
M=../20261228-baker-entrance-and-folds/fixed/placement-metres.json
python replay_native.py . "${FULL:?}" "${WORK:?}/solo" "$T"
python fixed/replay_native.py fixed "$FULL" "$WORK/fixed" "$T"
python "$T/delta.py" apply "$FULL" "$WORK/residence" "$R/patches"
node seam.mjs "$WORK/solo/models" "$WORK/fixed/models" "$WORK/residence" "$FULL"
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python fixed/pair_views.py -- "$T" "$WORK/fixed/prior" "$WORK/fixed/models" "$WORK/residence" "$M" fixed/index.json fixed/cameras.json "$WORK/paired-images"
```

本轮以各 FBX 转入 Blender 后的局部米制坐标比较。资料不能证明现场绝对标高。实际导入、日夜、透明度、平地及斜坡、近中远切换、碰撞、存档重载仍待 CS2 编辑器和游戏复核。三校实机通过 0/153。 庭院、玻璃及窗头窗台缺少同基准可靠现场控制，保持待验。
