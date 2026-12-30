"""Coordinates on the original measured Baker bars in the far atlas."""
import numpy as np
def stations(ref,q,count=33):
    coords=[];type=[];legend=[]
    for (label,j),config in ref.masks.items():
        ix=np.flatnonzero((ref.spans==j)&(ref.desc==label))
        pts=q[ix][[0,0,0,1],[0,1,2,2]]
        start,end=config['bounds'];axis=config['axis']
        cross=np.linspace(.006,.994,count)
        bars=[np.tile([max(start,a),min(end,b)],(count,1))for a,b in sorted(config['ranges'])if b>start and a<end]
        if axis:
            z=np.asarray(config['upper'])
            bars.append((1.-cross[:,None])*z[0]+cross[:,None]*z[1])
        keys=[]
        for i,x in enumerate(bars):
            if i and np.all(x[:,0]>bars[i-1][:,1]):keys.append((bars[i-1][:,1],x[:,0],False))
            keys.append((x[:,0],x[:,1],True))
        for a,b,solid in keys:
            u,v=cross,(.5*(a+b)-start)/(end-start)
            if axis==0:u,v=v,u
            pos=pts[0]+u[:,None]*(pts[1]-pts[0])+v[:,None]*(pts[3]-pts[0])
            coords.append(pos*512)
            type.append(solid)
            legend.append((label,j))
    S=np.asarray(type)
    assert S.sum()==135 and (~S).sum()==112
    return np.array(coords),S,legend
def probe(A,sites,scale=8,quant=False):
    h=len(A)//scale
    v=A.astype(float).reshape(h,scale,h,scale).mean((1,3))
    if quant:v=np.rint(v)
    x,y=np.moveaxis(sites/scale-.5,-1,0)
    i=np.floor(x).astype(int);j=np.floor(y).astype(int)
    assert i.min()>=0 and i.max()<h-1 and j.min()>=0 and j.max()<h-1
    a=x-i;b=y-j
    return ((v[j,i]*(1.-a)+v[j,i+1]*a)*(1.-b)+(v[j+1,i]*(1.-a)+v[j+1,i+1]*a)*b)/255.
def score(A,sites,S,quant=False):
    for scale in (1,2,4,8):
        z=probe(A,sites,scale,quant)
        on=z[S].min(1);off=z[~S].max(1)
        print(scale,'low',np.round(np.quantile(on,[0,.1,.5]),3),'high',np.round(np.quantile(off,[.5,.9,1]),3),'fail',sum(on<.5),sum(off>=.5))
