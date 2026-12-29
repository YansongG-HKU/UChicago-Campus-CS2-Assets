"""Check the independent replay and report measurable surface, joint and transition differences."""
import sys,json,hashlib,csv,shutil,subprocess
from pathlib import Path as P
if not __debug__:raise SystemExit('run without -O')
pkg=P(__file__).resolve().parent
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
native=root/'analysis-native'
if not native.is_dir():
    native.mkdir()
    for mod,src,lib in [('ortho','raster','raster'),('support_scan','support_scan','tri_ties')]:
        shutil.copy2(tools/'tools'/(mod+'.py'),native)
        subprocess.run(['g++','-std=c++17','-O3','-fPIC','-shared',tools/'tools'/(src+'.cpp'),'-o',native/(lib+'.so')],check=True)
sys.path[:0]=list(map(str,[native,pkg/'recipe',pkg,tools,tools/'tools']))
from geo import j,savej
import detailed,diff
from PIL import Image
import numpy as np
def emit(name,res):
    dest=root/'measurements'/name
    if dest.is_file():assert j(dest)==res,dest
    else:savej(dest,res)
    anticipated=pkg/'measures'/name
    if anticipated.is_file():assert j(anticipated)==res,name
before=root/'before';after=root/'after'
for k,entry in j(pkg/'index.json').items():
    assert entry==j(after/'index.json')[k]
    diff.run(before,after,k)
    emit(k.split('/')[1]+'-transition.json',j(after/'diff'/(k+'.json')))
    emit(k.split('/')[1]+'-detail.json',detailed.run(before,after,k))
    if (root/'renders').is_dir()and (pkg/'cameras.json').exists():
        views=j(pkg/'cameras.json').get(k,{})
        if views:emit(k.split('/')[1]+'-projection.json',detailed.project_image(root/'renders'/k,views))
if (pkg/'crest.json').exists():
    from field_probe import ridge
    ref=j(pkg/'crest.json')
    assert ref['before']==ridge(before)and ref['after']==ridge(after)
if (root/'renders').is_dir()and (pkg/'frames.csv').is_file():
    with (pkg/'frames.csv').open()as f:
        rows=list(csv.DictReader(f))
    for r in rows:
        rel=r['view']+'/'+r['frame']
        f=pkg/'views'/r['key'].split('/')[-1]/(rel+'.webp')
        assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256'],f
        dest=root/'renders'/r['key']/(rel+'.png')
        for a in [f,dest]:
            with Image.open(a)as im:pixels=im.convert('RGB').tobytes()
            assert hashlib.sha256(pixels).hexdigest()==r['rgb_sha256'],a
    print('Matched',len(rows),'RGB images')
print('Offline replay checks finished. No CS2 run or game signoff.')
