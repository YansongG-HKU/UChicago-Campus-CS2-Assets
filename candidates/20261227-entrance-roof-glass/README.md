# Baker Dining · 连续屋面与住宅接缝

[入口与立面](views/BakerDining-entry.webp) · [屋面同镜](views/BakerDining-roof.webp) · [控制点与断面](controls.json)

- 依据[坡屋面校核](../../docs/baker-dining-roof-and-lightweight-review-20261119.md)的分段函数，在三档主体、窗和绿化共九个 FBX 中重建。原顶点在模型高度 3.70 米以下的位置不变。三档主体各增加 16 个三角，窗层各保留 28 个，绿化按坡面从 60 减至 23 个。远档主体 266，含附层 317。每档八个设备底角嵌入约 25 毫米，绿化高出屋面约 15 毫米。每档 1,170 个采样位置的五类贴图读值未变。复验针对新建的闭合主体壳，整件近档仍有原有的 132 条开边。
- [历史铺装与屋面控制点](../../docs/baker-dining-court-and-clerestory-evidence-20261119.md)按同址 DSM−DTM 换算。主屋面第四点从 5.80 米修订至 8.92 米，比资料低 0.064 米。庭院三个位置仍暂留 5.80 米，比资料分别高 0.924、1.132、0.794 米。2025 正射与 2022 标高有时间差，平面配准 RMS 约 0.53 米。没有据此硬切庭院、推算玻璃上下缘或填平花园。采光窗断面与铺装的绝对标高待核。
- 独栋保留全部外墙。使用已校验的 `CampusNorthBaker_seam.blend` 布置矩阵，将两个资产的实际 FBX 同场回读。三档各有约 125.312 平方米反向贴合。只在[固定组合](paired/lock.json)中允许每档去掉餐厅侧两片，由住宅承担该墙面。组合版本各档在 30 处复验有住宅承接，共 90 处，反向共面交区为零。与斜向收边相交的探针另列在[组合结果](paired/probes.json)。没有据此删除收边。该版本不能单放、旋转相对位置或换住宅网格。
- `python apply_pair.py work/changed work/ref work/assembly` 只在完整住宅哈希与原矩阵一致时生成两件测试目录。需按 `placement-metres.json` 在 Blender 米制世界坐标中复验。它不自动创建游戏内组合。住宅或任一变换变化后必须重新检查。

## 复建与检查

输入为[上一版全校参考目录](../20261226-roof-reference)，锁定提交 `d9f954cc0e4c8117abd3a5009a7e8328eda6cd9e`。先按前版 README 还原到 `work/ref`。每一份输出都用不存在的新目录。差量仅生成上表或本页涉及的独栋。替换时按整栋文件夹选取，其余沿用上一版。原件不变。

```sh
python delta.py apply work/ref work/changed patches
python pack.py work/changed index.json work/zips work/sizes.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python scan_blender.py -- work/changed work/cache index.json '.'
python shading_audit.py work/cache work/shading.json
```

使用 Python 3.12、NumPy、Pillow、zstandard 和 zlib 1.3.2。重建前后逐文件校验 SHA-256，压缩后重开并校验每个成员。Blender 4.3.2 禁用自动执行和图片搜索后按同目录引用重开。近中档共享图由 settings 文件解析。几何、UV、单位及法线见[逐件记录](records)，保留各文件原单位并按世界米比较。半精度列表示模拟结果，实际顶点精度和压缩策略需引擎复核。

[体积及三角数](assets.csv) · [差量清单](patches/manifest.json) · [制作记录](changes.json) · [同镜参数](cameras.json) · [制作与专项检查源码](tools)

草稿待验。按[官方导入指南](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)在获准安装 CS2 的独立测试机上导入单件，检查平地、斜坡、昼夜、近中远切换、玻璃、接缝、接地与碰撞，保存并重载。此批未进行 Editor 或游戏验收，三校仍为 0/153。
