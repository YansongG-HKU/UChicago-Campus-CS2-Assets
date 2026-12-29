"""Independent planar charts. Coordinate identity is shared only between levels.
Regions are separated by real texel gutters, checked in fp16 and in the reimport."""
from pathlib import Path
import numpy as np
from surface import normal
from components import topology,weld
from rays import Mesh
from glass_metrics import measure
from chart import area2
from bake_far import texels
from dataclasses import dataclass
from collections import defaultdict
from replace_mesh import rewrite
from anchor_faces import fbx
from review import save
from fbx_helpers import digest
@dataclass
class Chart:
    key:str
    mat:str
    t:np.ndarray
    sel:np.ndarray
    start:int
    axis:np.ndarray
    origin:np.ndarray
    norm:np.ndarray
    coord:np.ndarray
    size:np.ndarray
    def paint(self,r,S,patch):
        # A whole rectangle can be filled because charts never share live pixels.
        x,y,w,h,pad,turn=self.tile
        dx=(np.arange(w,dtype='f4')+.5-pad)/(w-2*pad)
        dy=(np.arange(h,dtype='f4')+.5-pad)/(h-2*pad)
        if turn:
            u=dy[:,None];v=1-dx[None,:]
        else:
            u=dx[None,:];v=dy[:,None]
        u*=self.size[0];v*=self.size[1]
        patch(self,u,v,r[y:y+h,x:x+w],turn)
    def q(self,S):
        x,y,w,h,pad,turn=self.tile
        q=self.coord/self.size
        if turn:q=np.stack([1-q[:,:,1],q[:,:,0]],axis=-1)
        return (q*[w-2*pad,h-2*pad]+[x+pad,y+pad])/S
def project(key,mat,t,offset):
    n=normal(t)
    d=(n*t[:,0]).sum(1)
    v,inv=np.unique(np.c_[n,d].round(5),axis=0,return_inverse=True)
    for g in range(len(v)):
        sel=np.flatnonzero(inv.ravel()==g)
        T=t[sel]
        N=n[sel[0]]
        up=np.eye(3)[2 if abs(N[2])<.95 else 1]
        a=np.cross(up,N);a/=np.linalg.norm(a)
        b=np.cross(N,a)
        axes=np.array([a,b])
        plane=T@axes.T
        corner=plane.min((0,1))
        origin=corner@axes+N*d[sel[0]]
        q=plane-corner
        R=q.max((0,1))
        assert min(R)>1e-7,(key,mat)
        yield Chart(key,mat,T,sel,offset,axes,origin,N,q,R)
def layout(dims,pad,minimum,scale,S):
    hw=np.maximum(np.ceil(dims*scale).astype(int),minimum)+2*pad
    I,J=hw.max(1),hw.min(1)
    order=np.lexsort([-I,-J])
    room=[];coords=[None]*len(dims);height=0
    for i in order:
        w,h=int(I[i]),int(J[i])
        if w>S:return
        if room:
            # The first usable shelf is found by ordered residual width.
            pos=bisect.bisect_left(room,(w,-1))
        if not room or pos==len(room):
            if height+h>S:return
            y=height;x=0;height+=h
        else:
            free,y=room.pop(pos);x=S-free
        if S-x-w>=minimum+2*pad:bisect.insort(room,(S-x-w,y))
        coords[i]=(x,y,w,h,pad,bool(hw[i,1]>hw[i,0]))
    return coords,height
