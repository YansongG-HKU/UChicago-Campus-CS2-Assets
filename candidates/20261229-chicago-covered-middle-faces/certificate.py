"""Check measured middle tier visibility on an independent complete FBX import."""
from pathlib import Path as P
import sys,json,hashlib,csv
if not __debug__:raise SystemExit('assertions required')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'generation/native',pkg/'recipe',pkg,tools,tools/'tools']))
from mid_paths import test,j,savej
from PIL import Image
from hashlib import sha256
import numpy as np
a=root/'before';b=root/'after'
changes=j(pkg/'covered.json')
result={}
def amounts(d,k):
    base=j(d/'index.json')[k]['base']
    members=j(d/'cache'/k/'reopen.json')
    body=[members[base+l+'.fbx']['triangles']for l in ('','_LOD1','_LOD2')]
    total=[sum(v['triangles']for f,v in members.items()if (1 if '_LOD1'in f else 2 if '_LOD2'in f else 0)==i)for i in range(3)]
    return dict(body=body,all_layers=total,zip_bytes=j(d/'sizes.json')[k]['zip_bytes'])
for k,row in changes.items():
    assert row['source']==j(a/'index.json')[k]['final']
    r=test(a,b,k,row['faces'])
    comparison=r['unoccluded']
    assert not comparison['diagnostic']and not r['escapes'],k
    assert all(not z['newly_lost']and not z['shift_over_1mm']for z in r['panes'].values()),k
    old,new=amounts(a,k),amounts(b,k)
    for name in ('body','all_layers'):
        v=old[name].copy()
        v[1]-=r['removed']
        assert v==new[name]
    assert new['zip_bytes']<old['zip_bytes'],(k,new['zip_bytes'],old['zip_bytes'])
    r.update(before=old,after=new)
    result[k]=r
with (pkg/'frames.csv').open()as stream:
    frames=list(csv.DictReader(stream))
    seen=set()
    for item in frames:
        k=item['key'];view=item['view'];frame=item['frame']
        f=pkg/'views'/k.split('/')[-1]/view/(frame+'.webp')
        assert sha256(f.read_bytes()).hexdigest()==item['sha256']
        for image in [f,root/'renders'/k/view/(frame+'.png')]:
            with Image.open(image)as im:assert sha256(im.convert('RGB').tobytes()).hexdigest()==item['rgb_sha256']
        seen.add((k,view,frame))
    cfg=j(pkg/'cameras.json')
    assert len(seen)==len(frames)
    assert seen=={(k,v,n)for k,q in cfg.items()for v,z in q.items()for n in z['frames']}
for k in changes:
    stats=[z for z in frames if z['key']==k and z['frame']=='trial1']
    result[k]['same_camera']=[dict(name=z['view'],changed=int(z['changed_pixels']),maximum=int(z['max_rgb_delta']),mean_rgb=float(z['mean_abs_rgb_delta']))for z in stats]
    assert len(stats)>=3
known=j(pkg/'operation-digests.json');records={}
for f in (root/'generation').glob('*/records/**/*.json'):
    rel=f.relative_to(root/'generation').as_posix().replace('/records/','/')
    ref=pkg/'operations'/rel
    assert j(f)==j(ref),rel
    records[rel]=sha256(ref.read_bytes()).hexdigest()
assert records==known
result=json.loads(json.dumps(result,allow_nan=False))
if (pkg/'contact.json').is_file():assert j(pkg/'contact.json')==result
else:savej(root/'contact.json',result)
print('Matched FBX, regeneration records, SHA, shield and same-camera frames',len(frames))
