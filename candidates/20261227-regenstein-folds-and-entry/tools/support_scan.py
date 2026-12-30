"""Screen detached structural clusters in actual FBX exports, without assuming that every disconnected trim piece floats."""
import ctypes as C,sys,re
from pathlib import Path
import numpy as np
from review import j,save
from mesh_choice import mesh
def tags(tri,eps=(.001,.055)):
    t=np.ascontiguousarray(tri,dtype='f8')
    assert t.shape==(len(t),3,3)
    eps=np.ascontiguousarray(eps,dtype='f8')
    labels=np.empty((len(eps),len(t)),'i')
    f=C.CDLL(str(Path(__file__).resolve().with_name('tri_ties.so'))).tied
    f.argtypes=[C.c_int,C.c_void_p,C.c_int,C.c_void_p,C.c_void_p]
    f.restype=C.c_int
    if f(len(t),t.ctypes.data,len(eps),eps.ctypes.data,labels.ctypes.data):raise ValueError('intersection error')
    return labels
def clusters(tri,eps=(.001,.055)):
    bands=tags(tri,eps)
    area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)/2
    a=tri.min(1);b=tri.max(1)
    floor=max(min(a[:,2].min()+.01,.015),.01)
    out=[]
    for e,labels in zip(eps,bands):
        order=np.argsort(labels,kind='stable');sid=labels[order]
        positions=np.r_[0,np.where(sid[1:]!=sid[:-1])[0]+1]
        start=sid[positions]
        area_m2=np.add.reduceat(area[order],positions)
        lo=np.minimum.reduceat(a[order],positions,0)
        hi=np.maximum.reduceat(b[order],positions,0)
        size=np.diff(np.r_[positions,len(sid)])
        gap=lo[:,2]>floor
        high=gap&(lo[:,2]>.35)
        ix=np.where(gap)[0]
        items=[]
        for i in ix[np.argsort(-area_m2[ix])[:48]]:
            items.append(dict(first=int(start[i]),faces=int(size[i]),area_m2=round(float(area_m2[i]),5),
                lo=lo[i].round(5).tolist(),hi=hi[i].round(5).tolist()))
        out.append(dict(projected_separation_m=e,groups=len(start),above=int(gap.sum()),
                  high_big=int((high&(area_m2>1)).sum()),high_summed_m2=round(float(area_m2[high].sum()),4),largest=items))
    return out
def main(root,dest,rx='.'):
    for k,r in sorted(j(root/'index.json').items()):
        if not re.search(rx,k):continue
        f=dest/(k+'.json')
        if not f.is_file():
            ans=[]
            for l,s in enumerate(('','_LOD1','_LOD2')):
                p,t=mesh(root/'cache'/k/(r['base']+s+'.fbx.npz'))
                ans.append(clusters(p[t]))
            save(f,dict(body_only=True,note='Broad phase + triangle separating axes. Above z=0.01 in local metres. Includes unsupported trim, contained surfaces, deliberate offsets, and touching only through auxiliary layers. Areas count both visible and hidden triangle surfaces.',levels=ans))
        a=j(f)['levels']
        print(k,*[s[0]['above']for s in a],*[s[1]['high_big']for s in a],*[round(s[1]['high_summed_m2'],2)for s in a],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*sys.argv[3:])
