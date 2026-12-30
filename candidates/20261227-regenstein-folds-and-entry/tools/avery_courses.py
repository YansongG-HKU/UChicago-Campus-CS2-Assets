"""Re-seat the V7 nine-bay wall under the surviving trim. All coordinates are model metres, not a surveyed plaza."""
from surface import Asset,flat,normal,topology
from loft import panel,footprint_ring,fill_ring,map_face,mapped
from review import j,save
from pathlib import Path
from anchor_faces import fbx
from support_scan import tags
from rays import Mesh
from components import components
import sys,numpy as np
K="Columbia/AveryHall"
WALL=.517
def rings():
    faces=[]
    for D,z in [(.4284,-.238),(.4284,1.666),(WALL,2.618),(WALL,22.372)]:
        faces.append(footprint_ring([[-22.36-D,-7.33-D],[22.86,-7.33-D],[22.86,9.81+D],[-22.36-D,9.81+D]],z))
    return faces
def course(a,t,z0,z1,donor,axis,sign):
    d=1-axis;u=t[:,:,d]
    v=(u-u.min())/np.ptp(u)
    h=(t[:,:,2]-t[:,:,2].min())/np.ptp(t[:,:,2])
    return map_face(a,donor,axis,sign)(np.stack([v,z0+(z1-z0)*h],2),True)
def courses(a,l):
    side=a.group([8963,4715][l])
    lower=a.group(12);rear=a.group([10563,5781][l])
    core=a.group(0);high=core[a.tri[core,:,2].max(1)>2];low=core[a.tri[core,:,2].min(1)<1.66]
    edges=rings()
    solid=[];uv=[]
    donors=[lower,low,rear,side]
    for p,(b,u) in enumerate(zip(edges,edges[1:])):
        for i in range(4):
            r=(i+1)%4;axis=1-i%2;sign=[-1,1,1,-1][i]
            t=panel([b[i],b[r],u[r],u[i]])
            if p==2:chart=course(a,t,(2.618-1.666)/(22.372-1.666),1,high,axis,sign)
            else:chart=course(a,t,p*2/3 if p else 0,2/3 if not p else 1,donors[i],axis,sign)
            solid.append(t);uv.append(chart)
    for ring,up in [(edges[0],False),(edges[-1],True)]:
        t=fill_ring(ring,up)
        solid.append(t);uv.append(mapped(t,map_face(a,high if up else low,2,1 if up else -1)))
    t=np.concatenate(solid);q=np.concatenate(uv)
    stats=topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1.e-5)
    assert not any(stats.values()),stats
    return [0,12,[8963,4715][l],[10563,5781][l]],t,q
def curb(a,l):
    g=a.group([11169,5787][l])
    p=a.tri[g].copy();q=a.q[g].copy()
    # Continue the bottom four corners to the same below-grade line as the front staircase.
    b=abs(p[:,:,2]-.44)<.0001
    assert b.all(1).sum()==2 and p[b].shape==(18,3)
    r=footprint_ring([[-2.844,10.048],[3.344,10.048],[3.344,14.808],[-2.844,14.808]],-.238)
    h=r.copy();h[:,2]=.44
    for v,u in zip(h,r):
        match=np.linalg.norm(p-v,axis=2)<.00005
        p[match&b.all(1)[:,None]]=u;p[match&~b.all(1)[:,None]]=v
    walls=[];uv=[]
    donor=a.group(12)
    for i in range(4):
        k=(i+1)%4
        t=panel([r[i],r[k],h[k],h[i]])
        axis=1-i%2
        if i in (0,2):
            chart=course(a,t,0,1,a.group([10563,5781][l]) if i==2 else donor,axis,-1 if i==2 else 1)
        else:chart=course(a,t,0,1,donor,axis,1 if i==1 else -1)
        walls.append(t);uv.append(chart)
    t=np.concatenate([p]+walls)
    check=topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1e-5)
    assert not any(check.values()),check
    return g,t,np.concatenate([q]+uv)
