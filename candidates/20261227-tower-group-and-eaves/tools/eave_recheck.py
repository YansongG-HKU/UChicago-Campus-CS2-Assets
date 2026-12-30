"""Check exact high resolution ray locations over the clipping threshold."""
from pathlib import Path
import numpy as np,sys
from anchor_faces import fbx
from review import save
from ortho import axes,project,raster
def probe(m,az,el,size,group):
    M=axes(az,el)
    frames,step,o=project([(a.p,a.t)for a in group],az,el,size)
    p=frames[-1]
    f,_=raster(p,m.t,size,cull=1);b,i=raster(p,m.t,size,cull=-1)
    y,x=np.where(b>f+.002)
    u=np.c_[o+(np.c_[x,y]+.5)*step,b[y,x]]@M.T
    d=np.broadcast_to(M[:,2],u.shape)
    clear=0
    if len(d):
        j,h,_=m.cast(u+d*.001,d)
        clear=int((j<0).sum())
    # Repeat as first hits from the camera, independent of the rasterizer.
    sums=[]
    for point in u[:12]:
        t=.0004*np.arange(-60,61)
        grid=np.c_[np.repeat(t,len(t)),np.tile(t,len(t)),np.full(t.size**2,45.)]
        pos=point+grid@M.T
        k,h,_=m.cast(pos,np.broadcast_to(-M[:,2],pos.shape))
        rear=(k>=0)&((m.n[k]@M[:,2])<0.)
        sums.append(dict(probes=len(k),rear=int(rear.sum()),center=int(rear[len(k)//2]),miss=int((k<0).sum())))
    return dict(independent=sums,size=size,pixel_m=step,hits=len(y),clear=clear,points=u[:12].round(6).tolist())
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    frames=[fbx(root,'Chicago/HutchinsonCommons',i)[1]for i in (0,1,2)]
    save(out,dict(az=90,el=8,body=[probe(frames[-1],90,8,size,frames[-1:])for size in (512,800,1301,2048,2941)],
                  common_frame=[probe(frames[-1],90,8,size,frames)for size in (512,1024,2048)]))
