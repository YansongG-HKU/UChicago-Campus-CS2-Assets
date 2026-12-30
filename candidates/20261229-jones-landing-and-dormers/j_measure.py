"""Verify tread nosings, chimney positions, wall clearance, UV identity and blocked zones on re-import."""
from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('assertions needed')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
native=root/'analysis-native'
if not native.exists():native=root/'generation/native'
sys.path[:0]=list(map(str,[native,pkg/'recipe',pkg,tools,tools/'tools']))
from geo import *
from edge_class import classify
from window_match import support
from visibility_street import exposure
from panel_see import rays
from uv_match import canonical
from jones_frames import K,R
def scan(d):
    result=[]
    # Ground stair from the outer ends towards the 1.6 m landing.
    x=np.linspace(-5.298,5.298,569)
    y=np.linspace(1.789,3.68,63)
    U,V=np.meshgrid(x,y)
    uv=np.c_[U.ravel()-.5/np.sqrt(2),V.ravel(),np.full(U.size,1.801)]
    p=uv@R
    anchors=[(-11.5,7.,25.14),(5.7,9.,23.14),(14.6,9.,23.14)]
    cm=np.linspace(-.55,.55,37);cy=np.linspace(-.74,.74,47)
    dx,dy=np.meshgrid(cm,cy)
    wp=readmesh(d,K,0,'_Win')
    for l in range(3):
        b=readmesh(d,K,l);w=readmesh(d,K,l,'_Win')
        step=np.where(abs(U.ravel())<=3.2,1.6,1.6-.2*np.ceil((abs(U.ravel())-3.2)/.3-1.e-8))
        if l==2:step=np.clip(1.6-(abs(U.ravel())-3.2)*1.4/2.1,.2,1.6)
        ind,h,_=b.cast(p,np.broadcast_to([0.,0.,-1.],p.shape))
        diff=1.801-h-step
        foot=dict(points=len(ind),miss=int((ind<0).sum()),low=int((diff<-.0005).sum()),high=int((diff>.0005).sum()),
            worst_m=round(float(np.nanmax(abs(diff[ind>=0]))),7) if (ind>=0).any()else None)
        toe=p.copy();toe[:,2]=step+.0009
        tx,th,_=b.cast(toe,np.broadcast_to([0.,0.,-1.],p.shape))
        foot.update(surface_miss=int((tx<0).sum()),not_at_tread=int((abs(th-.0009)>.0005).sum()),
            max_at_tread=round(float(abs(th[tx>=0]-.0009).max()),7))
        tips=[]
        for x,y,z in anchors:
            o=np.c_[x+dx.ravel(),y+dy.ravel(),np.full(dx.size,z+1)]
            ix,ht,_=b.cast(o,np.broadcast_to([0.,0.,-1.],o.shape))
            tips.append(dict(points=len(ix),miss=int((ix<0).sum()),beyond_0_5_mm=int((abs(ht-1)>.0005).sum()),residual_max_m=round(float(abs(ht[ix>=0]-1).max()),7)))
        tag=dict(steps=foot,chimneys=tips,ordered_uv=np.array_equal(wp.uv,w.uv),same_uv=canonical(wp.uv)==canonical(w.uv),
            edge_hits=classify(b,w),backing=support(w,b))
        print(d.name,l,foot,[a['beyond_0_5_mm']for a in tips],tag['same_uv'],tag['edge_hits']['interior'],flush=True)
        result.append(tag)
    return result
def removed(d,active):
    out=[]
    for l in range(3):
        w=readmesh(d,K,l,'_Win')
        b=readmesh(active,K,l)
        g=group(w);ix=[]
        for i,s in w.groups.items():
            lo,hi=bounds(w.tri[s])
            if lo[0]>1 and hi[0]<3.5 and lo[1]>1.93 and hi[1]<1.99 and hi[2]<13.4:ix.extend(s)
        assert len(ix)==8
        ix=np.array(ix,int)
        nr=rays(b,w,ix,24,96,False,angles=(-40,-22,-10,-5,-1,-.1,.1,1,5,10,22,40,65,85))
        print(active.name,l,'removed exposed',int(nr.sum()),flush=True)
        out.append(dict(grid=24,azimuths=96,elevations=14,old_faces=ix.tolist(),front_and_back=nr.tolist()))
    return out
z={f:scan(root/f)for f in ('before','after')}
z['old_panels_behind_masonry']={f:removed(root/'before',root/f) for f in ('before','after')}
if (pkg/'entry.json').is_file():assert j(pkg/'entry.json')==z
else:savej(root/'entry.json',z)
