# Booth Harper Center | 西入口与冬园

独立试件，原始候选保留。[Viñoly 项目说明](https://vinoly.com/works/university-of-chicago-booth-school-of-business-charles-m-harper-center/)可核对石材基座、冬园四个玻璃拱顶和树形钢支撑。本次尺寸均为模型本地米制，未从照片反推标高，未做现场测量。

[总览](views/Overview.svg) · [门槛](views/Threshold.svg) · [门侧](views/Landing.svg) · [栏杆](views/Rails.svg) · [踏步](views/Steps.svg) · [西侧底面](views/West.svg) · [冬园](views/Court.svg) · [拱顶](views/Vault.svg) · [窗带](views/Trim.svg) · [办公翼](views/Office.svg)

## 入口与支承

* 在 X = −45.72 至 −44.87 之间，楼梯顶停在标高 1.53，门前的面却在 0.05。沿原平台接到门墙，三档门前 25,280 个采样点和全长 6,321 个点全部达到 1.53。门框加回远档，门侧各 1,749 个、横楣下 3,213 个和壁面 11,395 个射线点逐档检查。横楣下沿对齐到 4.105。
* 近中档共用九级踏步剖面，每级升 0.17，封闭楼梯体各 84 个三角面。12,103 点的近中档踏面最大偏差从 34 cm 降为 0。远档保留首末平台，中间用坡面逼近，最大偏差 8.47 cm，平均 3.78 cm。不可用这个坡面推论碰撞或行人寻路。
* 近档扶手立杆原有 87/162 个上端采样点与横杆脱开。按杆件斜面截取顶端，端柱向内收，柱脚埋入踏步 7 mm。中档三根扶手补全 18 根立杆。两档各 162 点检查未发现顶端缝隙或脚下缺支承。
* 近中档局部调整基座、分层板、杆件与檐口座面，避开同向共面。相距 20 µm 内、交叠超过 10⁻⁷ m² 的主体同向三角形对由 4,609 / 2,065 / 205 降至 0。仍有 2,258 / 1,188 / 18 对反向接触，含组件贴合和内部面。几何边统计见证据，近中档仍有多面共边，远档有开边，未按封闭流形验收。

## 窗、玻璃和预算

| 单栋，按近 / 中 / 远顺序 | 原候选 | 本试件 |
|---|---:|---:|
| 主体三角面 | 28,104 / 12,644 / 2,960 | 28,080 / 12,896 / 500 |
| 独立窗层 | 8,113 / 9,324 / 5,085 | 4,893 / 6,084 / 4,816 |
| 拱顶玻璃层 | 4,528 / 1,264 / 352 | 原件逐字节保留 |
| 远档三层合计 | 8,397 | 5,668 |
| 窗 UV 模拟半精度零面积 | 978 / 1,292 / 150 | 0 / 0 / 0 |
| 窗 UV 模拟半精度交叠对 | 10 / 10 / 8 | 0 / 0 / 0 |
| 压缩 / 解压字节 | 3,008,769 / 3,470,814 | 2,069,685 / 2,512,498 |

* 以相同窗框、平面和 UV 对应关系合并细分面，保留门洞边界。在原框架截面裁掉约 77.98 / 78.94 m² 遮蔽窗面。按 0.1 mm 穿越判据，近中档窗与立面相交对 1,322 / 2,788 降为 0。重叠窗对三档各 4 降为 0。近中远共 442,204 个背向采样点均有墙支承，间距约 13 mm。近档正面仍有 371 个采样点遇到突出构件。按原窗点复投，中档 195,804 点中有 2,070 个未配对，这些点沿正面均遇遮挡。抽样不能排除斜视损失。
* 远档 512² 原图集内重排，基色、遮罩、法线分别改 49,776 / 24,694 / 1,151 像素，保留 6 px 外扩。控制和自发光图未变。317,856 个远档窗背测点均命中暗色。保留玻璃，简化树形支杆，四个支点接到玻璃边。主体 500 面是本轮优化目标，**整件仍有 5,668 面**。参照 [Paradox 资产导入说明](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets) 与 [建筑管线](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)，需要实机确认额外层开销。

## 取舍与未通过项

两种采样相位下，三档间落地状态变化和丢失或新增接地投影均为零。中远档顶面差值超过 1 m 的投影仍由 65.66 / 64.60 增至 95.72 / 89.90 m²，含被简化的支撑和遮檐。32 个全景的中远档主体轮廓平均交并比从 0.994906 变为 0.982012，窗层从 0.956734 变为 0.946873。局部 203°、仰角参数 17° 下可见窗掩膜从 16 增到 117 像素，需特别检查遮挡变化和切档。图中玻璃着色与窗层蓝色为诊断标记，轮廓统计未把玻璃计入主体。详见[实测与逐视角结果](evidence/BoothHarperCenter.json)。未通过运行时评审。

## 复验方法

输入为完整候选 `20261226-roof-reference` 对应的单栋文件集。按所属学校的完整清单在独立目录重建，`FULL` 指向含学校子目录的完整根目录。先检查原始成员摘要。不要顺序叠加其他独立试件。输出目录预先不存在。以下命令在本目录执行。工具环境为 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js、Blender 4.3.2。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
mkdir -p work/current/Chicago
cp -R "${FULL:?}/Chicago/BoothHarperCenter" work/current/Chicago/
python "$P/delta.py" apply work/current work/trial patches
node measure.mjs work/current work/trial BoothHarperCenter
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

已用 JavaScript 重建并逐成员复读两份 ZIP，保留全部 PNG 和共享设置。对照源的字节数和摘要与独立清单完全一致。差量内是有实体数据的 Zstandard 替换帧，应用后检查原件与结果 SHA-256。ZIP 与目录大小都按单资产计，审查用图片和脚本不随资产安装。变更试件仍需按上述步骤运行原生打包与 Blender 回导，任何不符都应保留原候选。

仅在独立获准的 CS2 Editor 和游戏中验证。保持单一同名资产、同级全部 PNG 和 settings，检查平地与斜坡、日夜、接地、碰撞、西入口门槛、栏杆、冬园天窗与窗带和正反切档，再保存测试存档并重载。记录版本、日志、视距和同机位截图。未发布，游戏验收仍为 0/153。
