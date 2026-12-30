"""Retain the window projector's original affine UV field.
Expose the existing stone mullions across all three distances.
"""
from cloister_detail import SW
from anchor_faces import fbx
from review import j,save
from rays import Mesh
from replace_mesh import rewrite
from surface import normal,flat
from components import components,weld
from glass_metrics import measure
from pane_fan import bad,tryfan
from pathlib import Path
import numpy as np,shapely as sh
import sys,shutil
def layout(p):
    ax=int(np.argmin(np.ptp(p,0)[:2]));uu=1-ax
    h,z=np.ptp(p,0)[[uu,2]];a=p[:,uu].min();b=p[:,2].min()
    if h<.85:return []
    if abs(h-4.6)<.006:
        return [(a+j-.065,a+j+.065,b,b+z)for j in (1.13,2.3,3.47)]+[(a,a+h,11.167,11.435)]
    if abs(h-1.3)<.004:n,r=2,.047
    elif abs(h-5.8)<.004:n,r=5,.048
    else:
        n=3;r=.048*(min(h/2.4,1.))
    return [(a+j*h/n-r,a+j*h/n+r,b,b+z if b>3 else 4.465)for j in range(1,n)]
def recut(root,dst):
    result=[];old=[]
    for l in range(3):
        f,m=fbx(root,SW,l,'_Win');old.append((f,m))
    m=old[1][1]
    pts=[];charts=[];d=[];changes=0
    for g in sorted(components(m.p,m.t,.0001),key=min):
        t=m.tri[g];p=t.reshape(-1,3)
        cuts=layout(p)
        if not cuts:
            pts.append(t);charts.append(m.uv[g]);continue
        changes+=1
        ax=int(np.argmin(np.ptp(p,0)[:2]));uu=1-ax
        xy=t[:,:,[uu,2]].round(5)
        poly=sh.union_all(sh.polygons(xy))
        assert poly.geom_type=='Polygon'
        for a,b,c,z in cuts:
            # Snap the cut to the original polygon edge. Avoid tiny offcuts.
            r=sh.box(a-.01*(abs(a-p[:,uu].min())<.0001),c-.014,b+.01*(abs(b-p[:,uu].max())<.0001),z+.014)
            poly=poly.difference(r)
        faces=sh.constrained_delaunay_triangles(poly)
        uv=m.uv[g].reshape(-1,2)
        A=np.c_[xy.reshape(-1,2),np.ones(len(p))]
        M=np.linalg.lstsq(A,uv,rcond=None)[0]
        assert abs(A@M-uv).max()<.000002
        d.append(float(abs(A@M-uv).max()))
        v=np.asarray([np.array(o.exterior.coords)[:3]for o in faces.geoms])
        L=np.zeros((*v.shape[:2],3))
        L[:,:,ax]=np.median(p[:,ax]);L[:,:,uu]=v[:,:,0];L[:,:,2]=v[:,:,1]
        flip=normal(L)@m.n[g[0]]<0;L[flip]=L[flip,::-1];v[flip]=v[flip,::-1]
        pts.append(L)
        charts.append(v@M[:2]+M[2])
    tri,q=np.concatenate(pts),np.concatenate(charts)
    for precision in ['f4','f2']:
        D=measure(q.astype(precision).astype('f8'))
        print(precision,D,len(q))
        assert D['zero']==D['intersections']==D['small']==0
    p,t=weld(tri.reshape(-1,3),np.arange(tri.size//3).reshape(-1,3),.000001)
    dest=dst/'edits'/SW;dest.mkdir(exist_ok=True,parents=True)
    for f in (root/'staged'/SW).iterdir():
        if f.name.endswith('_Win.fbx') or f.name=='settings.json':continue
        if f.name.endswith('.fbx') or '_LOD2_' in f.name:shutil.copyfile(f,dest/f.name)
    for f,m in old:
        result.append(rewrite(f,root/'cache'/SW/(f.name+'.npz'),dest/f.name,p,t,q,flat(p[t])))
    save(dst/'panes.json',dict(operations=changes,uv_fit_max=max(d),fbx=result))
if __name__=='__main__':recut(*map(Path,sys.argv[1:3]))
