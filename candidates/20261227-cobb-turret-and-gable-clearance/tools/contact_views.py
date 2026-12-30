"""External low-level sections. Model local metres. No terrain, material
cutouts or room shader. Each station uses the first opaque intersection in
both windings to avoid treating an absent internal bottom cap as a void."""
from pathlib import Path
import numpy as np,re,sys
from review import save,j
from rays import Mesh
def sample(models,z=(.025,.135,.35,1.25,2.5),step=.07,views=16):
    p=np.concatenate([m.p[:,:2]for m in models])
    c=.5*(p.min(0)+p.max(0))
    R=np.max(np.linalg.norm(p-c,axis=1))+1.
    half=int(np.ceil(R/step))
    dx=(np.arange(-half,half)+.417)*step
    ang=np.arange(views)*np.pi*2/views
    normals=np.c_[np.sin(ang),-np.cos(ang)]
    tangent=normals[:,::-1]*[-1,1]
    xy=c+R*normals[:,None,:]+dx[:,None]*tangent[:,None,:]
    shape=(views,len(dx))
    start=np.tile(np.c_[xy.reshape(-1,2),np.zeros(xy.size//2)],(len(z),1))
    start[:,2]=np.repeat(z,np.prod(shape))
    dr=np.tile(np.repeat(np.c_[normals,np.zeros(views)],len(dx),axis=0),(len(z),1))
    hits=[]
    for m in models:
        i,t,_=m.cast(start,-dr)
        hits.append(np.where(i>=0,t,np.inf).reshape(len(z),*shape))
    def pair(i,j):
        out=[]
        for a,b,h in zip(hits[i],hits[j],z):
            A=np.isfinite(a);B=np.isfinite(b)
            ok=A&B
            d=np.zeros_like(a);d[ok]=b[ok]-a[ok]
            miss=A&~B;gain=~A&B
            jump=np.abs(d)>1
            bad=miss|gain|jump
            hh=int(np.argmax(bad.sum(1)))
            def mean(m):return round(float(m.sum()*step/views),4)
            def witness():
                p=np.where(bad[hh])[0]
                if not len(p):return None
                groups=np.split(p,1+np.flatnonzero(np.diff(p)>1))
                long=max(groups,key=len);index=long[len(long)//2]
                v=xy[hh,index]
                def point(x):
                    d=x[hh,index]
                    return (v-normals[hh]*d).round(4).tolist() if np.isfinite(d) else None
                return dict(az_deg=hh*360/views,run_m=round(len(long)*step,3),from_xy=point(a),to_xy=point(b))
            out.append(dict(z=h,before_m=mean(A),after_m=mean(B),lost_m=mean(miss),gained_m=mean(gain),
                receded_over_1m=mean(d>1),advanced_over_1m=mean(d<-1),over_25cm_m=mean(abs(d)>.25),
                changed_m=mean(bad),worst_view_example=witness()))
        return out
    return dict(scope='Horizontal opaque first hits. Lengths are mean projected spans per view, excluding all special meshes. No terrain or collision test.',
        spacing_m=step,azimuths=views,stations_per_level=int(len(start)),near_mid=pair(0,1),mid_far=pair(1,2))
def run(root,out,rx='.'):
    for k,r in sorted(j(root/'index.json').items()):
        if not re.search(rx,k):continue
        dst=out/(k+'.json')
        if not dst.is_file():
            paths=[root/'cache'/k/(r['base']+s+'.fbx.npz')for s in ('','_LOD1','_LOD2')]
            rec=sample([Mesh.read(f) for f in paths])
            save(dst,dict(asset=k,**rec))
        data=j(dst)
        print(k,*[row['changed_m'] for name in ('near_mid','mid_far')for row in data[name]],flush=True)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:])
