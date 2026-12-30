# 三校屋面参考版本复验

可直接按各校 README 应用本版差量。下列过程用于追溯制作。所有路径为独立临时目录。先依[UV 复验](../20261226-uv-precision/REPLAY.md)生成 oldcache、uv/plain、uv/textured 及合格旧包。读取的是原始三校独立包，没有安装游戏模组。使用 Blender 4.3.2、其内置 FBX 脚本、Python 3.12.14、NumPy、SciPy、Shapely、Pillow、zstandard、C++17 和 Noto Sans CJK。

```sh
set -eu
root=/absolute/path/to/20261226-roof-reference
src=/absolute/path/to/TrialZips/folders
index="$root/../three-campus-portable/patches/index.json"
cd /path/to/uv-work
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
mkdir tools trial
cp "$root"/tools/* tools/
cp "$root"/{delta,pack,scan_blender}.py tools/
g++ -std=c++17 -O3 -shared -fPIC tools/raster.cpp -o tools/raster.so
python tools/shading_audit.py oldcache shade-old.json
python tools/map_scan.py "$src" oldcache "$index" oldnormalmaps.json
python tools/outer.py oldcache "$index" complete .
python tools/build_forms.py "$src" oldcache "$index" forms/edits forms/changes .
python tools/corner_normals.py "$src" shade-old.json forms/edits forms/changes/shading.json
python "$root/../20261226-uv-precision/tools/assemble.py" "$src" "$index" forms/stage forms/index.json 'LowMemorialLibrary|CollegeHall|IrvineAuditorium' forms/edits uv/plain uv/textured
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python tools/scan_blender.py -- forms/stage forms/cache forms/index.json .
python tools/texture_finish.py "$src" oldcache "$index" forms/edits forms/maps forms/maps.json forms/cache
python tools/resolve_stage.py "$src" "$index" uv forms trial/staged trial/index.json
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 --python tools/scan_blender.py -- trial/staged trial/cache trial/index.json .
python tools/shading_audit.py trial/cache trial/shading.json
python tools/map_scan.py trial/staged trial/cache trial/index.json trial/mapscan.json
python tools/transition.py trial/cache trial/index.json trial/body .
python tools/outer.py trial/cache trial/index.json trial/outer .
python tools/pack.py trial/staged trial/index.json trial/zips trial/archives.json
python tools/review.py trial "$src" "$src/../archives.json" oldcache shade-old.json oldnormalmaps.json complete "$index" trial/review
cp "$root"/all-cameras.json trial/proof.json
blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 --python tools/proof.py -- "$src" trial/staged trial/index.json trial/proof.json trial/renders
python tools/plates.py trial complete trial/views
python tools/delta.py build "$src" trial/staged "$index" trial/patches
python tools/delta.py apply "$src" trial/replay trial/patches
diff -qr trial/staged trial/replay
```

底包覆盖和修后覆盖的差异须用最终 map_scan.py 逐像素复核。生成环境差异可影响写入字节，请优先使用本提交附带的差量复现固定成品。

候选层按原包 → 互不覆盖的 UV 和局部几何编辑 → 法线图校正及缩图组合，末层有上一版图像的哈希前置条件。按文件复验始终以完整 SHA-256 为准。真实 FBX 读回只检查实际绑定的 PNG。五角色的检查独立经过 settings 解析。视图法中三层以世界坐标共同框定，测量不重新缩放或平移任何一档。这里的装配接触、接地投影与碰撞体是不同指标。
