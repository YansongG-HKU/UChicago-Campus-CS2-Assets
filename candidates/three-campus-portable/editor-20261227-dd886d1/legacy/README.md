# 六栋历史对照 · 与现行候选分开

仅在需要核对旧版背面处理、窗片朝向及组装接缝时使用。[18 份主体 FBX](meshes.csv) 和 [134 个完整包文件](controls.sha256)均按旧资料锁定。18 份主体与[当前试导入清单](../tests.csv)同名文件的 SHA-256 全部不同。不相加、不覆盖现行文件，不沿用旧结论。旧回读表没有逐文件的 UnitScaleFactor，单位栏留空，在新版 Blender 回读前不能从 FBX 7500 推断实际单位或修改缩放。

| 独立选择 | 旧输入 | 回读 |
|---|---|---|
| SaiehHall | closeout | [庭院第二次修订](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261120-closeout/evidence/saieh-package-readback.json) |
| HarperMemorialLibrary | completion | [阅读室塔窗](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261120-completion/evidence/Harper-packages-final.json) |
| HutchinsonCommons、ReynoldsClubhouse | completion | [Tower Group](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261120-completion/evidence/TowerGroup-packages-final.json) |
| MitchellTower、MandelHall | technical-tree 原包 | [Tower Group](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261120-completion/evidence/TowerGroup-packages-final.json) |

在[该芝大模型提交](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/dd886d19e3e6fa9066d336ab56b1844faf889de4)的仓库根目录，按[技术树的原始说明](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261118-technical)生成新目录 `$E/technical-tree`。E 为独立工作路径的绝对地址，QA 是上级核对表的绝对目录。两个输出目录须不存在。使用固定的 zstandard 0.25.0。保留 settings.json、顶层 PNG 和 textures 下的所有引用。

```sh
set -eu
: "${E:?set an absolute work directory}"
: "${QA:?set an absolute QA directory}"
TOOL=candidates/20261120-continuation/apply_export_overlay.py
python "$TOOL" "$E/technical-tree" "$E/completion" --patch-dir candidates/20261120-completion/export-overlay
python "$TOOL" "$E/technical-tree" "$E/closeout" --patch-dir candidates/20261120-closeout/export-overlay
(cd "$E" && sha256sum --strict --check "$QA/legacy/controls.sha256")
```

按 [meshes.csv](meshes.csv) 的 package 列选目录。两个分支都从技术树出发，禁止把 completion 的输出再传给 closeout。completion 额外生成的旧 Saieh 不在本组。清单核过旧版补丁前后摘要、18 份回读摘要及 54 次相对贴图引用，未把清单检查记作新的模型回导。

接缝对照点位于 Tower 组坐标 (13.7075, −4.0, 2.0) 米。先确认当前对象的变换，保留四个方位和近、中、远机位。Harper 重点复看内塔沿边与檐底。Saieh 核对庭院上窗、廊窗及老虎窗。参见[旧版射线记录](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/blob/dd886d19e3e6fa9066d336ab56b1844faf889de4/candidates/20261120-closeout/evidence/probe-and-topology.json)。
