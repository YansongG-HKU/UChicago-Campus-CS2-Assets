"""Reconstruct lower openings using the source upper tiers. Preserve the original distant roof surfaces."""
from old_stones import *
from building_parts import solid,planar,box
from surface import topology
from support_scan import tags
from reveal_study import loose
from planeaudit import test
import shapely as sh
K=key('BurtonJudsonCourts')
def underside(t,z):
    shape=sh.union_all([sh.box(*np.r_[*bounds(v)].reshape(2,3)[:,:2].ravel()) for v in t],grid_size=.00001)
    p=sh.simplify(shape,.00001,preserve_topology=True)
    tris=sh.get_coordinates(sh.get_parts(sh.constrained_delaunay_triangles(p))).reshape(-1,4,2)[:,:3]
    return planar(tris,z,2,-1)
def arc(m,width=.70,curve=2):
    group(m)
    # Sections in Y,Z trace the two actual arches between the wall faces,
    # above the solid stone apron and the adjacent walk-through opening.
    vertices=[(19.3,0.)]
    for id0 in [4304,4481]:
        t=m.tri[m.groups[id0]]
        p=np.unique(t.reshape(-1,3)[:,1:].round(4),axis=0)
        p=p[p[:,1]<4.5]
        assert len(p)==11 and np.argmax(p[:,1])==5
        ii=[0,5,10]if curve==1 else [0,2,5,8,10]
        vertices.extend([(p[0,0],0.),*map(tuple,p[ii]),(p[-1,0],0.)])
    vertices.extend([(25.,0.),(25.,4.79),(19.3,4.79)])
    shell=solid(vertices,6.30-width*.5,6.30+width*.5,axis=0)
    ends=(np.ptp(shell[:,:,1],1)<.00001)&((abs(shell[:,0,1]-19.3)<.00001)|(abs(shell[:,0,1]-25.)<.00001))
    assert ends.sum()==4
    return shell[~ends]
def draft(d,width=.70,curve=2):
    a=readmesh(d,K,2);g=group(a);m=readmesh(d,K,1)
    a=asset(d,K,2)
    drop=list(np.r_[4,13,17,20,33,37,260:309,491:497])
    assert len(drop)==61
    assert set(g[np.arange(260,309)])=={260,264,268,270,272,303}
    under=defaultdict(list)
    for i in [68,89,92,105,110,114]:
        ix=a.groups[i];roof=a.tri[ix]
        lo,hi=bounds(roof)
        fascia=np.where(roof[:,:,2].max(1)<lo[2]+.221)[0]
        assert len(fascia)==4
        drop.extend(ix[fascia])
        z=round(float(lo[2]+.22),2)
        under[z].append(roof.round(4))
    cover=[underside(v,z) for z,v in sorted(under.items())]
    # Four outward apron quads. The two internal caps where the limestone meets
    # the two existing piers are deliberately omitted.
    curb=box([6.05,19.575,0],[6.55,21.875,1.14])
    curb=curb[abs(normal(curb)[:,1])<.1]
    arches=arc(m,width,curve)
    # A single triangle has the same exact extent as these three floor tiles.
    foot=planar([[(1.,-14.7),(1.,19.3),(11.6,19.3)]],0.,2,-1)
    original=sh.union_all(sh.polygons(a.tri[[3,23,26],:,:2]))
    assert original.symmetric_difference(sh.Polygon(foot[0,:,:2])).area<1.e-7
    drop.extend([3,23,26])
    keep=np.delete(a.tri,drop,axis=0)
    items=OrderedDict(body=keep,soffit=np.vstack(cover),arcade=arches,apron=curb,foot=foot)
    print('count',[(n,len(x))for n,x in items.items()])
    t=np.vstack(list(items.values()))
    return t,items
def diagnose(d,t):
    from visibility_street import exposure
    m=soup(t);q=test(m)
    print(len(t),len(loose(m)[1]),'planes',q['same']['count'],q['same']['pairwise_m2'],q['same']['pairs'][:3],topology(m.p,m.t),flush=True)
    print('edges',classify(m,readmesh(d,K,2,'_Win'))['interior_over_1mm'],flush=True)
    f,b=exposure(m,np.arange(len(t)),n=6,num=20)
    print('backs',sum(b),len(np.where(b)[0]),flush=True)
    for i in np.argsort(-b)[:10]:
        if b[i]:print(i,b[i],desc(t[i]),m.n[i].round(3))
if __name__=='__main__':
 d=P(sys.argv[1]);t,o=draft(d);diagnose(d,t)
