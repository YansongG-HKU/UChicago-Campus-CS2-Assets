"""The 68 fascia and aperture operations precede these small carved details. No exposed station is estimated from a photograph."""
from geo import *
from bill_mount import colour
def dimensions(t):
    lo,hi=bounds(t)
    return lo,hi,hi-lo,(hi+lo)/2
def tower(c):
    x,y=c[:2]
    walls=[(0,np.sign(x)*v) for v in [16.,30.]]+[(1,v) for v in [-9.,-23.]]
    ax,w=min(walls,key=lambda p:abs(p[1]-c[p[0]]))
    assert abs(w-c[ax])<.47
    return ax,w
def heel(t,ax,w,remain):
    p=t.copy()
    sgn=np.sign(t[:,:,ax].mean()-w)
    co=(t[:,:,ax]-w)*sgn
    rear=np.min(co);face=np.max(co)
    assert abs(rear-face)>.01 and np.min([rear-remain])>.00005,(desc(t),ax,w,rear,remain)
    assert np.max(np.minimum(abs(co-rear),abs(co-face)))<.0001
    p[:,:,ax][co<rear+.0001]=w+remain*sgn
    assert (normal(t)*normal(p)).sum(1).min()>.9999
    return p
def deepface(a,i,outer):
    ix=a.group(i);t=a.tri[ix].copy()
    assert normal(t)[:,1].max()<-.999
    t[:,:,1]=outer
    links={}
    for f in t:
        for x,y in zip(f,np.roll(f,-1,0)):
            v,w=tuple(x.round(4)),tuple(y.round(4))
            if (w,v)in links:del links[w,v]
            else:links[v,w]=(x,y)
    assert len(links)==len(t)+2
    side=[]
    for x,y in links.values():
        v=x.copy();w=y.copy();v[1]=w[1]=-17.
        side.extend([[y,x,v],[v,w,y]])
    return np.vstack([t,side]),np.vstack([a.q[ix],colour(side,a,ix)])
def base_details(n,a):
    out=[];keys=Counter()
    def add(ix,p,q,name):
        keys[name]+=1
        out.append((ix,p,q,dict(group=int(ix[0]),name=name,added=len(p)-len(ix))))
    # Measured front faces and seams of the middle cards agree with the main solids.
    collars={}
    for i,g in n.groups.items():
        if len(g)!=20:continue
        t=n.tri[g];lo,hi,d,c=dimensions(t)
        if .925<d[2]<1.001 and abs(min(d[:2])-.14)<.0001:
            collars[tuple(c.round(3))]=i
    assert len(collars)==24
    for i,g in sorted(a.groups.items()):
        if len(g)not in (2,4,12,20,24,96):continue
        t=a.tri[g];q=a.q[g];lo,hi,d,c=dimensions(t)
        z=lo[2]
        if len(t)==12 and abs(z-38.)<.0001 and abs(d[2]-2.6)<.0001:
            ax,w=tower(c)
            add(g,heel(t,ax,w,-.002),q,'belfry ribs')
        elif len(t)in(20,4)and tuple(c.round(3))in collars and .925<d[2]<1.001:
            j=collars[tuple(c.round(3))];ids=n.group(j)
            u=n.tri[ids]
            assert abs(np.delete(np.array(bounds(t))-bounds(u),int(d[:2].argmin()),1)).max()<.00005
            ax,w=tower(c) if z>33. else (1,-17.)
            add(g,heel(u,ax,w,.17),n.q[ids],'gable apex')
        elif a.level==1 and len(g)==24 and abs(c[1]+17.30)<.0001 and d[2]>8.:
            u,uv=deepface(a,i,-17.46 if z>10 else -17.41)
            add(g,u,uv,'south arcade')
        elif (not a.level and i in (4605,4611,4659)) or (a.level and i==924):
            j=n.group(4605 if a.level else i)
            # The two bosses and divider are inside the entrance. Keep their facing side inside,
            # seat the reverse on the original wood, remove only the cap exactly on that wood.
            u=n.tri[j];door_y=float(np.min(n.tri[n.group(0)][np.abs(n.tri[n.group(0)][:,:,1]+16.78)<.00005,1]))
            assert abs(door_y+16.78)<.00005
            p=heel(u,1,-16.78,0.)
            keep=(p[:,:,1]>-16.77999).any(1)
            add(g,p[keep],n.q[j][keep],'internal hardware')
        elif a.level==0 and len(g)in(12,96):
            if len(g)==12 and abs(d[0]-.12)<.00005 and abs(d[1]-.12)<.00005 and min(abs(z-h)for h in [5.45,26.25,29.25])<.0001:
                ax,w=tower(c) if z>29. else (1,-17.)
                add(g,heel(t,ax,w,.15),q,'vertical fillets')
            if len(g)==96:
                if abs(z-34.378)<.001:
                    ax,w=tower(c);r=.15
                elif abs(c[1]+17.4)<.15 and min(abs(z-h)for h in [24.60,24.257,28.643,26.502,23.507])<.001:
                    ax,w=1,-17.
                    r=.16 if z>=26. else (-.002 if z>24.1 else .066)
                else:continue
                add(g,heel(t,ax,w,r),q,'rosettes')
    print('carvings',keys,flush=True)
    assert keys['gable apex']==24 and keys['belfry ribs']==110
    return out
