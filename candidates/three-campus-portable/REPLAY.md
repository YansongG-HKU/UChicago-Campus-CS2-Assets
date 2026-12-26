# 重建与复核

所有命令在独立 Linux 工作目录执行。固定原型测试环境采用 Python 3.12、NumPy、Pillow、zstandard 0.25.0、Blender 4.3.2、Git 和 Git LFS。保留 Python 断言。需要真实 Git LFS 实体及足够临时空间。程序不重置工作树，不向远端写入。若某个 LFS 对象不可用，先保留失败信息，再核对仓库权限与摘要。

## 输入

从三份本地仓库读取下列固定提交，保留含这些提交的分支。请使用相应草稿的工作树，宾大与哥大工作树的原图须是实体，留有 Git 根级 LFS 属性以便 git archive 读取。芝大还需已经核验的 20261013 树。采用这些版本仅表示可复现实验的选择，保留同一建筑其他历史或独立候选。

| 校园 | model-qa/20261224-shared-textures | 本次叠加 |
|---|---|---|
| Chicago | 699f37093bc78d1172a2c880853b0f6d20cf1a0f | 72 项合包记录，另 15 项 model-stage/20261224 原包，Kent 沿用技术树，局部修改 Baker |
| Columbia | 1590175edd5d3a1910372100e853c3d76fa48332 | 19 项，取 9f7c54b9511ebd3d55550f8276533f14c73e24d6 的 Low 及两楼色块试件 |
| Penn | 2b4d7993b8e481ac3984e2cf23857b9e95e8d138 | 46 项，采用 3b495fb89e9ca46c80038431d2b1d49bcabb7401 的 30 段和 4 栋局部修补 |

合包含独立雕塑和灯具，用作查找共享贴图的来源，未把这些道具加入 153 项。CANDIDATE-MEMBERS.json 中实际还原的 FBX、PNG 及设置为芝大 870/874、哥大 442/446、宾大 799/799。缺少的是 Rosenwald_GeologistMotto 的三份 FBX 和一张底图、ColumbiaAlmaMaterScan 的 LOD2 和 RodinThinker 的三份 FBX。已保留原名及 SHA 的诊断输出，未使用非匹配版本填补。建筑所需文件全部匹配。Kent 从公开基础包和两层更新生成的树读取，技术树及原树的该项输入摘要相同。未据此声称取回未提交的工作区。

## 操作

在包含三个仓库的上级目录运行。下面示例给出空目录重建方式。若已经有经核验的树，直接指定其路径。哥大和宾大选择性补图仅需下列范围，保留各仓的 model-qa 提交以及对应 Git LFS 支持。

```sh
u="$PWD/UChicago-Campus-CS2-Assets"
c="$PWD/Columbia-CS2-Assets"
p="$PWD/Penn-CS2-Assets"
t="$u/candidates/three-campus-portable/tools"
git -C "$c" lfs pull --include='LewisohnHall/textures/*,PupinHall/textures/*'
git -C "$p" lfs pull --include='QuadFitler/textures/*,QuadMagee/textures/*,QuadMcClelland/textures/*,QuadMcKean/textures/*,QuadMorgan/textures/*,QuadMorris/textures/*,QuadNewYorkAlumni/textures/*,QuadRodney/textures/*,QuadSmith/textures/*,QuadSpeakman/textures/*,QuadWilson/textures/*'
python "$u/updates/20261013/reconstruct.py" --download-base --work "$PWD/chain"
python "$t/prepare.py" --chicago "$u" --columbia "$c" --penn "$p" --tree "$PWD/chain/Campus_Strict_20261013" --output "$PWD/run"
```

[基础包说明](../../updates/20261013/README.md)。运行目录必须全新。对前一命令添加 `--only Chicago/BakerDining Columbia/LowMemorialLibrary Penn/QuadAshhurst` 可以只生成指定 ZIP，仍会先还原三校原料。输出在 `run/Delivery/archives/学校/资产.zip`，另有 `Delivery/folders` 和 `Delivery/archives.json`。每份 ZIP 含导入前的独立模型文件。单独试用芝大样包可直接解压 [BakerDining.zip](pilot/BakerDining.zip)。patches 下的三份 ZIP 只装差量，不能直接导入。

- 程序按各母包索引恢复物理成员，再把每个跨目录别名落实到本地命名的 PNG。仅同角色且与近档完全相同的中档图复用本地别名。所有原始 PNG 字节在图集局部修补之前按摘要核验。保留原有未改动字段。
- 第二步仅重写 FBX 内已解析的贴图字段并核对完整 typed tree。独立底包在 `run/Normalized`。与旧的 continuation、completion 或 closeout 试件并列保存，不顺次叠加这些不同版本。
- 最终差量以独立底包为字典，按 [index.json](patches/index.json) 校验原件、差量和输出。Irvine、Steinberg–Dietrich 的图集使用与宾大草稿同版的 atlas.py 和 profiles.py 局部还原，避免存储完整大图。可从已有底包重复运行 `python "$t/delivery.py" run/Normalized another-output`。ZIP 采用固定条目日期，跨 zlib 或 Blender 版本可能发生编码差异，任何成员 SHA 不符均停止。
- 此次 153 包全部按成员 SHA 重放。另从三份 Git 仓库和核验树运行全新入口，2,671 个独立底包文件全部一致。第二遍抽取 Baker、Cobb Gate、Crerar、Kent、Rockefeller、William Eckhardt、Low、Hamilton、Quad Ashhurst、Van Pelt 十个包，ZIP SHA 与首轮全部相同。

## 独立复验

以下命令对全部最终文件执行 Blender 导入，关闭自动图片搜索，再核验每一份最终包的摘要、单位、三档、UV、图片和台账。输出目录须空闲。可在不调用游戏的机器上运行。

```sh
for school in Chicago Columbia Penn
do
  blender -b -t 2 --factory-startup --python-exit-code 1 --python "$t/blender_check.py" -- "$PWD/run/Delivery/folders" "$PWD/check" "$school" || exit 1
done
python "$t/audit.py" run/Delivery check/records audit-output
cmp audit-output/assets.csv "$t/../evidence/assets.csv"
```

生成 Baker 的局部同镜证据使用以下命令。先确认路径是本次锁定的单体。render 使用 Blender Cycles，未加载游戏材质或游戏碰撞。

```sh
mkdir baker-review
blender -b -t 2 --factory-startup --python-exit-code 1 --python "$t/baker.py" -- run/Normalized/Chicago/BakerDining baker-review/BakerDining
blender -b -t 3 --factory-startup --python-exit-code 1 --python "$t/roof_views.py" -- run/Normalized/Chicago/BakerDining baker-review/BakerDining baker-review
python "$t/triptych.py" baker-review baker-review/comparison.webp
```
