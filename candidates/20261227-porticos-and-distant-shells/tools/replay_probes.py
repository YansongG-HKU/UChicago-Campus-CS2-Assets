"""Independent physical cross-sections on the meshes from Blender readback, in metres."""
import sys
from pathlib import Path
import numpy as np
from review import j,save
from rays import Mesh,samples4,points
from window_match import data,corr,views
from components import topology
def cast(m,o,d):
    a=np.asarray(o,dtype='f8');u=np.broadcast_to(d,a.shape).copy()
    f,s,b=m.cast(a,u)
    result=np.full_like(a,np.nan)
    result[f>=0]=a[f>=0]+s[f>=0,None]*u[f>=0]
    return result
def down(m,x,y,z):
    u,v,w=np.broadcast_arrays(x,y,z)
    return cast(m,np.stack([u,v,w],-1).reshape(-1,3),[0.,0.,-1.])[:,2]
def measure(a,target):
    a=np.asarray(a);e=np.abs(a-target)
    return dict(samples=len(a),miss=int(np.sum(~np.isfinite(a))),over_1cm=int(np.sum(e>.01)),
        p95_m=round(float(np.nanpercentile(e,95)),6),max_m=round(float(np.nanmax(e)),6))
def van(m):
    x=np.linspace(-2.033,2.033,41)
    y=np.linspace(-22.7,-19.058,9)
    z=np.linspace(.06,.8,9)
    t=np.concatenate([down(m,x,q,1.15) for q in .5*(y[1:]+y[:-1])])
    xl=x[abs(x)<1.55]
    step=measure(t,np.repeat(z[1:],len(x)))
    landing=measure(down(m,xl,-18.68,1.15),.8)
    path=measure(down(m,x,-22.85,1.1),.06)
    door=measure(cast(m,np.c_[np.linspace(-1.5,1.5,45),np.full(45,-20.),np.full(45,1.1)],[0.,1.,0.])[:,1],-18.538)
    for v in (step,landing,path,door):assert v['miss']==v['over_1cm']==0,v
    return dict(treads=step,landing=landing,approach=path,door=door,step_heights_m=np.round(np.median(t.reshape(8,-1),axis=1),5).tolist(),body=topology(m.p,m.t))
def fisher(meshes):
    a=meshes[0][1]
    w=meshes[-1][1];m=meshes[-1][0];q,n,mass=points(w,samples4())
    i,d,err,_=corr(w,a)
    c=(q[:,:2]-[-14.,2.]);x=(n[:,:2]*c).sum(1)
    active=(((q[:,2]<6.5)&(abs(x-13.325)<.02))|((q[:,2]>7.)&(abs(x-11.736)<.02)))
    ib,h,_=m.closest(q,n)
    result=dict(far_samples=len(i),missing=int((i<0).sum()),uv_mismatch=int((err>1.e-4).sum()),
        p95_normal_m=float(np.percentile(abs(d),95)),bay_samples=int(active.sum()),within_wall_m=measure(h[active],-.018))
    assert result['missing']==result['uv_mismatch']==0
    return result
def front(m,name):
    if name.endswith('DodgeHall'):y,z,x,n=-13.8,6.,11.3,35
    else:y,z,x,n=-13.2,6.4,11.8,37
    a=np.linspace(1.5,x,n+1);a=.5*(a[:-1]+a[1:])
    pos=np.r_[a,-a]
    heights=down(m,pos,y-1.38,z+1.5)
    center=measure(down(m,np.linspace(-1.45,1.45,101),y+.22,z+1.5),z)
    r=np.linspace(1.7,10.95,101)
    cheeks=measure(down(m,np.r_[r,-r],y+.22,z+1.6),z+1.)
    target=np.tile(np.linspace(z,z/n,n),2)
    return dict(center=center,parapet=cheeks,treads=measure(heights,target),stair_levels_seen=np.unique(heights.round(4)).tolist())
def haskell(m):
    parts={}
    for tag,d,meas in [('north_axis',1,[22.21,22.16,22.18]),('south_axis',-1,[22.22,22.15,22.20])]:
        v=down(m,-1.215,d*np.linspace(6.6,19.2,129),29.)
        parts[tag]=dict(sample_count=len(v),local_m=np.percentile(v,[0,50,100]).round(5).tolist(),archived_ridge_relief_m=meas,
                median_difference_m=round(float(np.median(v)-np.median(meas)),5))
    return parts
def run(root,out):
    rows=j(root/'index.json')
    for k,r in rows.items():
        name=k.split('/')[1]
        if name not in ('DodgeHall','FayerweatherHall','FisherFineArts','VanPeltLibrary','HaskellHall'):continue
        layers=[data(root/'cache',k,r['base'],i) for i in range(3)]
        if name=='VanPeltLibrary':rep=list(map(van,[m for m,w in layers]))
        elif name=='FisherFineArts':rep=fisher(layers)
        elif name=='HaskellHall':rep=list(map(haskell,[m for m,w in layers]))
        else:rep=[front(m,name) for m,w in layers]
        if name!='FisherFineArts':print(name,str(rep[-1])[:300])
        else:print(name,rep)
        save(out/(k+'.json'),rep)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