def endblocks(a,l):
    # Return the trim at a corner before the adjoining band, retaining its entire exposed length.
    out={}
    for i in [18,24,30]+[[10545,10551,10557],[5763,5769,5775]][l]:
        t=a.tri[a.group(i)].copy()
        t[:,:,0][t[:,:,0]<-22]=-22.358
        out[i]=t
    for i in [[9528,9534],[5016,5022]][l]:
        t=a.tri[a.group(i)].copy()
        t[:,:,0][t[:,:,0]>-22.5]=-22.362
        t[:,:,2][t[:,:,2]>22.37]=21.71
        out[i]=t
    for i in [36,42]+[[10521,10527,10533,10539],[5739,5745,5751,5757]][l]:
        t=a.tri[a.group(i)].copy()
        if i==42:t[:,:,0][t[:,:,0]>22.85]=22.858
        t[:,:,2][t[:,:,2]>22.37]=21.71
        out[i]=t
    # Seat horizontal rails 4 mm behind their crossing uprights, using only exposed pairs.
    from plate_rays import inspect
    _,(_,i1,i2,A,vis)=inspect(Mesh(a.p,a.t))
    rev=np.zeros(len(a.t),int)
    for j,g in a.groups.items():rev[g]=j
    for u,v in set(zip(rev[i1[vis>0]],rev[i2[vis>0]])):
        if u in out or v in out or u==0 or v==0 or u==v:continue
        t,s=a.tri[a.group(u)].copy(),a.tri[a.group(v)].copy()
        if {u,v}==set(([391,397] if not l else [307,313])):
            x=max(u,v);t=a.tri[a.group(x)].copy()
            t[:,:,2][t[:,:,2]>6.70]-=.005;out[x]=t
            continue
        if np.ptp(t[:,:,2])>np.ptp(s[:,:,2]):t,s=s,t;u,v=v,u
        if len(t)!=12 or np.ptp(t[:,:,2])>.31 or np.ptp(s[:,:,2])<2:continue
        ax=np.argmin(np.ptp(t[:,:,:2],axis=(0,1)))
        t[:,:,ax]-=.004*np.sign(t[:,:,ax].mean())
        out[u]=t
    # Snap the two triangulated side fans to each measured end plane.
    j=[1029,843][l];t=a.tri[a.group(j)].copy()
    for x in [-1.8444,2.3444]:t[:,:,0][abs(t[:,:,0]-x)<.0001]=x
    for y in [-12.328,-13.042,-13.756,-14.47,-15.184]:
        t[:,:,1][abs(t[:,:,1]-y)<.0001]=y
    out[j]=t
    return out
def detailed(base,out,l):
    src=base/'staged';k=K
    nm=j(base/'index.json')[k]['base']
    a=Asset(src,base/'cache',k,nm,l)
    cut=[];T=[];Q=[];N=[];sectors=[]
    def add(g,t,q,n=None):
        cut.extend(g)
        T.append(t);Q.append(q);N.append(flat(t) if n is None else n);sectors.append(np.full(len(t),len(T)))
    ids,t,q=courses(a,l)
    add(a.group(*ids),t,q)
    add(*curb(a,l))
    for i,points in endblocks(a,l).items():
        g=a.group(i);add(g,points,a.q[g],a.n[g])
    count=0;arches=0
    for i,g in a.groups.items():
        t0=a.tri[g]
        if len(g)==32 and np.ptp(t0,axis=(0,1)).min()<.0001:
            # Keep all stone arch corner samples, reverse the inwards normal and the matching loop order together.
            u=t0.mean((0,1))-[.25,1.24,0]
            assert np.max(normal(t0)@u)<-6
            add(g,t0[:,::-1],a.q[g,::-1]);arches+=1
        if len(g)!=28 or t0[:,:,1].min()<10.5 or abs(t0[:,:,2].min()-.387635)>.0001:continue
        assert abs(t0[:,:,2].max()-1.63)<.0001
        t=t0.copy();t[:,:,2][t[:,:,2]<.5]=-.238
        add(g,t,a.q[g],a.n[g]);count+=1
    assert count==8 and arches==21,(count,arches)
    assert len(set(cut))==len(cut)
    return a.write(out/'edits',cut,np.concatenate(T),np.concatenate(Q),np.concatenate(N),np.concatenate(sectors))
if __name__=='__main__':
    base,out=map(Path,sys.argv[1:3])
    save(out/'records'/(K+'-courses.json'),[detailed(base,out,l) for l in (0,1)])
