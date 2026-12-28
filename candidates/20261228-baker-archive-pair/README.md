# Baker Dining 的两种导入包

[独栋与固定版](../20261228-baker-entrance-and-folds/) · [同镜和共墙剖面](../20261228-baker-entrance-and-folds/fixed/section.svg) · [住宅新试件的接缝](../20261228-campus-north-bridge-and-green-roofs/) · [各成员与变换](archive.json)

**独立摆放选 solo。仅原组合变换且住宅校验通过时选 fixed。** 三个版本导入目录名相同，每次只装一个。下表为餐厅自身的实测体积，住宅另计。固定版每档少两片墙，不能从独栋继续叠加差量，不能单放或相对住宅挪动。

| 版本 | 主体近 / 中 / 远 | 目录字节 | ZIP 字节 | ZIP SHA-256 |
|---|---|---:|---:|---|
| source | 3,846 / 638 / 266 | 484,912 | 286,265 | `681025a0e096ba3ae318881f1a0cb3d6e5303c560b320778e8d853f704d31819` |
| solo | 4,190 / 754 / 500 | 517,616 | 317,333 | `56f6e17a56ed70b537f865aba5e2b0b49e58baabc411821c8bd0ee27084be90c` |
| fixed | 4,188 / 752 / 498 | 517,408 | 317,200 | `552a48e5e343ac62023c366ad230dffeae1ee02548c7ecfbdc16a83f2c0fc660` |

- 三个 ZIP 各有 9 份 FBX、10 张 PNG 和一份 settings.json。逐文件解压复读，比对 ZIP、成员摘要和 CRC。两组差量分别只改 3 份主体。窗层各 28 面，草层各 23 面，远档含附层各为 551 与 549 面。五张 2048 方图由近中档共享，远档五张 512 方图。引用只含文件名，无未解析 PNG。全套 UV 在 FP32 与模拟 FP16 下零面积或反向均为零。
- 主体、近中档窗层为 100 cm、局部缩放 1。三档草层和远档窗层为 1 cm、局部缩放 100。各轴换算结果均为每坐标单位 1 m。保留原导出单位与变换，避免重复换算。接缝仍需在使用实际导入器的场景中复测。
- 早期 230 面的远档主体与前件不匹配。重建选用 [pilot/BakerDining.zip](../three-campus-portable/pilot/BakerDining.zip) 内 31,772 字节、250 面的主体，SHA-256 `ce0840826aafc689e6dfbe0841d593a2471b54e06e9f2d68455ddcd96a32736d`。应用[连续屋面](../20261227-entrance-roof-glass/)后，严格核对源目录的 20 个成员再分别还原独栋和组合。没有把原组合场景当单栋输入。
- 固定版依[原矩阵](../20261228-baker-entrance-and-folds/fixed/placement-metres.json)及[住宅配对记录](../20261228-campus-north-bridge-and-green-roofs/evidence/paired-c17.json)使用。三档合计 90 个控制点、100,605 个密集点没有漏接或双墙，125.31 m² 共墙只由住宅承担。原组合场景材质补丁后的 SHA-256 为 `a94fb0b130c8b97366014fb847cb67db432ba96a86b10a941bc99725d6ec8a02`。该结果限于记录里的住宅和变换。斜向收边与住宅的局部交叉、阴影与碰撞仍待实看。
- [三个铺装控制点](../20261227-baker-control-support/)在当前平面配准下未包围屋缘和接边测点。庭院旧残差 +0.924、+1.132、+0.794 m，未据此调整窗头窗台或屋面。保留待验。

## 复核方法

在本目录运行，`FULL` 指向完整候选根，`NORTH` 指向按上方住宅新试件独立重建的根，两者都包含 Chicago。工作目录预先不存在。Python 3.12、Pillow、zstandard、zlib 1.3.2，Node.js 需支持 Math.f16round。压缩环境不同导致摘要变化时，保留数据并先核对各文件。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
T=../20261228-baker-entrance-and-folds
mkdir work
mkdir -p work/source/Chicago
cp -R "${FULL:?}/Chicago/BakerDining" work/source/Chicago/
python "$P/delta.py" apply work/source work/solo "$T/patches"
python "$P/delta.py" apply work/source work/fixed "$T/fixed/patches"
python "$P/pack.py" work/source reference.json work/z0 work/source.json
python "$P/pack.py" work/solo "$T/index.json" work/z1 work/solo.json
python "$P/pack.py" work/fixed "$T/fixed/index.json" work/z2 work/fixed.json
node check_zip.mjs source work/z0/Chicago/BakerDining.zip
node check_zip.mjs solo work/z1/Chicago/BakerDining.zip
node check_zip.mjs fixed work/z2/Chicago/BakerDining.zip
node "$T/measure.mjs" work/source work/solo BakerDining
node ../20261228-campus-north-bridge-and-green-roofs/seam-c17.mjs work/solo work/fixed "${NORTH:?}" work/source
```

ZIP 已用 JavaScript 还原、打包和复验。原生重放、Blender 4.3.2 和实际 CS2 检查仍待完成。编辑器及游戏通过 0/153。保留完整件和两套试件，不发布。

本轮并行复核另见[哥大六栋玻璃的逐档证据](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/1da3091c98ddb06d4124e1bda3d123ce4e7bf819/candidates/20261228-six-glass-verification)。两校仍各自使用独立文件清单与导入目录。
