# 芝大校园、组合楼群与雕塑缺件

本次覆盖 88 栋建筑及 1 件道具。候选共 1,149 个文件，含 554 个 FBX、506 张 PNG、89 份设置。
Blender 逐一回读了 554 个 FBX。86 组带有进一步观察项。**全套尚待游戏 Editor 导入和保存重载。**

[来源版本 699f3709](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/commit/699f37093bc78d1172a2c880853b0f6d20cf1a0f) · [跟踪 #4](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/issues/4) · [草稿 PR #5](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/pull/5)

## 核查顺序

1. 按[来源清单](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/source-ledger.json)核对纳入的文件及摘要。另校验了 52 份历史增量。旧版记录保留用于比对。
2. 查阅[模型表](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/models.csv)、[窗面表](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/windows.csv)、[玻璃、草地和水面表](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/surfaces.csv)、[主体表面复核](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/finishes.csv)、[汇总](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/validation.json)。完整下载包在 `QA/` 提供相同记录。`models.csv` 中的 `directory` 给出相对路径，`observations` 给出复查项目。空表仅有表头。
3. 查看文件前后变化。建筑主体 LOD1 的三角面数严格低于主体近景的一半，LOD2 至多 500 个三角面。独立网格另列，不能把主体面数当成整件开销。道具单列。
4. 从 Harper 试导入，检查组合楼群的拼缝、共墙、灯光、窗面和视距切换。留存单件及拼装视图。按照[官方导入流程](https://www.paradoxinteractive.com/games/cities-skylines-ii/news/adding-custom-assets)选择项目、资产目录和匹配的预设。在隔离项目中保留相对目录、共享贴图和 `settings.json`。在跟踪单记录游戏版本、预设、导入日志、截图及保存重载结果。

本次排除整件 `Rosenwald_GeologistMotto`。缺主模型、LOD1、LOD2 和 BaseColor，另有 4 张贴图与 1 份 `settings.json` 隔离。仅在所有文件与来源摘要匹配后重做该件。可核对以下两个归档中的任一份。

- `CS2-Independent-Sculpture-Prop-Model-QA-20261224.zip` · SHA-256 `6b49067c08a9cc94689f114e2f8fc0e6674008142523712919e6f1bb1fb65199`
- `Chicago-remaining-verified-input.zip` · SHA-256 `3da2dbd3ce17586cf8689479bc7c3adb191ce74c121c704a38a4e7a3916000c2`

增量清单还给出优化候选归档摘要 `893bbd1ba3e2203ccabf55dfb8257809bc70e27c3faa9fe4f392f2581296f38d`，可用于定位线索。未取得该包，不能据此认定缺失的原件都在其中。

18 组楼群的场景定位另行复核。[超差位置](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/assembly-residuals.csv) 对照源网格与本轮候选，逐行列出原场景坐标、近邻三角形与距离。

## 拼装专用模型

单独摆放请始终使用 `Ready/Chicago/`。[摆放坐标](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/assembly-poses.csv)保留 18 组的原始位置。先按 `yaw_degrees_about_Y` 绕 Y 轴旋转，再加上三轴平移，单位为米。拆散、移动成员或更换版本后，邻楼不能保证继续覆盖裁掉的共墙部分。

[接缝表](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/assembly-joins.csv)给出每组每档的计数和对照。6 组共 13 个层级用 15 个独立回读的替换 FBX，相邻构件间的冲突采样由 672 降到 0。2,925 次整组轮廓对照没有丢失或增加像素，也没有超过 1 毫米的可见深度变化。233,490 个窗后探针保持支撑状态。[位置与检验明细](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/assembly-joins.json)还记录 18 个原始冲突位置、镜头和相交面编号。这些数字反映固定相机的几何检查，不能预测全部观察角度。

- 从模型下载包中单独解压 `QA/assembly-ready.zip`。每个楼群有自己的相对目录和共享贴图依赖。一次使用一套，不要与单体版混用。
- 从 Git 还原时，`assembly-options.zip` 只含差异。以 Tower 为例，用共用工具在不存在的目录 `Tower-review` 生成整组。命令逐件校验输入、替换项和依赖。

```sh
python assembly_option.py QUALITY Ready/Chicago Tower Tower-review
```

Harper 仍有 24 个场景点位于邻楼立面，CampusNorth 仍有 4 个场景点与窗面外沿相距约 36.5 毫米。两处在输入中已存在。保留两处目检标记，不能把接缝冲突清零视为场景完全贴合。

## 补充视角

[分层复核](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/perspectives.csv)从首轮表面修复后开始。单体共设 168 个补充视角，包括 72 个 768 像素视角。先做几何相交检查，没有同向重叠对的主体可直接排除。单体冲突采样 2,205 → 0。87 个层级有补修，另做 19,575 次补修前后轮廓对照，最大可见深度变化为 0.14285 毫米。 整组取景下，成员自身的冲突为 1,460 → 0。按实例分开计数。 部分视角也用于方案选择，和下面的复测有重合。不要将两组数字相加。

## 数值精度与切线

[逐文件结果](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/precision.csv)包含 569 份 FBX 检查，其中 15 份仅供指定组合。核对原始平滑层长度、法线和已有切线数据。局部坐标和 UV 分别模拟转为单精度，检查三角形面积和朝向。未检出坍缩或翻转。 对 11 个主体文件的 101 个角点，按当前面的 UV 和角点法线补齐原为零的切线与副切线。单独核对这一步的位置、面索引、法线和 UV，未改变这些数据。 最短边小于 12 微米且两倍面积小于 0.0001 平方米的三角面共 481 个，需检查导入器有无自动焊接。

作为敏感性检查，若进一步把 UV 直接量化到半精度，27,133 个三角面的 UV 会退化，另计 619 次朝向翻转。未确认 Editor 会做这种量化。原始 UV 保持现有精度，实机需近看小窗、细格栅和石材接缝。

### 远景窗面

11 栋楼的 `_LOD2_Win` 从 8,481 个三角面减至 8,066 个。移除的 415 片在不透明封闭构件内部。用 FBX 双精度坐标、文件坐标转单精度、世界坐标转单精度及两次舍入分别核实，并检查从内部到外部的视线。开放墙体、裁切透明贴图、局部受挡以及仅在有限角度看不见的窗面不据此删除。

保留窗面的坐标、法线及 UV 逐角相等。近中景和主体网格不随这次精简变动。[逐栋记录](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/validation.json) 的 `culled_windows` 列出独立文件摘要、原始及保留面数和证据。`enclosures` 每行为精简前的窗面编号、封闭构件最小主体面编号、构件面数及四次检查得到的最小间距下界（米）。索引从 0 计。进入 Editor 后仍要核对内院、凹窗、透明过滤和夜景切换。

楼栋 | 原远景窗面 | 保留 | 剔除
--- | ---: | ---: | ---:
`CampusNorthResidential` | 3762 | 3590 | 172
`GordonParksArtsHall` | 228 | 208 | 20
`InternationalHouse` | 1478 | 1476 | 2
`MaxPalevskyCentral` | 300 | 292 | 8
`MaxPalevskyEast` | 432 | 384 | 48
`MaxPalevskyWest` | 306 | 272 | 34
`NeubauerCollegium` | 299 | 217 | 82
`RatnerAthletics` | 575 | 562 | 13
`RobieHouse` | 275 | 243 | 32
`SunnyGymnasium` | 546 | 543 | 3
`TaftHouse` | 280 | 279 | 1

## 角点法线

[逐文件测量表](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/normals.csv)逐一检查了 569 个 FBX 的 16,966,668 个三角形角点，包含适用的楼群替换件。三角形的平均法线可能掩盖一个朝内的角点。按每个角点分别计算单位着色法线与所在面单位几何法线的点积。

本轮在 3 个文件中修正 229 个朝内角点。对曲面保留切平面内的方向，在接近 90° 时将点积下限设为 0.02，给导入误差预留超过 1° 的空间。另有 27 个原本朝外但过于接近切平面的角点作小幅调整。总计调整 256 个角点，重算 256 对已有切线与副切线。修改前后位置、三角面、UV 和材质绑定一致。

最低点积在源数组为 0.020000，单精度模拟为 0.020000，Blender 重新导入为 0.007722，均为正值。这是本次离线质量标准。请在 Editor 转动光源，检查雕塑细节、转角暗斑及远景切换。

## 表面与遮挡

主体以调整表面前的版本作对照。在 25 个 512 像素视角和 32 个 640 像素视角中检查同向、局部距离不超过 0.02 毫米的重叠三角面。桥体另看下方。检查接近可见表层的采样点，标出基础色通道差至少 12 或法线差超过 5° 的冲突。同一视角中相同像素只计一次，再按视角和主体累计。

- 共检查 267 个主体层级，修订 187 个。上述冲突采样数由 4,514,615 降至 0。
- 修订处另用 96 个视角复测，桥体用 144 个。加测冲突 0 次。修订前后轮廓一致，深度变化超过 1 毫米的采样为零。部分加测视角用于修订取舍。
- 窗后正向支撑在 3 米内命中 8,956,685 / 8,956,685 个探针。没有窗面时两项均为零。遮挡、背面命中、透明过滤、地基和光照仍需实机复查。

## 下载与重建

仓库保存了[增量索引](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/model-qa/20261226-strict/quality/20261226/payload/index.json)和 `changes.zip.partNNN` 分片。分片需要匹配的输入，不能直接导入。维护者可在 [GitHub Releases](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/releases) 查看未发布的草稿文件 `CS2-Chicago-20261226.zip`。草稿只供有相应仓库权限的协作者使用。请选择与此版本同名的所有编号分卷和 `.parts.json`，其他版本留作回退。

从[共用工具](https://github.com/YansongG-HKU/Columbia-CS2-Assets-Next/tree/model-qa/20261226-strict/tools/cs2_models)取同一分支的脚本，以下命令在该工具目录执行。`QUALITY` 表示此仓库的 `quality/20261226` 的实际路径。校验下载包需要 Python 3.11 或更新版本。独立地从 Git 获取索引，勿以包内索引自证。

用 GitHub CLI 或从草稿下载后，在同一目录合并文件。把 `FULL_SHA256` 替换为本版草稿或 PR 所列完整 ZIP 摘要。在包含同名 ZIP 的目录中合并会被拒绝，已有完整包时从第三条命令开始。

```sh
gh release download model-qa-20261226-strict -R YansongG-HKU/UChicago-Campus-CS2-Assets -p "CS2-Chicago-20261226.zip.*" --skip-existing -D .
python join_download.py CS2-Chicago-20261226.zip.parts.json FULL_SHA256
python delivery.py QUALITY CS2-Chicago-20261226.zip
python replay.py verify QUALITY/payload Ready/Chicago
```

后两条分别校验包内文件及复核记录、解压后的模型目录。若持有来源清单所列的 `reference/` 或 `separated/` 原件，在单独环境安装 `zstandard==0.25.0`。用包含这些目录的路径替代 `INPUT`，向不存在的 `OUTPUT` 恢复。

```sh
python replay.py restore QUALITY/payload INPUT OUTPUT
```

当前记录只覆盖文件与离线几何。游戏内表现、可玩性、帧耗与发布均待验证。
