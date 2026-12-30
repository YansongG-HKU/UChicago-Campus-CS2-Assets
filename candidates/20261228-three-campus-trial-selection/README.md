# 三校逐件复查与试导入清单

这份快照从三份完整候选中选出 115 个原包，并给其余 38 件各选一个独立试件。合计 119 个独立建筑与宾大 Quad 34 段。所有模型都保留原件的副本或重建清单。新增试件不增加建筑计数。Editor 和游戏实测为 **0/153**。这套组合供审查使用。

| 输入草稿 | 项 | 独立试件 | 替换 FBX / PNG | 压缩 MB | 解包 MB | 其中压缩估算项 | 远档含附层超过 500 面 |
|---|---:|---:|---:|---:|---:|---:|---:|
| [芝大](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/5069b1a01968a88b59da06a119326c00f26c4afd) | 88 | 31 | 130 / 69 | 455.14 | 488.99 | 6 | 71 |
| [哥大](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/00c62c4f09faa4f98f3d600ab8b8ba2ef18bc7d1) | 19 | 4 | 15 / 10 | 196.04 | 206.85 | 1 | 18 |
| [宾大](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/f34b124e5906bc024e062b27a620f613b0f124fc) | 46 | 3 | 3 / 3 | 316.45 | 329.65 | 1 | 22 |

按十进制计量。ZIP 共约 967,633,687 字节，较完整候选少约 17,330,432 字节。最大单件 Rockefeller Chapel 为 24,789,285 字节。小件不填充。原生场景、对照图与检查脚本另存，游戏实际生成体积和显存占用未测。145 项附 ZIP 全哈希，另外 8 项保留压缩估值，未补填摘要。估值项为 Haskell Hall、ISAC、Mandel Hall、Reynolds Clubhouse、Social Sciences Research、Stuart Hall、Earl Hall 和 Franklin Field。

## 检查结果和适用范围

- [选版表](selection.csv)列出局部米制最低及最高顶点、三档主体及总面数、体积和交付阶段。高差按较近档减较远档。最大相邻最低点差仅约 0.031 毫米，不能由此排除局部悬空、开放底面、错误高程或坡地穿插。此时 Kent Chemical Laboratory 和 Wieboldt Hall 中远档顶高差仍为 1.20 和 0.65 米。后续试件需要独立核对。
- [987 份网格](fbx.csv)按 FBX 分列原生单位、三角面、UV 摘要和测试来源。完整候选中 15 件的半精度 UV 零面积风险合计 7,626 面。所选试件按导出记录重新汇总后为 0。此列是数值模拟。贴图接缝、材质和夜景仍需看实机。引用列来自原件，所列同名 PNG 必须存在。新增候选的 Blender 回导与材质行为另查各件证据。
- 远档主体均不超过本项目的 500 面控制值。另有 111 件加窗、玻璃、草或水后超过该值。Booth Harper Center 为 500 + 4,816 + 352 面。Billings Hospital 为 253 + 5,186 面。切档与性能核验要含全部附层。
- [全部成员](files.csv)锁定 2,671 份文件，其中 1,531 个 PNG 和 153 个 settings。[230 个替换文件](deltas.csv)共 70,055,538 字节的压缩差量。只接受表列前件，验证压缩字节和输出文件各自的 SHA-256。禁止同一资产串联替代试件，也不把 LFS 指针计入资产。
- 选用 [Baker 独栋](../20261228-baker-archive-pair/) 和独立住宅。固定组合另按该页的住宅清单、原场景摘要和摆位操作。不要将固定版餐厅单独导入。庭院与采光窗的实景高度仍无充分依据。[Hill](https://github.com/YansongG-HKU/Penn-CS2-Assets/tree/f34b124e5906bc024e062b27a620f613b0f124fc/candidates/20261228-hill-complete-archive) 含完整法线贴图。[哥大六栋](https://github.com/YansongG-HKU/Columbia-CS2-Assets/tree/00c62c4f09faa4f98f3d600ab8b8ba2ef18bc7d1/candidates/20261228-six-glass-verification)的 12 份近中档独立玻璃已按表列版本去掉普通贴图引用。
- [原始检查](../20261228-three-campus-review/)保留完整候选栅格测量和首个异常位置。试件修复后应使用对应目录里的新测量。不能把完整候选的旧面积写成替代件的结果。

## 在新目录复现

[inputs.json](inputs.json) 中列出输入提交、完整候选名称和逐件替代目录。芝大取包含本页的草稿版本。其余仓库按上表锁定。先按各完整候选说明还原到同一根目录 FULL，目录下应有 Chicago、Columbia 和 Penn。原包 SHA 必须符合 [members.csv](../20261228-three-campus-review/members.csv)。用 Node.js 20 以上和仓库已有的 Python、numpy、Pillow、zstandard 与匹配的 zlib 版本。

```sh
node verify.mjs "$CHI" "$COL" "$PENN"
python assemble.py "$FULL" "$TRIAL" "$CHI" "$COL" "$PENN" --zip
node verify.mjs "$CHI" "$COL" "$PENN" "$TRIAL/models"
```

仅复验小组时在第二条加多个 `--asset Penn/HillCollegeHouse` 之类的参数，另取不存在的输出目录。第三条用于全量验证。新文件在临时目录内写完、逐件回读无误才移到目标位置。启用 ZIP 时按仓库的打包器核对已有 ZIP 摘要，估算项在 receipt.json 中获得实际数值。当前已执行选版表生成、差量字节复查与一部分独立包重建。原生 Node 命令与整套 Python 组装命令尚未在同一环境下运行。

## 小范围试导入

[pilot.csv](pilot.csv) 含 18 件共 126 份 FBX。每档有来源提交、文件名和完整哈希、原始单位、目录、settings 哈希、原 PNG 名单。三份表列候选版本同步使用。只在独立获准的 CS2 机器新建试验工程。

1. 先在 Blender 回导实际输出，核对米制尺寸、位置、法线、UV 和相对路径。各件的素材目录保持同级 PNG 和共享配置，勿按 FBX 单位再乘一次缩放。
2. 依照 [Paradox 的 Asset Importer 说明](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)（2026-12-28 复核），在 Editor 设置 Project Root，逐件选表内 Assets Folder，选择适用的预设后导入。仅放一个同名版本，记录版本、资源名及日志。
3. 先看 Hill 北缘、Baker 独栋门槛和住宅连桥，再测哥大六栋的玻璃与灯光。芝大检查 Swift 塔尖、Harper 和 Saieh 背面、Mitchell、Mandel、Hutchinson、Reynolds 四件间接缝。宾大补测 Franklin 看台、Quad Memorial Tower。
4. 同一机位依次在平地和坡地检查昼夜、近中远双向切换、玻璃遮挡、碰撞、地坪接缝与入口通行。保留游戏版本、实测距离、截图和存档。保存后重载复看，再扩到剩余各件。不得上传或发布。小组结果不能推及其余建筑。
