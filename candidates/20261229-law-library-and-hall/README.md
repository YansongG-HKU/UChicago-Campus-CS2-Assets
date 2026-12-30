# 芝大法学院 · 教学楼折板檐底和图书馆折面窗

沿用[教学楼技术树](../20261227-chicago-windows-and-vertex-frames)、[折面图书馆](../20261227-law-library-corner-walls-and-ribbons)的独栋坐标和出入口。校方的[法学院沿革](https://www.law.uchicago.edu/news/building-future-strong-foundation)及[图书馆扩建记录](https://www.lib.uchicago.edu/law/about/facts/)用于识别建筑体量。标高均相对本楼局部原点。场地高程、竣工尺寸和 [Law Quadrangle 组合](../20261120-law-review)的接口仍需独立核验。

| 独立导入件 | 近 / 中 / 远主体三角面 | 每档独立窗面 | ZIP 前后（字节） |
| --- | --- | --- | --- |
| [教学楼](evidence/LawClassroomAdministration.json) | 7,493 / 3,959 / 500 | 1,400 | 709,324 → 542,519 |
| [图书馆](evidence/DAngeloLawLibrary.json) | 11,774 / 3,110 / 486 | 1,010 | 803,534 → 760,308 |

合计 1,512,858 → 1,302,827 字节，减少 210,031 字节。图像、脚本和历史对照未计入单楼。按[建筑导入规范](https://cs2.paradoxwikis.com/Asset_Pipeline%3A_Buildings)分别列主体、窗层和水面。含附层的远档合计分别为 1,902 和 1,496 面。每楼三档窗层逐角 UV 摘要相同。两栋均保持现有贴图尺寸、相对文件名和共享 settings。新增及改写 FBX 的 UV 在单精度与模拟半精度下无零面积或翻转。远档主体分别检查 UV 重叠、物理相接和共面重叠。背面检查在不透明主体上执行，每楼 24 方位 × 6 仰角，列出首个背面命中及剔除背面后完全漏空的样本。

## 教学楼

- 在现有圆厅 13.50 米外墙半径和折板 14.05 米外沿之间补齐檐底，沿直墙切去交叠部分。原三档分别重测外圈 2,279 个点，底部首先命中背面的有 2,243 / 2,243 / 2,279 个。现在三档全部先命中 5.80 米檐底。保留 12 道径向屋脊和交替的折板高低点。远档峰顶回到约 8.10 米，沿脊向外渐收。每档 1,680 个径向点，远档相对参考棱线仍低约 0.7 至 92 毫米。
- 保留原池底贴图与三份水面 FBX。每档 2,400 次池底、2,400 次池缘、960 次门槛采样，分别命中 0.08、0.28、0.08 米。水面自身为 0.16 米，每档另计 2 面。水着色和通行未实测。
- 中档 20 组平面窗背衬按轴线合并为远档 40 个三角面。裁掉伸进圆厅和门侧实体的玻璃，将窗端和背衬沿墙长各收回 18 毫米。三档原始窗层为 1,440 / 1,440 / 1,470 面。与主体的贯穿交线 17 / 17 / 60 → 0 / 0 / 0。每档 50,400 个背衬测点无失托。三段内向短窗沿法向被相邻翼楼遮挡，保留斜向可见性的实机复查。
- 48 个同镜方向的中远档窗投影平均交并比由 89.25% 升至 94.88%，窗深差超过 5 厘米的共同样本由 63,688 降至 0。近中窗投影交并比约 83.33%，仍受近档竖梃密度影响。远档主体离地孤立组 19 → 0。加密的 144 视角从 151 个首命中背面、40 个漏空降至各 0，改后计 2,592,030 个投影样本。
- 近中圆厅分别用 96 和 24 条边，接地分类差仍约 4.93 平方米。中远档的地面分类差为零。两处圆厅外侧凸件保留正面，背部按三角截面收进墙体，中远档最低点相差超过 5 厘米的离地投影均值约 0.082 平方米。这里的投影面积随采样偏移变化。

## 图书馆

- 清掉 4.50 米处相向重合的整块底面和楼板顶面。按原折面角点重建 35 块挑檐底，共 22.50 平方米。三档各 5,355 次向上采样均先命中正面。三处门框的远档背缘回到 19.06 米，并补齐 24 个背面。每档门柱 4,176 点、门楣 1,500 点均有命中。远档保留平直门框，近中档保留菱形截面。
- 台基半宽由 18.504 收回 18.500 米，侧翼同步收口。四个偏移网格的中远接地分类变化均值由约 0.932 平方米降到 0。每档 8,619 点复核三道踏面，局部标高 0.167、0.333、0.500 米。高于地面的转角竖梃仍有最多两个网格样本偏差。
- 72 格底层窗检查原 UV 后再合面，最大映射误差低于 0.00000005。裁掉投进侧翼实体的部分，折面玻璃在横带和竖梃处收边。窗层从每档 1,146 面降至 1,010 面。位置按 0.01 毫米精度存储，单角修约最大 0.008 毫米。原贯穿交线 2,936 / 950 / 132，现为 96 / 0 / 0。近档剩余 96 条逐一归属 12 个门把手金属短接件，每件 8 条，保留穿门固定。三档每档 66,660 个后向测点均有支撑。近中档窗投影交并比 99.41% → 99.95%，中远档 95.54% → 95.75%。
- 主屋面仍为 21.30 米。保留近中档高出 17 厘米的 35 条窄竖梃。远档受主体预算限制，仍省略外挑细梃。以梃顶投影为基准的 7,350 点中，远档 4,006 点在主体轮廓之外，其余可能先命中屋面或更低的台基。这项差异仍需在真实切档距离观察。改后 144 视角计 10,073,640 个主体样本，未发现首命中背面或剔除后漏空。

两栋的共面检查只对远档主体给出完整复测结论。未据此认定近中档水密、碰撞合格或室内映射效果正确。

## 同镜对照

共 135 幅图。每行使用相同的正交镜头和固定光向，将 FBX 正面按 BaseColor 的透明度投影。每像素四次采样，独立窗层以蓝色标记。图中不包含地形、动态日照、材质视差或引擎切换。

### DAngeloLawLibrary

[折面、北立面和屋顶轮廓](views/DAngeloFolds.svg) · [折面底缘和下层挑出部分](views/DAngeloUnderside.svg) · [三门的框架和镶嵌深度](views/DAngeloPortals.svg) · [保留把手与穿门的金属短接件](views/DAngeloHandles.svg) · [侧翼下层玻璃与端头](views/DAngeloSides.svg) · [实体窗梃与远档简化的边界](views/DAngeloRhythm.svg) · [北门台阶与高差](views/DAngeloSteps.svg)

### LawClassroomAdministration

[中档与远档的庭院全景](views/LawClassroomCourt.svg) · [折板、径向屋脊和外沿](views/LawClassroomFold.svg) · [各档檐底封口和侧向遮挡](views/LawClassroomRim.svg) · [转角和玻璃退进](views/LawClassroomCurtain.svg) · [三个北门、门槛和墙基](views/LawClassroomSteps.svg) · [圆厅与直墙交界](views/LawClassroomWall.svg) · [三档窗面和沿池立面](views/LawClassroomGlass.svg) · [原池壁与池底，水面单独核验](views/LawClassroomPool.svg)

## 独立复验

输入锁定到草稿 `ce3f781a52757f51948d95553b34a9b82b76671e`。先按[技术树说明](../20261227-chicago-windows-and-vertex-frames)重建完整候选，将包含 `Chicago` 子目录的根目录设为 `FULL`。请保留所有原件。按[差量清单](patches/manifest.json)检查每个原始输入哈希，直接重建本批版本。对照件分别重建到空目录。参阅[来源](source.json)、[成员](members.csv)、[四组错位测量](grades.csv)和[最终哈希](index.json)。

以下步骤需要 Python 3.12、zstandard、zlib 1.3.2、NumPy、Pillow、支持 Math.f16round 的 Node.js 和 Blender 4.3.2。在本目录运行，输出目录必须是新建目录。压缩器版本可能影响 ZIP 摘要。

```sh
set -eu
P=../20261227-chicago-windows-and-vertex-frames
mkdir work
mkdir -p work/current/Chicago
for a in DAngeloLawLibrary LawClassroomAdministration
do
  cp -R "${FULL:?}/Chicago/$a" work/current/Chicago/
done
python "$P/delta.py" apply work/current work/trial patches
node --max-old-space-size=4096 measure.mjs work/current work/trial DAngeloLawLibrary
node --max-old-space-size=4096 measure.mjs work/current work/trial LawClassroomAdministration
python "$P/pack.py" work/trial index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python "$P/scan_blender.py" -- work/trial work/cache index.json .
python check_return.py work/cache work/sizes.json
```

本批在云端用 JavaScript 完成真实文件的解码、导出、压缩、重新解析及图像测量。技术树沿用已记录的 Blender 回导摘要。独立试件使用其导出记录。新试件仍需按上方命令完成原生工具重放、Blender 回导和 CS2 验收。

仅把试件的 ProjectFiles 与 settings 放入独立授权环境。记录导入日志和哈希，检查平地、斜坡、日夜、双向切档、窗光、入口、碰撞以及保存重载。三校 Editor 和游戏实测保持 0/153。未合并或发布。
