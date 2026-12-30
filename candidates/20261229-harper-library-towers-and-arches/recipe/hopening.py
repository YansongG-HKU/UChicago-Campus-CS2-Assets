"""Trim just the area concealed in solid masonry on the rear stairs and porch."""
from hwall import *
from surface import topology
from precision import overlap,orient
def clipped(i,w,limits,wall,axis):
    # The original pairs are individual rectangular charts with one affine map per pair.
    v=w.tri[[i,i+1]];q=w.q[[i,i+1]]
    assert np.all(normal(v)[:,1]>.999999) and np.ptp(v[:,:,1])<.00002
    points=v[:,:,[0,2]]
    u=points.reshape(-1,2)
    z=np.column_stack([u,np.ones(len(u))])
    uv=np.linalg.lstsq(z,q.reshape(-1,2),rcond=None)[0]
    assert abs(z@uv-q.reshape(-1,2)).max()<.000001
    x,y=u.min(0);X,Y=u.max(0)
    footprint=sh.box(x,y,X,Y)
    cut=sh.union_all([sh.box(*r)for r in limits])
    kept=footprint-cut
    assert kept.is_valid and 0<kept.area<footprint.area
    parts=sh.get_parts(sh.constrained_delaunay_triangles(kept))
    t=np.array([sh.get_coordinates(g)[:3]for g in parts])
    assert abs(sh.area(sh.polygons(t)).sum()-kept.area)<1.e-9
    v0=np.insert(t,1,float(v[:,:,1].mean()),axis=2)
    mirror=normal(v0)[:,1]<0
    v0[mirror]=v0[mirror,::-1]
    uv2=v0[:,:,[0,2]]@uv[:2]+uv[2]
    assert (normal(v0)[:,1]>.9999).all()
    for f in ('f2','f4'):assert abs(orient(uv2.astype(f).astype('f8'))).min()>2e-9
    # Confirm the clipped region is internal to the original solid. Count samples
    # in each direction independently, including the thinner horizontal collar.
    region=(footprint&cut).buffer(-.00025)
    pieces=sh.get_parts(sh.constrained_delaunay_triangles(region))
    inside=np.array([sh.get_coordinates(g)[:3]for g in pieces])
    Pts=(Wgrid(23)@inside).reshape(-1,2);pos=np.insert(Pts,1,v[:,:,1].mean(),axis=1)
    planes=[];inside0=np.zeros(len(pos),bool)
    for mesh in wall:
        hit=[]
        for sign in [-1.,1.]:
            d=np.broadcast_to(np.array([0.,sign,0.]),pos.shape)
            fac,dst,_=mesh.cast(pos,d)
            hit.append((fac>=0)&(dst<3.)&((mesh.n[fac]*d).sum(1)>.65))
        inside0|=hit[0]&hit[1]
    assert inside0.all(),(i,int((~inside0).sum()),pos[~inside0][:2])
    return v0,uv2,dict(area=footprint.area,removed_m2=footprint.area-kept.area,retained=kept.area,confirmed=len(pos),faces=len(t))
def openings(a,w,flag):
    front=original(a,w)
    occluded={};t=[];q=[];order=[];changed={}
    def wall(j):
        ix=a.groups[j];tri=a.tri[ix].copy();tri[flag[ix]]=tri[flag[ix],::-1]
        return soup(tri)
    for c,first,idx,band in [(-31.2,174,32863,32873),(31.2,702,54863,54873)]:
        main,col=wall(idx),wall(band)
        u,v=bounds(main.tri);b,e=bounds(col.tri)
        assert abs((u[0]+v[0])*.5-c)<.00001 and abs((b[0]+e[0])*.5-c)<.00001
        limits=[[u[0],u[2],v[0],v[2]],[b[0],b[2],e[0],e[2]]]
        for i in range(first,first+8,2):
            occluded[i]=clipped(i,w,limits,[main,col],1)
    porch=wall(65907)
    x,y=bounds(porch.tri)
    g=132560-int(front[0])
    occluded[g]=clipped(g,w,[[x[0],x[2],y[0],y[2]]],[porch],1)
    for j,ids in sorted(w.groups.items()):
        i=min(ids).item()
        assert np.array_equal(ids,np.arange(i,i+len(ids)))
        if i in occluded:
            xyz,tex,entry=occluded[i];changed[str(i)]=entry
        else:xyz,tex=w.tri[ids],w.q[ids]
        t.append(xyz);q.append(tex);order.extend([int(front[i])]*len(xyz))
    t=np.vstack(t);q=np.vstack(q)
    for f in ('f2','f4'):
        assert overlap(q.astype(f).astype('f8'))['pairs_gt_1e_minus_9']==0
    return t,q,np.array(order,int),changed
