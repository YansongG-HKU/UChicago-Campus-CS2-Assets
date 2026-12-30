"""Probe room coordinates only where a pane exists in both LODs. Report area of the interrupted transoms separately."""
import sys, json, numpy as np
from pathlib import Path as P
out=P(sys.argv[1]);root=P(__file__).resolve().parent
tools=P(sys.argv[2])
sys.path[:0]=list(map(str,[out/'generation/native',root/'recipe',root,tools,tools/'tools']))
from geo import readmesh,j,savej
from uv_match import domains
from visibility import Wgrid
from precision import overlap
from rays import blend3
R='Chicago/RegensteinLibrary'
def probe(a,b,n,solid=None):
    codes=Wgrid(n)
    p=(codes@a.tri).reshape(-1,3)
    ref=(codes@a.uv).reshape(-1,2)
    v=np.repeat(a.n,len(codes),axis=0)
    hit,h,w=b.cast(p+.02*v,-v)
    ok=(hit>=0)&(h<.04)&((v*b.n[hit]).sum(1)>.999)
    diff=np.abs(ref[ok]-blend3(b.uv[hit[ok]],w[ok]))
    extra={}
    if solid is not None:
        direction=v[~ok];origin=p[~ok]
        index,depth,_=solid.cast(origin+.12*direction,-direction)
        covered=(index>=0)&(depth<.13)
        extra=dict(on_transom=int(covered.sum()),near_transom_edge=int((~covered).sum()))
        extra['clear_of_transom']=int((~covered).sum())
    return dict(**extra,samples=len(p),coincident=int(ok.sum()),miss=int((~ok).sum()),peak_uv=float(diff.max()),above_1e_4=int((diff.max(1)>.0001).sum()),above_1e_3=int((diff.max(1)>.001).sum()))
def trial():
 a,b,c=[readmesh(out/'after',R,l,'_Win') for l in range(3)]
 q=dict(mid_far_uv_identical=bool(np.array_equal(b.uv,c.uv)),near_to_mid=probe(a,b,11),mid_to_near=probe(b,a,11,readmesh(out/"after",R,0)))
 for dtype in ('f4','f2'):
    u,v,w=maps=[z.uv.astype(dtype).astype('f8')for z in (a,b,c)]
    D=list(map(domains,maps))
    q[dtype]=dict(area=[z.area for z in D],near_only=(D[0]-D[1]).area,mid_only=(D[1]-D[0]).area,mid_far=(D[1]^D[2]).area,overlap_pairs=[overlap(z)['pairs_gt_1e_minus_9'] for z in maps])
 return q
q=trial()
assert q['mid_far_uv_identical'] and q['near_to_mid']['miss']==0
assert q['mid_to_near']['clear_of_transom']==0
assert max(q[k]['peak_uv'] for k in ('near_to_mid','mid_to_near'))<2.e-5
assert all(not any(q[t]['overlap_pairs']) for t in ('f2','f4'))
print(q)
if (root/'room-uv.json').is_file():assert j(root/'room-uv.json')==q
else:savej(out/'room-uv.json',q)
