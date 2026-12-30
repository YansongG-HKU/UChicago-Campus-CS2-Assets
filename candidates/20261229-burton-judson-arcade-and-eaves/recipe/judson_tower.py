"""Use measured low passage ceilings and return the two thin parapet ledges."""
from judson_ends import *
def rect(z,axis,sign,x,y,X,Y):
    return planar([[[x,y],[X,y],[X,Y]],[[X,Y],[x,Y],[x,y]]],z,axis,sign)
def replace_flat(t,ids,axis):
    # Retriangulate an exactly equal planar region, without changing the grade outline.
    old=t[ids];n=normal(old)[:,axis]
    off=old[0,0,axis]
    assert abs(old[:,:,axis]-off).max()<.000001 and (n*n[0]>.999999).all()
    q=np.roll(old,2-axis,axis=2)[:,:,:2]
    region=sh.union_all(sh.polygons(q),grid_size=.000001)
    r=sh.simplify(sh.normalize(region),.000001,preserve_topology=True)
    assert r.symmetric_difference(region).area<1.e-8
    return planar(sh.get_coordinates(sh.constrained_delaunay_triangles(r)).reshape(-1,4,2)[:,:3],off,axis,n[0])
def crown(d,t):
    assert len(t)==500
    # The side wings end at y=25. The eastern tunnel's four full-height
    # and two partial internal faces are redundant after the ceiling is seated.
    remove=[62,63,68,69,76,77]
    assert set(np.round(t[remove,:,0].ravel(),3))=={29.9,36.9}
    remove.extend([*range(35,46),89,90])
    # Two courts meet the wings at x=+-37.4, leaving a small offset at the
    # west portal. Keep the face that closes this offset pointing north.
    z=6.35
    s=readmesh(d,K,1)
    blocks=[]
    for x,X in [(-38.,-31.4),(31.2,35.6)]:
        p=np.array([[(x+X)*.5,30.5,2.]])
        f,h,_=s.cast(p,np.array([[0.,0.,1.]]))
        assert f[0]>=0 and s.n[f[0],2]<-.99999 and abs(h[0]+2.-z)<.00002
        blocks.append(rect(z,2,-1,x,25.,X,36.))
    t=t.copy()
    near=t[:100,:,2]
    near[abs(near-6.4)<.00001]=z
    blocks.append(rect(25.,1,1,0.,-38.,z,-37.4))
    yz=[(-37.4,z),(-31.4,z),(-31.4,0.),(31.2,0.),(31.2,z),(35.6,z),
        (35.6,0.),(37.4,0.),(37.4,15.3),(-37.4,15.3)]
    surf=sh.Polygon(np.array(yz)[:,::-1])
    blocks.append(planar(sh.get_coordinates(sh.constrained_delaunay_triangles(surf)).reshape(-1,4,2)[:,:3],25.,1,-1))
    for ids,axis in [(list(range(23,31)),2),([58,60,61],0),([64,66,67],0)]:
        blocks.append(replace_flat(t,ids,axis))
        remove.extend(ids)
    # Keep both extrema in height and the projected drip edge at mid-height.
    # The inset side abuts the tower. Return both ends to the actual wall.
    group(s)
    for g,root,y0,edge in [(3424,397,25.,24.755),(3414,399,36.,36.245)]:
        ledge=s.tri[s.groups[g]];lo,hi=bounds(ledge)
        assert max(abs(lo[2]-28.075),abs(hi[2]-28.325),min(abs(lo[1]-edge),abs(hi[1]-edge)))<.00002
        assert abs(t[root:root+2,:,2]-28.325).max()<.00001
        prism=solid([(y0,28.075),(edge,28.2),(y0,28.325)],-39.3,-30.1,axis=0)
        blocks.append(prism[abs(prism[:,:,1]-y0).max(1)>.0001])
        remove.extend([root,root+1])
    new=np.concatenate([np.delete(t,remove,axis=0),*blocks])
    assert len(new)<=500,len(new)
    return new
def heel(d,t):
    # Align only the projecting feet. All tower caps, ridge endpoints and
    # the inside lines of the four small shafts retain their source positions.
    a=asset(d,K,2)
    for r in [108,118,128,138]:
        f=t[r:r+10]
        assert np.array_equal(f,a.tri[a.groups[150+(r-108)]])
        bottom=abs(f[:,:,2]-28.7)<.00002
        assert bottom.sum()==12
        for axis,lo,hi in [(0,-39.3,-30.1),(1,25.,36.)]:
            u=f[:,:,axis]
            u[bottom]=np.clip(u[bottom],lo,hi)
    for root,axis,coord in [(325,1,36.),(330,0,-48.)]:
        for i in a.groups[root]:
            ix=np.where((t==a.tri[i]).all((1,2)))[0]
            assert len(ix)==1
            v=t[ix[0]]
            live=(abs(v[:,2]-14.6)<.0001)&(abs(v[:,axis]-coord)<1.)
            assert np.max(abs(v[live,axis]-coord),initial=0.)<=.35001
            v[live,axis]=coord
    return t
