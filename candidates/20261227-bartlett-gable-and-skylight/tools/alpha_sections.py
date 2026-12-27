"""Cutout-aware room and ground profiles. Samples Blender reimports and the actual PNG.
Bilinear level zero plus a controlled 2x/4x box average, not CS2 rendering.
"""
from pathlib import Path
from masked_lod import visible,group
from anchor_faces import fbx
from ortho import axes,project,raster
from rays import Mesh
from review import save
import numpy as np
import contact_views

def shrink(rgba,k):
    if k==1 or rgba is None:return rgba
    h,w,c=rgba.shape
    assert c==4 and h%k==w%k==0
    return np.rint(rgba.reshape(h//k,k,w//k,k,4).mean((1,3))).astype('u1')
class Skin:
    def __init__(self,m,t):
        self.m=m;self.p=m.p;self.t=t
    def cast(self,p,n):
        if self.t is None:return self.m.cast(p,n)
        d=np.full(len(p),np.inf)
        for v in np.unique(n,axis=0):
            keep=(n==v).all(1)
            d[keep]=visible(self.m,p[keep],v,self.t)
        return np.where(np.isfinite(d),0,-1),d,None
def low(root,k):
    models=[Skin(*group(root,k,l))for l in range(3)]
    # Batch each azimuth. The unmasked Cast interface exposes primitive
    # IDs. The section measurement only consumes the hit distance.
    d=contact_views.sample(models)
    d['scope']='Exterior body, both windings. First hit with bilinear BaseColor alpha above 0.5. No editor or in-game claim.'
    return d
def windows(root,k,N=640,levels=(1,)):
    items=[(*group(root,k,l),fbx(root,k,l,'_Win')[1])for l in range(3)]
    meshes=[(m.p,m.t)for m,t,w in items]+[(w.p,w.t)for m,t,w in items]
    rows={s:[]for s in levels}
    maps={s:[shrink(t,s) for m,t,w in items]for s in levels}
    for el in [0,27]:
        for az in range(0,360,45):
            ax=axes(az,el)
            xy,pitch,o=project(meshes,az,el,N)
            front=max(q[:,2].max()for q in xy)+5.
            masks={s:[]for s in levels}
            for j,(m,t,w)in enumerate(items):
                D,_=raster(xy[j+3],w.t,N,cull=1)
                y,x=np.where(np.isfinite(D));pixels=len(x)
                start=np.c_[o[0]+(x+.5)*pitch,o[1]+(y+.5)*pitch,np.full(pixels,front)]@ax.T
                for s in levels:
                    if t is not None or s==levels[0]:
                        v=visible(m,start,-ax[:,2],maps[s][j])
                        V=np.zeros((N,N),bool)
                        V[y,x]=D[y,x]>front-v+.0007
                    masks[s].append(V)
            for s,mm in masks.items():
                rows[s].append(dict(az=az,el=el,px=[int(u.sum())for u in mm],common=[int((a&b).sum())for a,b in zip(mm,mm[1:])]))
    def summary(r,i):
        a=sum(row['px'][i]for row in r)
        b=sum(row['px'][i+1]for row in r)
        c=sum(row['common'][i]for row in r)
        return dict(iou=round(c/max(1,a+b-c),6),lost=round(1-c/max(1,a),6),gained=round(1-c/max(1,b),6),pixels=[a,b])
    return dict(side=N,scope='16 orthographic views. Exterior-facing room masks, two-sided depth for opaque surfaces or alpha > 0.5, 0.7 mm bias. Pyramid tests are synthetic box averages.',
                scale={str(s):dict(near_mid=summary(r,0),mid_far=summary(r,1),views=r)for s,r in rows.items()})
