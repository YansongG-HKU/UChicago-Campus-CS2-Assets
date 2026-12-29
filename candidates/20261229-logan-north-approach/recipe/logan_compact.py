"""Generate the distant outline solely from measured near/middle coordinates. Units are metres."""
from house_hull import block,prism,unite,extract,soup,topology,test
from geo import *
from logan_light import K,windows
def b(x,y,z,X,Y,Z):
    return block([x,y,z],[X,Y,Z])
def measured(a,i,note=None):
    t=a.tri[a.group(i)].round(3)
    lo,hi=bounds(t)
    assert len(t)>=12 and (np.ptp(t.reshape(-1,3),axis=0)>.001).all()
    if note is not None:note.append([int(i),lo.tolist(),hi.tolist()])
    return block(lo,hi)
def steps(a):
    # Components overlap in the source. Retain their exterior and the raised 17 m rectangle beside them.
    c=measured(a,4597)
    ids=a.group(4611,4617)
    v=a.tri[ids].round(3);n=normal(v);t=v[n[:,2]>.9999]
    x=[]
    for i,h in enumerate((.84,.56,.28)):
        p=t[t[:,0,2]==h]
        assert len(p)==2
        lo,hi=bounds(p)
        assert abs(lo-[-7.975,43.715+.55*i,h]).max()<.0001
        assert abs(hi-[.025,44.815+.55*i,h]).max()<.0001
        x.append(block(lo*[1.,1.,0.],hi))
    return unite([c,*x])
def cantilever_recess(d):
    a=windows(d,K,0);q=windows(d,K,1)
    assert abs(a.tri-q.tri).max()<.00005
    cuts=[]
    for i in [22]:
        t=a.tri[a.group(i)].round(3);n=normal(t)[0].round(4)
        low,high=bounds(np.vstack([t+.22*n,t-.018*n]))
        cuts.append(block(low,high))
    return cuts[0]
def envelope(d):
    a=asset(d,K,0)
    t=a.tri[a.group(1407)].round(3);n=normal(t)
    points=t[n[:,2]<-.99999];base=points[(points[:,:,2]==0).all(1)]
    assert len(base)==6
    import shapely as sh
    outline=sh.union_all(sh.polygons(base[:,:,:2])).simplify(.00001)
    assert abs(outline.area-474)<.0001
    tower=prism(list(outline.exterior.coords)[:-1],0.,float(t[:,:,2].max()))
    wall=measured(a,0)
    lo,hi=bounds(a.tri[a.group(743)].round(3))
    hi[2]=a.tri[a.group(4031),:,2].mean().round(3)
    roof=block(lo,hi)
    spine=measured(a,1361)
    # Original louvres return to the tower skin and the cantilever above them.
    cover=b(-2.875,38.565,28.,-2.849,39.315,40.5)
    parts=[wall,roof,spine,tower,measured(a,2713),cover]
    # The upper balcony and two columns.
    parts.extend([measured(a,2723),measured(a,2729)])
    posts=[]
    for i in [2735,2741]:
        lo,hi=bounds(a.tri[a.group(i)].round(3));hi[2]=43.575
        x,y,z=lo;X,Y,Z=hi
        posts.append(prism([[x,y],[X,(y+Y)/2],[x,Y]],z,Z+.002))
    parts.extend([measured(a,2795),measured(a,2801),steps(a),measured(a,4176)])
    # Door backing, bottom seated on the threshold.
    parts.append(b(-5.976,42.367,.05,-.975,42.385,3.5))
    # Replace the measured 0.01 m joint below each sawtooth with an edge on the studio roof.
    T=a.tri[a.group(2807)].round(3)
    peaks=T[T[:,:,2]==13.5][:,1]
    assert np.array_equal(np.unique(peaks),np.round(np.arange(9)*10.-38.935,3))
    ridges=[[-45.735,10.6]]
    for y in np.unique(peaks):
        ridges.extend([[y,13.50],[round(y+3.2,3),10.6]])
    ridges.extend([[44.265,10.52],[-45.735,10.52]])
    parts.append(prism(ridges,-36.975,-5.975,0))
    core=unite(parts)
    result=(core-cantilever_recess(d)).as_original().simplify(.00001)
    t=np.vstack([extract(result),*[extract(x)for x in posts]])
    m=soup(t)
    print('distant',len(t),topology(m.p,m.t,.00005),[len(s["pairs"])for s in test(m).values()])
    assert not any(topology(m.p,m.t,.00005).values())
    assert not any(s['count']for s in test(m).values())
    assert len(t)+34+26<=500
    return t
if __name__=='__main__':envelope(P('v199'))
