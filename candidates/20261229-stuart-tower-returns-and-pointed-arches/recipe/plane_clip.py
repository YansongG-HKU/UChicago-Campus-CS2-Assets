"""Planar parallax-panel trim. Derive a subdivision from actual triangle sections.
Only remove cells with confirmed outward exits, leaving visible texture coordinates affine.
"""
from geo import *
from surface import Asset
from edge_class import classify
from proper_cuts import section,near_faces
from visibility import Wgrid
from glass_metrics import measure
from guard8 import unsafe
import shapely as sh
def to_mesh(t):
    return Mesh(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3))
def limits(m):
    m.lo=m.tri.min(1);m.hi=m.tri.max(1);return m
def split_lines(T,w,n):
    distance=(T-w[0,0])@n
    use=(distance.min(1)<-.00004)&(distance.max(1)>.00004)
    a=distance[use]
    q=T[use]
    b=np.roll(a,-1,axis=1)
    i,e=np.where((a<0)!=(b<0));f=a[i,e]/(a[i,e]-b[i,e])
    return (q[i,e]*(1.-f[:,None])+q[i,(e+1)%3]*f[:,None]).reshape(-1,2,3)
def triangulate(region):
    parts=sh.get_parts(sh.constrained_delaunay_triangles(region))
    if not len(parts):return np.zeros((0,3,2))
    return sh.get_coordinates(sh.orient_polygons(parts)).reshape(-1,4,2)[:,:3]
def crossings(m,w,eps=.00010):
    limits(m);g=group(w)
    found={};curve=[]
    for i,ix in w.groups.items():
        t=w.tri[ix];n=w.n[i];near=near_faces(m,t)
        if not len(near):continue
        hit=section(near,t,n,eps)
        if hit is None:curve.append(int(i))
        elif hit.length>.00010:found[int(i)]=round(hit.length,7)
    return found,curve
def depth(m,p,n):
    f,h,_=m.cast(p,np.broadcast_to(n,p.shape))
    return f,h,m.n[f]@n
def chart(v,normal):
    up=np.array([0.,0.,1.])
    if abs(normal[2])>.8:up=np.array([0.,1.,0.])
    x=np.cross(up,normal);x/=np.linalg.norm(x)
    return np.array([x,np.cross(normal,x)]).T
def windows(d,k,l):
    return Asset(d/'staged',d/'cache',k,j(d/'index.json')[k]['base'],l,'_Win')
def local_shell(m,w,n):
    if not hasattr(m,'part'):m.part=group(m)
    lo,hi=bounds(w)
    ii=np.flatnonzero(((m.hi>lo-.0002)&(m.lo<hi+.0002)).all(1))
    y=(m.tri[ii]-w[0,0])@n
    g=np.unique(m.part[ii[(y.min(1)<-.00004)&(y.max(1)>.00004)]])
    return to_mesh(m.tri[np.concatenate([m.groups[i] for i in g])])
