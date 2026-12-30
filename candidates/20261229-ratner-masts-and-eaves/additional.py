"""Physical contact and chart audit on a clean Blender replay with the pinned packages."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('need assertions')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
native=root/'analysis-native'
if not native.exists():native=root/'generation/native'
sys.path[:0]=list(map(str,[native,pkg/'recipe',pkg,tools,tools/'tools']))
from geo import *
from precision import overlap
from edge_class import classify
from uv_match import canonical
from visibility import cover
from visibility_street import exposure
def inspect(d,k):
    u=readmesh(d,k,2)
    out={'body_uv':[overlap(u.uv.astype(t).astype('f8'))for t in ('f4','f2')]}
    rv=readmesh(d,k,0,'_Win');w=readmesh(d,k,2,'_Win')
    if rv and w:
        out.update(ordered=bool(np.array_equal(w.uv,rv.uv)),same_triangles=canonical(w.uv)==canonical(rv.uv),edges=classify(u,w))
    h,b,_=cover(u,N=480,num=18,el=(.5,6,18,36,60,84))
    ix=np.flatnonzero(b)
    f,r=exposure(u,ix,n=9,num=32)
    out.update(back_pixels=int(b.sum()),candidates=ix.tolist(),front=list(map(int,f)),back=list(map(int,r)))
    print(d.name,k,'overlap',out['body_uv'][0]['pairs_gt_1e_minus_9'],'back',int(b.sum()),sum(r),out.get('same_triangles'),out.get('edges',{}).get('interior'),flush=True)
    return out
res={k:{s:inspect(root/s,k)for s in ('before','after')}for k in j(pkg/'index.json')}
if (pkg/'addendum.json').is_file():assert j(pkg/'addendum.json')==res
else:savej(root/'addendum.json',res)
