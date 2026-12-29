"""Replace the overly long south ramp by the existing run and actual landing height."""
from rc_stone import *
def steps(d):
    m=asset(d,K,1);p=m.tri
    high=(normal(p)[:,2]>.999)&(p[:,:,1].min(1)<-40.18)&(p[:,:,2].max(1)<.90)
    assert sum(high)==20, sum(high)
    t=p[high]
    x=np.unique(t[:,0,2].round(5))
    assert len(x)==5
    return [np.round(bounds(t[t[:,0,2].round(5)==z]),5).tolist()for z in x]
def crest(m):
    n=normal(m)
    caps=(abs(m[:,:,2]-26.0191).max(1)<.00002)&(n[:,2]>.99)
    assert sum(caps)==8
    out=[]
    for j in (True,False):
        f=m[caps&((m[:,:,0].mean(1)<0)==j)];assert len(f)==4
        (x,y,z),(X,Y,Z)=bounds(f)
        out.append(planar([[[x,y],[X,y],[X,Y]],[[x,y],[X,Y],[x,Y]]],z,2,1))
    return np.concatenate([m[~caps]]+out)
def sculpt(d):
    profile=0.  # Keep the original width of the lowest step through the simplified upper tiers.
    m,u,b,r=make(d)
    stages=steps(d)
    x,y,z=stages[-1][0]
    # The 0.2 metre stair run and level landing come from the measured leading edges.
    cut=float(round(y,5))
    back=-38.2471
    nx=normal(m)
    A=np.where((m[:,:,2].max(1)<.91)&(m[:,:,1].min(1)<-40.38))[0]
    assert len(A)==8
    q=m[A];lo,hi=bounds(q)
    assert lo[2]==0. and abs(hi[2]-.8297)<.00002
    # Keep the original front riser. Align both sides of the flight to the landing.
    band=m[A[np.abs(nx[A,1]+1.)<.0001]]
    assert len(band)==2
    x,y,z=lo;X,Y,Z=hi;h=band[:,:,2].max()
    assert abs(Y-back)<.0001
    y0=r['profile']['lo'][1]
    width=profile*(Y-y)/(y0-y)
    u0=profile*(cut-y)/(y0-y)
    q=np.array([[x,y,0.],[x,y,h],[x+u0,cut,Z],[x+width,Y,Z],[x+width,Y,0.],
                [X,y,0.],[X,y,h],[X-u0,cut,Z],[X-width,Y,Z],[X-width,Y,0.]])
    faces=np.array([[0,1,2],[0,2,3],[0,3,4],[5,6,7],[5,7,8],[5,8,9],[1,6,7],[7,2,1],[2,7,8],[8,3,2]])
    add=oriented(q[faces],q.mean(0))
    tm=np.delete(m,A,axis=0)
    for a,sgn in [(x,1.),(X,-1.)]:
        ix=(abs(tm[:,:,0]-a)<.00001)&(abs(tm[:,:,1]-Y)<.00001)&(tm[:,:,2]<.85)
        tm[:,:,0][ix]+=width*sgn
        ix=(abs(b[:,:,0]-a)<.00001)&(abs(b[:,:,1]-y0)<.00001)
        b[:,:,0][ix]+=profile*sgn
    core=crest(np.concatenate([tm,band,add]))
    assert len(core)+len(u)+len(b)==500
    r['stair']=stages;r['taper_m']=profile
    return core,u,b,r
