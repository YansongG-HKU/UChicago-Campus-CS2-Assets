"""Inspect the actual Blender readback after the two delta replays."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('need assertions')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
native=root/'analysis-native'
if not native.exists(): native=root/'generation/native'
sys.path[:0]=list(map(str,[native,pkg/'recipe',pkg,tools,tools/'tools']))
from visibility import cover,readmesh,savej,j,np,group
from visibility_street import exposure
from uv_match import canonical
from edge_class import classify
k='Chicago/GoodspeedHall'
def check(d):
    records=[]
    ref=readmesh(d,k,0,'_Win')
    for i in range(3):
        m=readmesh(d,k,i)
        w=readmesh(d,k,i,'_Win')
        same=canonical(w.uv)==canonical(ref.uv)
        stats=classify(m,w)
        h,b,p=cover(m,N=480,num=18,el=(.5,6,18,36,60,84))
        ix=np.flatnonzero(b);ff,bb=exposure(m,ix,n=15,num=64)
        item=dict(body_edges=stats,window_triangles=len(w.t),uv_equal_ordered=np.array_equal(w.uv,ref.uv),same_uv_triangles=same,body_backpixels=int(b.sum()),body_first_hits=int(h.sum()),backface_candidates=ix.tolist(),back_exposed=list(map(int,bb)),front_exposed=list(map(int,ff)),azimuths=64,elevations=14,grid=15)
        print(d.name,i,len(w.t),same,stats['interior'],stats['return_edges'],stats['worst'],int(b.sum()),int(sum(bb)),len(ix),flush=True)
        records.append(item)
    return records
r={s:check(root/s)for s in ('before','after')}
for z in r['after']:
    assert z['body_edges']['interior']==0 and z['same_uv_triangles']
target=pkg/'openings.json'
if target.exists():assert j(target)==r
else:savej(root/'openings.json',r)