import bisect
class Tiles:
    def __init__(self,halls,S,pad,minimum,priority):
        self.S=S;self.charts=[]
        ids={};keys={};ranges=[];offset=0
        for h in halls:
            cols=[]
            for name,(kind,t) in h.m.items():
                index=name,kind,t.tobytes()
                if index not in ids:
                    ids[index]=np.arange(offset,offset+len(t))
                    self.charts.extend(project(name,kind,t,offset))
                    offset+=len(t)
                cols.extend(ids[index].tolist())
            ranges.append(np.array(cols))
        self.ranges=ranges
        for attempt in range(9):
            self.pack(priority,pad,minimum,offset)
            q16=self.q.astype('f2').astype('f8')
            length=np.linalg.norm(np.roll(self.q,-1,1)-self.q,axis=2).max(1)
            altitude=S*area2(self.q)/length
            failed=(area2(q16)<=3.e-9)|(self.count<2)|(altitude<2.12)
            assert (area2(self.q)>1e-10).all()
            if not failed.any():break
            print('detach undersampled UV faces',failed.sum(),flush=True)
            patches=[]
            for c in self.charts:
                flag=failed[c.start+c.sel]
                if not flag.any():
                    patches.append(c);continue
                for i in np.where(flag)[0]:
                    t=c.t[i];a=np.roll(t,-1,0)-t
                    a=a[np.argmax(np.linalg.norm(a,axis=1))]
                    a=a/np.linalg.norm(a)
                    ax=np.array([a,np.cross(c.norm,a)])
                    plane=t@ax.T
                    xy=plane-plane.min(0)
                    pos=plane.min(0)@ax+c.norm*(t[0]@c.norm)
                    patches.append(Chart(c.key,c.mat,t[None],c.sel[i:i+1],c.start,ax,pos,c.norm,xy[None],xy.max(0)))
                if not flag.all():
                    ok=~flag
                    c.sel=c.sel[ok];c.coord=c.coord[ok];c.t=c.t[ok]
                    patches.append(c)
            self.charts=patches
        self.stat['actual']=measure(self.q)
        self.stat['half']=measure(self.q.astype('f2').astype('f8'))
        print(self.stat,flush=True)
        for v in [self.stat['actual'],self.stat['half']]:
            assert v['intersections']==0 and v['small']==0,v
        assert self.count.min()>=2 and not failed.any()
        counts16=np.bincount((texels(q16,S)+1).ravel(),minlength=len(self.q)+1)[1:]
        self.stat['texels_min_half']=int(counts16.min())
        assert counts16.min()>0
    def pack(self,priority,pad,minimum,offset):
        S=self.S
        dims=np.stack([c.size*priority(c) for c in self.charts])
        scale=1.
        while layout(dims,pad,minimum,scale,S):scale*=2.
        low=scale/2;high=scale
        for i in range(16):
            mid=(low+high)/2
            if layout(dims,pad,minimum,mid,S):low=mid
            else:high=mid
        cfg=layout(dims,pad,minimum,low,S)
        if not cfg:raise ValueError('atlas too small')
        coord,height=cfg
        self.stat=dict(side=S,px_m=round(low,4),charts=len(self.charts),gutter_px=pad,occupied_height=height)
        self.q=np.zeros((offset,3,2))
        for i,ch in enumerate(self.charts):
            ch.tile=coord[i]
            self.q[ch.start+ch.sel]=ch.q(S)
        self.q=self.q.astype('f4').astype('f8')
        count=np.bincount((texels(self.q,S)+1).ravel(),minlength=len(self.q)+1)[1:]
        self.stat.update(texels_min=int(count.min()),empty_triangles=int((count==0).sum()))
        self.count=count
    def assign(self,level):return self.q[self.ranges[level]]
    def paint(self,background,patch):
        img=np.empty((self.S,self.S,len(background)),'u1')
        img[:]=background
        for c in self.charts:c.paint(img,self.S,patch)
        return img[::-1].copy()
def geometry(t,q=None):
    p,m=weld(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1.e-6)
    return Mesh(p,m,q)
def generate(root,dest,k,l,s,m):
    path,_=fbx(root,k,l,s)
    cache=root/'cache'/k/(path.name+'.npz')
    dst=dest/'edits'/k/path.name
    return rewrite(path,cache,dst,m.p,m.t,m.uv)
