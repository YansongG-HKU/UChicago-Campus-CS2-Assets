"""Measure visible body-map emission relative to matching window meshes without
interpreting CS2 shader brightness, timing or any room logic."""
from anchor_faces import fbx
from palette import sample
from PIL import Image
from review import j,save
import numpy as np
from pathlib import Path
import sys
def evaluate(root,key,l=2,step=.06,limit=32):
    f,m=fbx(root,key,l)
    stem=j(root/'index.json')[key]['base'];s=stem+['','_LOD1','_LOD2'][l]
    choices=[f.parent/(n+'_Emissive.png') for n in (s,stem)]
    path=next((p for p in choices if p.exists()),None)
    if not path:return dict(map_present=False)
    img=np.asarray(Image.open(path));count=int(np.count_nonzero(img[:,:,:3].max(2)>limit))
    report=dict(texture=path.name,threshold_raw_byte=limit,grid_m=step,bright_pixels=count,views=[])
    if not count:return report
    if img.shape[0]==img.shape[1]<=2048:
        from ortho import raster
        S=img.shape[0];uv=m.uv.reshape(-1,2)
        t=np.arange(len(uv),dtype='i4').reshape(-1,3)
        _,ids=raster(np.column_stack([uv*S,np.zeros(len(uv))]),t,S)
        report['bright_pixel_centers_inside_uv']=int(((ids[::-1]>=0)&(img[:,:,:3].max(2)>limit)).sum())
    w=fbx(root,key,l,'_Win')[1] if (f.parent/(s+'_Win.fbx')).exists() else None
    for ax,sig in [(1,-1),(1,1),(0,-1),(0,1)]:
        a=1-ax
        x=np.arange(m.p[:,a].min()+.5*step,m.p[:,a].max(),step)
        z=np.arange(m.p[:,2].min()+.5*step,m.p[:,2].max(),step)
        n=np.eye(3)[ax]*sig
        y=np.max(m.p@n)+.57
        row=dict(axis=ax,sign=sig,pixels=0,lit=0,lit_without_window=0,lit_more_than_1m_from_window=0)
        import scipy.ndimage as ndi
        planes=[]
        for k in range(0,len(z),100):
            A,B=np.meshgrid(x,z[k:k+100])
            p=n*y+A.ravel()[:,None]*np.eye(3)[a]+B.ravel()[:,None]*np.eye(3)[2]
            v=np.broadcast_to(-n,p.shape).copy()
            i,d,b=m.cast(p,v);h=i>=0
            view=np.zeros(len(i),bool)
            view[h]=sample(img,m.sample(i[h],b[h]),'Emissive')[:,:3].max(1)>limit
            row['pixels']+=int(h.sum())
            if w:
                t,r,_=w.cast(p,v)
                front=(t>=0)&(r<d)
            else:front=np.zeros(len(i),bool)
            planes.append(np.stack([view,front],1).reshape(*A.shape,2))
        flags=np.vstack(planes);bright,active=flags[:,:,0],flags[:,:,1]
        row['lit']=int(bright.sum())
        row['lit_without_window']=int((bright&~active).sum())
        D=ndi.distance_transform_edt(~active)*step if active.any() else np.full(active.shape,np.inf)
        row['lit_more_than_1m_from_window']=int((bright&(D>1.)).sum())
        report['views'].append(row)
    return report
if __name__=='__main__':
    print(evaluate(Path(sys.argv[1]),sys.argv[2]))
