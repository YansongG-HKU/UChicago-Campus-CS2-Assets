"""Compare UV triangles disregarding face order, then compare net occupied charts."""
import numpy as np, json, sys, shapely as sh
from pathlib import Path as P
from collections import Counter
def get(q):return json.loads(q.read_text())
def canonical(q):
 a=np.asarray(q);j=np.lexsort((a[:,:,1],a[:,:,0]),axis=1);v=a[np.arange(len(a))[:,None],j,:]
 return Counter(map(bytes,v.astype('f4')))
def domains(a):
 return sh.union_all(sh.polygons(a.astype('f8')))
def main(d):
 s=get(d/'index.json');u={}
 for key,v in s.items():
    maps=[d/'cache'/key/(v['base']+ext+'_Win.fbx.npz') for ext in ('','_LOD1','_LOD2')]
    if not all(a.is_file() for a in maps):continue
    qs=[np.load(p)['uv'] for p in maps]
    if all(np.array_equal(x,qs[0])for x in qs[1:]):continue
    cells=[canonical(x)for x in qs];ref=domains(qs[0]);out=[]
    for j in [1,2]:
       same=np.array_equal(qs[0],qs[j])
       other=domains(qs[j]);delta=sh.symmetric_difference(ref,other)
       result=dict(ordered=same,unordered=cells[0]==cells[j],absent=sum((cells[0]-cells[j]).values()),new=sum((cells[j]-cells[0]).values()),near_area=ref.area,other_area=other.area,changed=delta.area,rel=delta.area/ref.area)
       out.append(result)
    print(key,*[(z['absent'],z['new'],round(z['rel']*100,3))for z in out],flush=True)
    u[key]=out
 with (d/'domains.json').open('x') as f:json.dump(u,f,indent=1)
if __name__=='__main__':main(P(sys.argv[1]))
