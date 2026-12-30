# Saieh 北馆　入口、折面玻璃和屋顶围边

本目录是单栋 SaiehNorthPavilion 的独立试件。主楼 SaiehHall 另计。[建筑师 Annum](https://www.annumarchitects.com/projects/university-of-chicago/) 和 [结构顾问 Thornton Tomasetti](https://www.thorntontomasetti.com/project/university-chicago-saieh-hall-economics) 的项目资料支持增建北馆与连廊的关系，未给台阶、栏柱或玻璃节点的实测尺寸。以下米数以既有模型的局部零面计。栏杆支座与底级补脚属于工程推定，保留原始候选，不宣称达到实地标高或可达性规范。

[逐文件摘要、图像引用、投影和接触数据](evidence/SaiehNorthPavilion.json)覆盖实际输入与写出后重新解析的二进制文件。改动六个 FBX 和三张既有分辨率的远档贴图。三档绿化层、近中贴图、远档控制图与自发光、settings 保持原哈希。

| 指标 | 旧 | 试件 |
|---|---:|---:|
| 主体三角面　近 / 中 / 远 | 11,473 / 5,553 / 388 | 12,425 / 6,402 / 500 |
| 窗层　近 / 中 / 远 | 719 / 719 / 800 | 644 / 644 / 644 |
| 三档绿化层 | 各 6 | 各 6 |
| 模拟 FP16 窗层零面积 / 交叠对 | 50 / 32 | 0 / 0 |
| 主体同向共面交叠对　近 / 中 / 远 | 1,925 / 1,668 / 0 | 0 / 0 / 0 |
| 中远档主体轮廓平均 IoU　32 视角 | 0.991666 | 0.992501 |
| 同机位可见窗面平均 IoU | 0.786381 | 0.827966 |
| 目录 | 1,319,803 B | 1,164,681 B |
| 单栋 ZIP | 1,053,127 B | 905,909 B |

按 [CS2 建筑管线](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings) 区分主体与附层。远档三层合计 1,150 面。试件 ZIP SHA-256 为 `fba7e8b1a9d5a95fe108b4c8a19b856ad2147ba7babe814e993bdcd45c12e7e5`。以下同镜图蓝色表示通过深度检测的窗层。图中仅为主体和窗层，屋面绿化另作数值检查。每组列序见图上方。

## 实测与处置

1. [入口梯段](views/Landing.svg) · [栏杆根部](views/Sill.svg) · [远档补阶](views/Steps.svg)  
   原近中档最低块底面高 0.15 m，栏杆轴线在踏步外侧 0.15 m，近档六柱均以 0.60 m 为底，中档缺柱。远档整个梯段缺失。试件保留七级踏面和原宽 3.10 m，扶杆各向内移 0.175 m，近中柱脚依次落在 1.65、1.25、0.65 m。两档各 510 个接触样本全命中。末块下缘延到零面，每档 7,565 点从全离地或缺失变为全接地。每档 25,543 个踏面和 25,543 个踢面测点全中，未虚构第八级。远档楼梯采用单坡底面，立杆和扶杆使用间隔 28 mm 的双侧片，每根立杆两侧各 119 次侧向测量均命中。薄边与正端视角仍应在编辑器复查。最低踏面距局部零面仍为 0.45 m，真实下接铺装未定。
2. [连廊交界](views/Ribbon.svg) · [幕墙正反切档](views/Front.svg) · [折面压条](views/Fold.svg)  
   用窗框、墙带和廊顶的实际边界复原第 9、10 跨（零起算）。近中各 95 个碎窗面与对应 95 个背板面各归并为 20 面。每档 32,830 个局部双命中点，近中各补回 207 处缺口。全楼每档另查 50,232 个窗后样本，全有支撑。西侧折面用同一个平移量保持交线。中远双向各 67,620 次投影均命中，最大 UV 分量差 0.00005889，阈值为 0.0001。旧中档与试件之间两方向仍分别有 10 / 5 个采样落在重切边缘外，详见 windows 最后两项。
3. [北窗回退](views/Return.svg) · [绿化围边](views/Beds.svg)  
   按中档恢复 0.38 m 窗洞进深和四边收口，南墙 11 竖 4 横压条及北墙分区重投影到 1024 图集的闲置区域。保留 8 像素扩边，并查原 UV 至少 6 像素保护带。三座绿化池改用远档斜边，外缘恢复至 15 m。每档检查 1,764 个边点，另查 12,096 个绿化背托样本，间距 15 mm，未检测到绿化上方穿面。
4. 保留重合区的一份表面，在另一份上沿原平面及 UV 裁切。近中档增面主要来自分割窗框交叉处。逐一核对 1,446 / 1,261 个受影响的旧三角面，最大未覆盖面积小于 0.00000001 m²。主体同向检测采用面距 0.02 mm、交叠面积大于 0.0000001 m²。仍有 200 / 181 / 4 对反向装配接触。近中档梯段和栏杆独立闭合，裁过的装饰表面及远档薄片有开放边。整楼按索引仍有 8 / 8 / 2 条多面共边，须在 Blender 检查。

## 仍需观察

两套地面网格上，中远相同投影内跨越 5 cm 接地阈值的区域从 0.14620 / 0.29240 m² 降至各 0.01392 m²，余量对应入口两条竖框。单侧丢失的接地投影为 0.48038 / 0.53607 m²，主要是细框厚度。高于 2 m 的共投影屋面中，大于 1 m 的换档差从 4.04492 / 7.88795 m² 降至 0.37595 / 0.56392 m²，集中在连廊上方的平面化窗框。高俯角部分窗面仍有跳变，最差标准机位窗面 IoU 由 0.55544 降至 0.54476。没有把平均改善当作全机位通过。

## 复验方法

输入为完整候选 `20261227-terraces-and-distance` 对应的单栋文件集。按所属学校的完整清单在独立目录重建，`FULL` 指向含学校子目录的完整根目录。先检查原始成员摘要。不要顺序叠加其他独立试件。输出目录预先不存在。以下命令在本目录执行。工具环境为 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js、Blender 4.3.2。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
mkdir -p work/current/Chicago
cp -R "${FULL:?}/Chicago/SaiehNorthPavilion" work/current/Chicago/
python "$P/delta.py" apply work/current work/trial patches
node measure.mjs work/current work/trial SaiehNorthPavilion
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

已用 JavaScript 重建并逐成员复读两份 ZIP，保留全部 PNG 和共享设置。对照源的字节数和摘要与独立清单完全一致。差量内是有实体数据的 Zstandard 替换帧，应用后检查原件与结果 SHA-256。ZIP 与目录大小都按单资产计，审查用图片和脚本不随资产安装。变更试件仍需按上述步骤运行原生打包与 Blender 回导，任何不符都应保留原候选。

仅在独立获准的 CS2 Editor 和游戏中验证。保持单一同名资产、同级全部 PNG 和 settings，检查平地与斜坡、日夜、接地、碰撞、栏柱双侧、踏步底缘、廊顶交接与俯视玻璃和正反切档，再保存测试存档并重载。记录版本、日志、视距和同机位截图。未发布，游戏验收仍为 0/153。