def project(m,w,q,n,limit=7.,grid=.00002,roof=False):
    c=w.mean((0,1));R=chart(w,n)
    assert abs((w-c)@n).max()<.00002
    t=(w-c)@R
    T=near_faces(m,w)
    strips=split_lines(T,w,n)
    reg=sh.set_precision(sh.union_all(sh.polygons(t),grid_size=.0000002),grid_size=grid)
    assert reg.is_valid and isinstance(reg,sh.Polygon),(desc(w),reg.geom_type)
    lines=sh.linestrings((strips-c)@R)
    graph=sh.union_all([reg.boundary,*lines],grid_size=grid)
    cells=sh.get_parts(sh.polygonize(sh.get_parts(graph)))
    centers=sh.point_on_surface(cells)
    inside=sh.contains(reg,centers)
    inner=cells[inside];p=c+sh.get_coordinates(centers[inside])@R.T
    f,h,cos=depth(local_shell(m,w,n),p,n)
    bad=(f>=0)&(h<limit)&(cos>.01)
    if roof:
        # Where the side wing meets the cross gable, keep the exposed triangle
        # above the actual upper roof plane. Do not remove the entire light.
        family=(normal(T)@np.array([-7.8,0.,5.6])/np.hypot(7.8,5.6))>.9999999
        a=T[family]
        assert len(a)>0
        direction=normal(a)[0];off=(a@direction).max()
        assert abs(off-np.array([37.1,25.25,15.30])@direction)<.00004
        bad=(p@direction<off)
        assert np.sum(~bad)==1 and len(bad)in (2,3)
        if len(bad)==3:
            # The two upper levels have two pitched skins. Below the lower skin
            # there are street sightlines beneath the eave. Keep the inner panel.
            underside=T[(normal(T)@direction)<-.9999999]
            assert len(underside)
            base=(underside@direction).min()
            assert abs(off-base-.22*direction[2])<.00004
            bad&=p@direction>base
            assert bad.sum()==1
    masked=sh.union_all(inner[bad],grid_size=grid)
    show=sh.difference(reg,masked,grid_size=grid)
    show=sh.simplify(show,grid*4,preserve_topology=True)
    mask=sh.simplify(masked,grid*4,preserve_topology=True)
    hide=triangulate(mask)
    old=c+hide@R.T
    face=c+triangulate(show)@R.T
    A=np.c_[t.reshape(-1,2),np.ones(t.size//2)]
    M=np.linalg.lstsq(A,q.reshape(-1,2),rcond=None)[0]
    error=abs(A@M-q.reshape(-1,2)).max()
    assert error<.000001,error
    new_q=np.dstack([(face-c)@R,np.ones((len(face),3))])@M
    return face,new_q,old,dict(original=round(reg.area,7),trim=round(mask.area,7),shown=round(show.area,7),
        cells=len(inner),masked=int(sum(bad)),uv_fit_error=round(float(error),10),delta=round(float(abs(reg.area-show.area-mask.area)),9))
def validate(m,w,pieces,n,limit=7.,N=17):
    if not len(pieces):return {'valid':False,'n':0}
    p=(Wgrid(N)@pieces).reshape(-1,3)
    f,h,cos=depth(m,p,n)
    extra=0
    for _ in range(12):
        ix=np.where((f>=0)&(cos<=.005)&(h<limit))[0]
        if not len(ix):break
        extra+=len(ix)
        origin=h[ix]+.000005
        g,t,q=depth(m,p[ix]+origin[:,None]*n,n)
        f[ix]=g;h[ix]=origin+t;cos[ix]=q
    good=(f>=0)&(cos>.005)&(h<limit)
    return dict(valid=bool(good.all()),n=len(p),miss=int(sum(~good)),extra=extra,
                depth_mm=round(float(h[good].max(initial=0.)*1000.),5),coverage=round(float(good.mean()),8))
def sign_ok(q):
    det=np.linalg.det(q[:,1:]-q[:,:1])
    return all(np.min(np.sign(det)*np.linalg.det(z[:,1:]-z[:,:1]))>2.0e-9 for z in
        [q.astype('f4').astype('f8'),q.astype('f2').astype('f8'),q.astype('f4').astype('f2').astype('f8')])
def resolve_u(q):
    if sign_ok(q):return q,0.
    # Positive, single affine horizontal map across the panel, minimising its
    # maximum displacement subject to half conversion and triangle orientation.
    u=q[:,:,0];lo=u.min();hi=u.max()
    choices=np.arange(-64,65)/(128*2048)
    a,b=np.meshgrid(choices,choices)
    order=np.lexsort([a.ravel(),abs(a-b).ravel(),(a*a+b*b).ravel(),np.maximum(abs(a),abs(b)).ravel()])
    x=a.ravel()[order,None,None];y=b.ravel()[order,None,None]
    dest=u+x+(y-x)*(u-lo)/(hi-lo)
    signs=np.sign(np.linalg.det(q[:,1:]-q[:,:1]))
    v=q[:,:,1].astype('f2').astype('f8')
    ok=np.ones(len(order),bool)
    for new in [dest,dest.astype('f4')]:
        h=new.astype('f2').astype('f8')
        delta=(h[:,:,1]-h[:,:,0])*(v[:,2]-v[:,0])-(h[:,:,2]-h[:,:,0])*(v[:,1]-v[:,0])
        ok&=(signs*delta>2.e-9).all(1)
    j0=np.flatnonzero(ok)[0]
    result=q.copy();result[:,:,0]=dest[j0]
    assert sign_ok(result)
    return result,float(np.max(abs(result-q)))
