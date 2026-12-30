"""Extent of the opaque subgrade cap of each detached wing."""
from baseband import *
from rek_belts import R,E,both
from building_parts import soup,planar
from visibility_street import exposure
def outline(d,k):
    groups=[ground(m)[1]for m in meshes(d,k)[:2]]
    a,b=groups
    assert (a^b).area<.00003
    plates=[sh.Polygon(g.exterior)for g in parts2(b)]
    if k==R and len(plates)>1:
        # The three sides of the rear wing meet the central wing at two
        # corners, with a continuous outside wall around the other sides.
        wing=min(plates,key=lambda p:p.area)
        assert np.allclose(wing.bounds,[-9.144,3.266,9.144,21.554])
        plates=[max(plates,key=lambda p:p.area),sh.box(*wing.bounds)]
    return sh.union_all(plates,grid_size=.0001).simplify(.00015)
def floor(poly):
    parts=sh.get_parts(sh.constrained_delaunay_triangles(poly))
    assert abs(sum(sh.area(parts))-poly.area)<.0001
    return planar([sh.get_coordinates(p)[:3]for p in parts],0.,2,-1)
def test(d,k):
    h=outline(d,k)
    ms=meshes(d,k);m=ms[-1];u=ground(m)[0]
    print(k,len(u),h.area,len(floor(h)),len(floor(h))-len(u),'foot',ground(m)[1].area,flush=True)
    left=np.delete(np.arange(len(m.t)),u)
    t=np.vstack([m.tri[left],floor(h)])
    b=soup(t)
    q,w=exposure(b,np.arange(len(left)),n=9,num=28)
    mask=q+w==0
    print('covered',int(mask.sum()),left[mask].tolist(),flush=True)
    print('reverse',w.sum(),[(int(left[i]),int(w[i]))for i in np.argsort(-w)[:12]],flush=True)
    for l,x in enumerate(ms):
        sub=clip(h,ground(x)[1]);inside=floor(sub)
        print('area',l,round(sub.area,4),len(inside),flush=True)
        # Grid and per-triangle interior rays.
        Pm=sh.get_parts(sh.constrained_delaunay_triangles(sub))
        c=np.vstack([sh.get_coordinates(s)[:3].mean(0)for s in Pm])
        xx,yy=np.meshgrid(np.arange(-27.,27.,.07413)+.003,np.arange(-23.8,21.6,.07392)+.001)
        mask=sh.contains_xy(sub,xx,yy)
        c=np.vstack([c,np.c_[xx[mask],yy[mask]]])
        p=np.c_[c,np.full(len(c),.02)];i,v,_=x.cast(p,np.broadcast_to([0.,0.,1.],p.shape))
        print('overhead',len(i),(i<0).sum(),np.percentile(v,[0,1,99]),flush=True)
if __name__=='__main__':
 for k in both:test(P(sys.argv[1]),k)
