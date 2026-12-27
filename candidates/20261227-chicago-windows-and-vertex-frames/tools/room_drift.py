"""Projection invariants at exact barycentric stations across LOD changes."""
from anchor_faces import fbx
from window_match import corr
from rays import points,samples4,Mesh
from guard8 import unsafe
from review import j,save
from pathlib import Path
import numpy as np,sys
def projected(meshes,changed):
    near=meshes[0];out=[]
    for i,far in enumerate(meshes[1:],1):
        p,n,mass=points(far,samples4())
        t,d,w=near.closest(p,n,cutoff=2.1,angle=.97)
        def uv(v):
            return np.einsum('ij,kjl->kil',samples4(),v).reshape(-1,2)
        old=uv(far.uv)-near.sample(t,w)
        new=uv(changed[i])-np.einsum('ij,ijk->ik',w,changed[0][t])
        same=(t>=0)
        change=np.max(abs(new-old),axis=1)
        bad=np.max(abs(new),axis=1)>.0001
        orig=np.max(abs(old),axis=1)>.0001
        exact=np.max(abs(new),axis=1)>1.e-5
        def area(mask):return round(float(mass[mask&same].sum()),7)
        out.append(dict(tier=i,sampled_m2=area(same),unmatched_m2=round(float(mass[~same].sum()),7),old_different_m2=area(orig),
           new_different_m2=area(bad),lost_m2=area(bad&~orig),gained_m2=area(~bad&orig),over_10ppm_m2=area(exact),
           shift_100ppm_m2=area(change>.0001),max_change=float(change[same].max(initial=0))))
    return out
if __name__=='__main__':
 root,dst=map(Path,sys.argv[1:3])
 results={}
 for f in sys.argv[3:]:
    for k in sorted(Path(f+'/plans').glob('*/*/Win.npz')):
        key='/'.join(k.parts[-3:-1]);h=np.load(k)
        if '/Quad'in key:continue
        data=[fbx(root,key,i,'_Win')for i in range(3)]
        new=[h[a.name]for a,b in data]
        v=projected([b for a,b in data],new)
        results.setdefault(key,{})[f]=v
        print(key,f,*[e['lost_m2']for e in v],*[e['shift_100ppm_m2']for e in v],round(v[1]['max_change']*4096,3),flush=True)
 save(dst,results)
