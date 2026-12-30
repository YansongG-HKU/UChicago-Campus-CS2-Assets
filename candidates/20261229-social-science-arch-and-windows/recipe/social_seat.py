from social_panes import *
from soc_lip import lip
from social_nearest import tracery
def cap():
    # Existing pediment fascia: measured span 8.60, eave 12.98, ridge 14.18.
    return solid([(12.455,2.60),(12.455,11.20),(12.98,11.20),(14.18,6.9),(12.98,2.6)],11.67518,11.989,1)
def cove(a,w,faces,t,dead,info):
    # Keep the measured arch profile. Join its two 60 mm end gaps, close the
    # back and top along the pier edges at z=12.50 and y=7.275, hold the two reveals.
    found=[]
    for i,s in a.groups.items():
        p=t[s];lo,hi=bounds(p);b=np.r_[lo,hi]
        if len(s)==24 and np.allclose(b,[4.1,7.275,4.15,9.7,11.675,12.5],atol=.0001):found.extend(s.tolist())
        if len(s)==2 and np.allclose(b,[2.6,7.275,12.,11.2,11.675,12.],atol=.0001):found.extend(s.tolist())
    assert len(found)==26,len(found)
    dead.extend(found)
    # Radius is carried by the measured six straight sections. End verticals shift inward
    # to the piers. Top extends into the front coping, which picks up the two original bands.
    boundary=[(4.15,4.04),(4.15,4.1),(4.825,4.66),(5.305,5.668),(5.65,6.9),
      (5.305,8.132),(4.825,9.14),(4.15,9.7),(4.15,9.76),(12.50,9.76),(12.5,4.04)]
    old=t[found].reshape(-1,3)
    for z,x in boundary[1:8]:
        assert np.linalg.norm(old-[x,11.675,z],axis=1).min()<.0001
    a1=solid(boundary,7.275,11.675,1)
    # Ends are both in contact with the existing opaque pier sides.
    a1=a1[abs(normal(a1)[:,0])<.999]
    faces.extend([a1,cap()]);info['portal']=[len(a1),len(faces[-1])]
def direct(a,s,c,lo,hi):
    z=lo[2];sign=1. if c[1]>0 else -1.
    n=np.array([0.,sign,0.])
    x=c[0];y=c[1]
    if 13.<x<22. and (y<-12.93 or y>11.08) and 7.<z<19 and 15.9<x<22 and abs(y+.925)>12.85:
        if abs(x-19)>1.93:ang=np.pi*3/8
        else:ang=np.pi/8
        n=np.array([np.sign(x-19.)*np.sin(ang),sign*np.cos(ang),0.])
        if len(s)==72:n=np.array([0.,sign,0.])
    elif x>25:n=np.array([1.,0.,0.])
    elif 12.4<x<13.0 and 1.<z<21:n=np.array([-1.,0.,0.])
    return n
def adjust(a,l,faces,t,dead,info):
    # Close just the back clearance at the central first-storey window of the east transept.
    for mirror in [-1,1]:
        for edge in faces:
            lo,hi=bounds(edge)
            if lo[0]<16.7 or hi[0]>21.3 or not 1.30<lo[2]<1.45 or hi[2]>4.72:continue
            rear=12.925 if mirror==-1 else 11.075
            if lo[1]*mirror<0:continue
            dec=edge[:,:,1]*mirror
            if abs(dec.min()-rear-.009)>.0001:continue
            edge[np.abs(dec-dec.min())<.00005,1]=mirror*(rear-.0007)
    ids=tags(np.vstack([t,*faces]),(.001,))[0];labels=ids[:len(t)]
    wall=np.vstack([t,*faces])[ids==ids[0]]
    wl=wall.min(1);wh=wall.max(1)
    seen=defaultdict(list)
    for id in np.unique(labels):
        s=np.flatnonzero(labels==id)
        p=t[s].copy();lo,hi=bounds(p);n0=len(s);c=(lo+hi)*.5
        if lo[2]<.01:continue
        dir=direct(a,s,c,lo,hi)
        target='detail';cap=.24
        if lo[2]>24.65 and n0==24:target='dormer verge'
        elif lo[2]>21.5 and hi[2]<22.05:target='cornice'
        elif abs(lo[2]-6.125)<.001 and n0==12:target='bead'
        elif n0==384 and lo[2]>9.:
            dir=np.array([0.,0.,-1.])
            cap=.73
            target='arch tracery'
        elif n0==384:
            target='tracery'
            dir,dist=tracery(p,wall,wl,wh)
            step=round(float(dist-.00016),5)
            t[s]=p-dir*step
            seen[target].append([int(id),n0,dir.round(8).tolist(),step])
            print('mount',id,desc(p),dir.round(4),step,flush=True)
            continue
        elif n0==12 and abs(lo[2]-8.524)<.002:
            # Ends of the transom sit in the existing reveal. Do not push it into the glass.
            p[:,:,0]+=.043*np.sign(p[:,:,0]-c[0])
            t[s]=p
            seen['transom'].append([int(id),n0,[1.,0.,0.],.043])
            continue
        elif n0==12 and abs(lo[2]-22.52)<.002:target='gable sill'
        elif n0==36:
            # The leading edge of the crown projects past the returned mullions.
            # Continue only its lintel, keeping the original decorative profile.
            z=hi[2]-.23
            span=.19
            side=np.cross(dir,[0.,0.,1.])
            width=(p@side).max()-(p@side).min()
            mat=np.column_stack([side,dir,[0,0,1.]])
            assert np.linalg.det(mat)>.99999
            dep=(p@dir).max()
            low=[c@side-width*.5+span,dep-.262,z+.047]
            high=[c@side+width*.5-span,dep-.038,z+.185]
            faces.append(box(low,high)@mat.T)
            seen['cornice return'].append([int(id),n0,dir.tolist(),.224])
            continue
        elif n0 in (12,24) and lo[2]<20 and hi[2]<21 and hi[2]-lo[2]<.26:target='sill'
        elif n0 in (36,72):target='label'
        else:
            raise ValueError(('unclassified',id,len(s),desc(p)))
        x=lo-dir*cap;y=hi-dir*cap
        keep=(wh>np.minimum(lo,x)-.001).all(1)&(wl<np.maximum(hi,y)+.001).all(1)
        nearby=wall[keep]
        if not len(nearby):
            raise ValueError(('no surface',id,n0,desc(p)))
        # Shift each coherent detached detail until the first contact of one of
        # its original faces with a structural surface. No stretch or shape change.
        def hit(v):
            q=p-v*dir
            labels0=tags(np.vstack([q,nearby]),(.000002,))[0]
            return np.isin(labels0[len(p):],labels0[:len(p)]).any()
        first=None;prev=0.
        for test in np.arange(.0035,cap+.0035,.0035):
            if hit(test):first=test;break
            prev=test
        if first is None:
            raise ValueError(('no hit',id,n0,desc(p),dir.round(3)))
        for _ in range(9):
            mid=(prev+first)*.5
            if hit(mid):first=mid
            else:prev=mid
        step=round(float(prev-.00017),5)
        assert step>0
        t[s]=p-dir*step
        seen[target].append([int(id),n0,dir.round(8).tolist(),step])
    print('adjusted',[(k,len(b),max(x[-1]for x in b))for k,b in seen.items()],flush=True)
    info['translate']=dict(seen)
