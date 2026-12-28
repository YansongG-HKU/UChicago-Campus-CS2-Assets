# Reynolds Clubhouse | 烟囱口与石窗横档

本试件与 Mandel Hall 试件各自从同一完整候选生成，后者固定为 `bd1e671ccf8f4711e9a1f26b14218568e1df7ef0` 中的差量。仅在复测两楼交界时同时读取两者。未改变完整候选、近档网格或周边建筑。标高是原模型的局部米制读数，未据此推断实地绝对高程。

## 查到的两处跳变

* 近档的三组烟囱共六根深色短管，原中远档都缺失，顶部从 17.55 m 降到石帽的 16.825 m。中档从近档复制六根八边柱。远档采用同轴方柱，按最大投影误差最小选半宽 0.19882 m，逐根 720 方向的轮廓偏差不超过 41.2 mm。各管底伸入原石帽 75 mm，中档 2,808 个、远档 936 个承托测点全部覆盖，新增封闭体方向一致。近中远最高点均到 17.55 m。
* 原远档有 19 块连续窗片，每扇窗的两道石横档与窗片在投影中互相重叠。按中档实测位置分开远档窗片，以窗片后 18 mm 的墙面烘焙色表现横档，前景竖梃及原房间坐标保留。逐窗共 142,557 条射线中，11,590 条对应横档区，含 570 条被前景竖梃遮挡的射线。其余 130,967 条未见漏窗或房间变动，UV 最大漂移小于 3.3×10⁻⁸。远档窗片在原精度和二进制半精度模拟下均无正面积重合。

## 同镜与量测

[中档烟囱](views/Medium.svg) · [远档烟囱](views/Far.svg) · [窗片](views/Frames.svg) · [全楼](views/Whole.svg) · [逐项读数](evidence/ReynoldsClubhouse.json)

每排依次为参照、原档、试件。36 张静态图共 14,584,320 个颜色通道值逐一复算一致。每组烟囱从 36 个方向与近档比较，远档局部轮廓交并比均值分别由 0.869、0.878、0.860 提高到 0.964、0.973、0.959。整楼 32 个视向的近中档主体均值由 0.991764 提高到 0.993355，固定新中档再比较原远档与新远档，主体由 0.987619 提高到 0.988895。窗片可见区均值由 0.515310 提高到 0.531092，最低仍只有 0.199007，斜看窗洞的遮挡和发光必须在游戏检查。静态图不模拟游戏的室内着色。

地面以上 0.0157、0.0751、0.2503、1.2001 m 四个截面与原件一致。分别搭配原版及试件版 Mandel Hall，均保留原先七对相背接触面，未出现同向新重叠。

## 体积与适用范围

| 三角形 | 原件 | 试件 |
| --- | ---: | ---: |
| 近档主体 | 11,930 | 11,930 |
| 中档主体 | 4,810 | 4,978 |
| 远档主体 | 496 | 492 |
| 远档窗片 | 38 | 114 |
| 远档合计 | 534 | 606 |

复用原窗片和墙面，在远档主体去掉重复的横档几何并给烟囱留出预算。三份 FBX 与六份 PNG 变动。近中档共用图和远档独立图均沿用原分辨率，只在未占用的区域写入烟囱的 BaseColor、Normal、MaskMap 样本，颜色取自原近档。ControlMask 与 Emissive 原样保留。试件目录 4,647,575 B，ZIP 由 4,460,389 B 估计增至 4,467,845 B，增加 7,456 B。单列窗片成本，远档总数仍超过 500，需要编辑器确认。

## 复验方法

输入为完整候选 `20261227-tower-group-and-eaves`。按其说明在独立路径重建，并将 `FULL` 设为含学校子目录的完整候选根目录。切勿叠加其他试件。当前目录的清单锁定每个原件、差量和输出的 SHA-256。命令在本目录执行，输出路径事先应不存在。使用 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。通用差量和回导工具借用同仓库另一批次，文件身份依本目录清单核验。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
mkdir -p work/current/Chicago
cp -R "${FULL:?}/Chicago/ReynoldsClubhouse" work/current/Chicago/
python "$P/delta.py" apply work/current work/trial patches
mkdir -p work/neighbour/Chicago
cp -R "$FULL/Chicago/MandelHall" work/neighbour/Chicago/
python "$P/delta.py" apply work/neighbour work/paired ../20261228-mandel-gables-and-feet/patches
cp -R work/trial work/with_mandel
mkdir -p work/current/Chicago/MandelHall work/with_mandel/Chicago/MandelHall
cp "$FULL/Chicago/MandelHall/MandelHall_LOD2.fbx" work/current/Chicago/MandelHall/
cp work/paired/Chicago/MandelHall/MandelHall_LOD2.fbx work/with_mandel/Chicago/MandelHall/
node measure.mjs work/current work/with_mandel ReynoldsClubhouse
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

已用 JS 直接复原差量并检查 FBX、图像与测点，所有尺寸以本地米制坐标衡量。ZIP 估算使用原包记录加各变动成员的 DEFLATE 6 压缩字节差。试件的原生 Python 打包、Blender 重开以及 CS2 Editor 和游戏实测尚未完成。出现哈希、单位、相对 PNG 名称、UV、法线或轮廓不符时停止采用试件，保留完整候选。

只在独立获准的编辑器和游戏中逐个试导入。保留同目录全部贴图与 settings，避免载入另一个同名候选。日夜各从近至远再返回，平地与斜坡都看接地、入口碰撞、玻璃、阴影、屋缘和遮挡。保存测试存档，重开记录编辑器版本、导入日志、截图、机位与距离。不要发布。当前游戏验收仍为 0/153。
