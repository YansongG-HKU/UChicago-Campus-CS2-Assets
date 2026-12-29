# Bond Chapel 与 Bond–Swift Cloister｜共用坐标的两件候选

本批使用芝大技术树中的两个独立资产，保留近档和组装原点。只处理三档之间可从现有构件复核的差异。下表为完整单资产 ZIP，包含设置和贴图。两件合计 17,865,701 → 17,901,754 字节，增量 36,053 字节。Swift Hall 只作接缝参照。

| 文件 | 主体三角面，近 / 中 / 远 | 原 ZIP → 候选字节 | 原最高点，近 / 中 / 远，米 | 修后各档最高点 |
|---|---|---|---|---|
| [BondChapel](evidence/BondChapel.json) | 51,282 / 17,058 → 17,186 / 498 → 496 | 10,218,618 → 10,228,723 | 18.77123 / 18.71000 / 18.71000 | 18.77123 |
| [BondSwiftCloister](evidence/BondSwiftCloister.json) | 21,992 / 9,380 → 10,148 / 496 → 500 | 7,647,083 → 7,673,031 | 6.77804 / 6.59200 / 6.77804 | 6.77804 |

- 礼拜堂两座尖顶分别复用近档四片叶饰。远档用同一批顶点的实测标高控制端盖。分开东阶和扶壁底面的重复面，保留东南角约 35 mm 的窄条。四级踏步每版本测 2,912 点，五组读数均命中朝上表面，高程误差小于 0.001 mm。中档尖顶 4,406 个外露样本中 4,405 个落在近档 ±0.1 mm 内。远档仍用简化端盖。
- 连廊的十二个中档尖顶合计复制近档 48 片叶饰，26,366 个朝上外露样本均在 ±0.1 mm 内。两件中档的 14 组新叶饰都与对应尖顶直接接触，未测到新增共面重叠。远档分配 500 个三角面给原有拱廊、两侧门槛、四段跨八窗的石窗台与端部扶壁。保留下层退台，简化上部截面。四组偏移网格中，连廊近远档底面高差超过 5 cm 的面积从 4.826 降至 0.633 m²，门槛落差面积从 0.931 降至约 0.004 m²。
- 原有透明窗花保持可见范围。远档在未占用的 UV 区域分配 58 块图，写入石料采样与不透明值。BaseColor 的 11,340 个透明通道值升高，没有值降低。对八个窗洞按双线性采样和半透明阈值测试 218,592 条射线，原远档与试件均有 64,708 条命中，逐点差异为零。中央通道的 8,051 条射线在五组读取中全部通过。
- 保留可见差异供复审。连廊近、中档轮廓平均交并比从 0.979767 提高到 0.982106，中、远档从 0.953724 降到 0.951053。后者的深度差超过 1 m 的像素从 50,000 增到 51,268。近远档窗花实心区域的交并比为 0.84473。礼拜堂仍有挑檐简化。转场须关注逆光、玻璃遮挡、扶壁与尖顶。两件新远档分别对 1,078,870 和 937,215 个主体投影点做单面检查，未发现从室外先碰到背面的点。此检查不模拟引擎材质或自动切换。

## 接缝复验

完成下方两件重建后，在本目录运行 `node --max-old-space-size=4096 measure.mjs work/current work/trial Joints`。使用支持内置 Zstandard 和 Math.f16round 的 Node.js 24 或更新版。脚本从[原 Swift Hall 试件](../20261228-swift-courses-and-spire)直接解码三个完整替换流，核对压缩流和 FBX 的完整 SHA-256。它们只供比对，不写入两件包。详见[配对结果](evidence/Joints.json)和[原坐标分区](../20261227-bond-swift-arcade/details/joint.json)。

连廊分别与两端建筑逐档交叉，共 18 组。每组在共用宽度布 293 列，基础取 3 个高度，屋面取 4 个高度。北端西侧 2.01 m 本来就在 Swift 主立面外，不把露头当墙缝。15,822 个基部点与 21,096 个屋面点均有配对，未测到分离，最小纵向搭接分别为 0.514600 m 和 0.009001 m。共面相交仍存在，完整两件模型的九方向中心探测未找到地面以上可见重叠中心。9 mm 余量很小，保留在共用基准下放置和斜坡测试。所有高度都是现有 FBX 的局部米制读数，未据此认定真实海拔。

## 同镜对照

共 90 幅图。每行使用相同的正交镜头和固定光向，将 FBX 正面按 BaseColor 的透明度投影。每像素四次采样，独立窗层以蓝色标记。图中不包含地形、动态日照、材质视差或引擎切换。

### BondChapel

[Nave, paired peaks and buttress returns](views/ChapelFaces.svg) · [Two upper finials, eight carved leaves](views/ChapelLeaves.svg) · [Far caps and nave silhouette](views/ChapelPeak.svg) · [East approach and four treads](views/ChapelSteps.svg) · [Buttress seats and stair returns](views/ChapelFeet.svg)

### BondSwiftCloister

[Passage, tracery and twelve pinnacles](views/CloisterViews.svg) · [Flower heads and finial attachment](views/CloisterPinnacles.svg) · [Two crossing seats and pier ends](views/CloisterThresholds.svg) · [Sill profile below the tracery](views/CloisterRails.svg) · [Terminal returns in both directions](views/CloisterPiers.svg)

## 独立复验

输入锁定到草稿 `9f5d7b2e1eb9156d478da983c7979d7e9ccf33fc`。先按[技术树说明](../20261227-chicago-windows-and-vertex-frames)重建完整候选，将包含 `Chicago` 子目录的根目录设为 `FULL`。请保留所有原件。按[差量清单](patches/manifest.json)检查每个原始输入哈希，直接重建本批版本。对照件分别重建到空目录。参阅[来源](source.json)、[成员](members.csv)、[四组错位测量](grades.csv)和[最终哈希](index.json)。

以下步骤需要 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。在本目录运行，输出目录必须是新建目录。压缩器版本可能影响 ZIP 摘要。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
mkdir work
mkdir -p work/current/Chicago
for a in BondChapel BondSwiftCloister
do
  cp -R "${FULL:?}/Chicago/$a" work/current/Chicago/
done
python "$P/delta.py" apply work/current work/trial patches
node --max-old-space-size=4096 measure.mjs work/current work/trial BondChapel
node --max-old-space-size=4096 measure.mjs work/current work/trial BondSwiftCloister
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

本批在云端用 JavaScript 完成真实文件的解码、导出、压缩、重新解析及图像测量。技术树沿用已记录的 Blender 回导摘要。独立试件使用其导出记录。新试件仍需按上方命令完成原生工具重放、Blender 回导和 CS2 验收。

仅把试件的 ProjectFiles 与 settings 放入独立授权环境。记录导入日志和哈希，检查平地、斜坡、日夜、双向切档、窗光、入口、碰撞以及保存重载。三校 Editor 和游戏实测保持 0/153。未合并或发布。
