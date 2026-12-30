# 三校 UV 生成和独立复核

已交付各校 `patches` 的应用不需要 Blender。以下用于从三校原试包重新生成差量、复测或追查误差。锚点取 [85b40d9](https://github.com/YansongG-HKU/UChicago-Campus-CS2-Assets/tree/85b40d9e14c08d3b3bb1fe5a40b3b0a7af883193/candidates/three-campus-portable) 的 folders，三个学校共享同一个旧目录。仅用新空目录。保留 Python 断言。运行 Linux，Blender 4.3.2（发行版 FBX 插件位于 /usr/share/blender/scripts/addons_core）、Python 3.12.14、zlib 1.3.2、NumPy 2.3.5、Shapely 2.2.0、Pillow 13.0.0、zstandard 0.25.0、DejaVu Sans。

```sh
set -eu
root="$PWD"
src=/path/to/TrialZips/folders
index="$root/../three-campus-portable/patches/index.json"
work=$(mktemp -d)
cd "$work"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
blender -b -t 1 --factory-startup --disable-autoexec --python-exit-code 1 --python "$root/tools/scan_blender.py" -- "$src" oldcache "$index" '.'
python "$root/tools/glass_metrics.py" oldcache oldgls.json
python "$root/tools/plain_glass.py" "$src" uv/plain plain.json oldgls.json
python "$root/tools/repair_uv.py" "$src" uv/textured "$index" uv/results '.'
changed=$(find uv/plain uv/textured -mindepth 2 -maxdepth 2 -type d | cut -d/ -f3- | sort -u | paste -sd'|')
python "$root/tools/assemble.py" "$src" "$index" uv/staged uv/index.json "$changed" uv/plain uv/textured
blender -b -t 1 --factory-startup --disable-autoexec --python-exit-code 1 --python "$root/tools/scan_blender.py" -- uv/staged uv/cache uv/index.json '.'
python "$root/tools/validate_uv.py" "$src" uv/staged oldcache uv/cache uv/index.json uv/checked
python "$root/pack.py" uv/staged uv/index.json uv/zips uv/sizes.json
blender -b --factory-startup -t 2 --disable-autoexec --python-exit-code 1 --python "$root/tools/proof.py" -- "$src" uv/staged uv/index.json "$root/frames.json" uv/renders
python "$root/tools/uv_report.py" uv oldcache "$src/../archives.json" oldgls.json evidence/uv
python "$root/delta.py" build "$src" uv/staged "$index" uv/patches
python "$root/delta.py" apply "$src" uv/replay uv/patches
diff -qr uv/staged uv/replay
```

脚本按所有三校一起运行，差量和证据按学校分别入库。原输入校验时应确保 `src/../archives.json` 包含旧 ZIP 的字节数和摘要。学校各自的 manifest 只含本校。先检查旧 SHA 和 LFS 实体，再校验压缩差量与复原文件 SHA。FBX 只写出被改数组的重建数据和原有字段结构，PNG 保留原筛选方案和非图像块。没有资产进入 main 或游戏发行目录。

三校 987 份实际 FBX 包含 8,386,669 个三角。未经压缩的读回 UV 两项退化计数均为 0。假设将全体坐标转换到二进制半精度后，在未改区域仍有 1,062,743 个 UV 三角归零。这项数值是敏感性测试。没有将特殊着色器或细密纹理的全局重排混入本次修复。深层 mip、色彩空间、原始 Shader、碰撞、进出切档及保存重载均需独立机器 Editor 复核。
