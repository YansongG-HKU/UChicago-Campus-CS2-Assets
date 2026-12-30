"""Restore the original bearing of three north windows hidden in part by the projecting bay."""
from court_roof import *
from native_palette import transfer,mesh
from replace_mesh import rewrite
from window_match import measures,data
from glass_metrics import measure
def crop(wall,near,old,levels):
    P=near.tri.mean(1)
    take=(abs(P[:,1]-36.075)<.0002)|(abs(P[:,1]-36.07)<.0002)
    take&=(P[:,0]>20.54)&(P[:,0]<23.46)&(P[:,2]<12)&(near.n[:,1]>.999)
    assert take.sum()==21
    src=near.tri[take]
    Q=old.tri.mean(1)
    omit=(abs(Q[:,1]-36.578)<.0002)&(Q[:,0]>20.54)&(Q[:,0]<23.46)&(Q[:,2]<12)&(old.n[:,1]>.999)
    ids=np.flatnonzero(omit)
    # Match the displaced corners, not centroids shared with the overlying windows.
    match=np.array([np.min(np.max(abs(src[:,:,[0,2]]-old.tri[i][:,[0,2]]),axis=(1,2))) for i in ids])<.0001
    omit[ids[~match]]=False
    assert omit.sum()==21,omit.sum()
    # The 5.20 m bay begins at x=21.40. Its solid return is present in L0 and L1.
    back=Mesh(*wall)
    xx=np.linspace(21.401,23.45,25);zz=np.linspace(1.0,11.80,72)
    x,z=np.meshgrid(xx,zz)
    P=np.c_[x.ravel(),np.full(x.size,36.70),z.ravel()]
    def bearing(m):
        i,t,_=m.cast(P,np.broadcast_to([0.,-1.,0.],P.shape))
        return 36.70-t
    checks=[]
    for body in [*levels,back]:
        y=bearing(body)
        assert y.min()>36.5
        checks.append([float(y.min()),float(y.max())])
    surf=list(old.tri[~omit]);q=list(old.uv[~omit])
    cut=0.
    for xyz,uv in zip(src,near.uv[take]):
        xy=xyz[:,[0,2]];p=shapely.Polygon(xy)
        s=p.intersection(shapely.box(19.,.1,21.40,15.))
        cut+=p.area-s.area
        if s.area<.0000001:continue
        inv=np.linalg.inv(np.c_[xy,np.ones(3)])
        for g in shapely.get_parts(shapely.constrained_delaunay_triangles(s)):
            v=shapely.get_coordinates(g)[:3]
            w=np.c_[v,np.ones(3)]@inv
            if normal((w@xyz)[None])[0,1]<0.:w=w[::-1]
            surf.append(w@xyz);q.append(w@uv)
    v,t=tris([np.array(surf)]);q=np.array(q)
    assert len(t)==len(q)
    w=Mesh(v,t,q);far=measures(w,near)
    assert not far['no_match_m2'] and not far['different_uv_m2'],far
    return v,t,q,dict(removed=int(omit.sum()),new=len(t),bay_rays=len(P),measured_y=checks,covered_m2=cut,
             far_near=far,old_near=measures(old,near),support=support(w,back),uv=measure(q))
def run(root,geo,out):
    r=j(root/'index.json')[K];stem=r['base']
    body=mesh(geo/(K+'.npz'))
    near,wn=data(root/'cache',K,stem,0);mid,wm=data(root/'cache',K,stem,1);old,w=data(root/'cache',K,stem,2)
    assert np.allclose(wn.tri,wm.tri,atol=2.e-5) and np.allclose(wn.uv,wm.uv,atol=2.e-6)
    v,t,q,z=crop(body,wn,w,[near,mid])
    print(z,flush=True)
    name=stem+'_LOD2_Win.fbx'
    z['model']=rewrite(root/'staged'/K/name,root/'cache'/K/(name+'.npz'),out/'edits'/K/name,v,t,q)
    save(out/'records'/(K+'_Win.json'),z)
    def rule(raw,face,n):
        center=raw.uv.mean(1)
        if .18<n[2]<.94 and face[:,2].max()>16.:
            return (center[:,0]>.5)&(center[:,1]<.5)&(raw.n[:,2]>.2)
        if n[2]<-.999 and np.max(abs(face[:,2]))<.002:
            return (center[:,0]<.5)&(center[:,1]<.5)
    transfer(root,K,*body,out,rule)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
