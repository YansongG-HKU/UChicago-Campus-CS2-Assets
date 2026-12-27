"""Restore both projecting portal gables and the uncovered portions of their upper lights."""
from court_windows import *
def crown(m,high):
    p,t=m
    p=p.copy();faces=p[t]
    points=np.unique(t[abs(faces[:,:,2].max(1)-24.)<.0001])
    for i,x in [(1,36.),(0,-48.)]:
        I=points[p[points,i]*np.sign(x)>abs(x)-.01]
        assert len(I)==6
        p[I,i]=x+np.sign(x)*.35
        # Verify the middle tier contains the same actual high point.
        from scipy.spatial import cKDTree
        d=cKDTree(high.p).query(p[I])[0]
        assert sum(d<.0003)>=1,d
    return prepare(p,t)
def update(m,w,wn,wm):
    v,t,q=m;P=v[t];keep=np.ones(len(t),bool);cut=[];charts=[];reports=[]
    for axis,x,lo,hi in [(1,36.,21.4,26.6),(0,-48.,13.6,18.8)]:
        other=1-axis
        def take(f):
            a=f.mean(1)
            return ((a[:,axis]*np.sign(x)>abs(x)+.1)&(a[:,other]>lo-1)&(a[:,other]<hi+1)&
                    (a[:,2]>15.19)&(a[:,2]<17.81)&(normal(f)[:,axis]*np.sign(x)>.99))
        omit=take(P);sel=take(wn.tri)
        assert sel.sum()==2 and omit.sum()>20
        assert np.allclose(wn.tri[sel],wm.tri[sel])
        keep[omit]=False
        area=0.
        for v0,src in zip(wn.tri[sel],wn.uv[sel]):
            xy=v0[:,[other,2]];raw=shapely.Polygon(xy)
            a=raw.difference(shapely.box(lo,-1.,hi,15.6))
            area+=a.area
            inv=np.linalg.inv(np.c_[xy,np.ones(3)])
            for poly in shapely.get_parts(shapely.constrained_delaunay_triangles(a)):
                f=np.c_[shapely.get_coordinates(poly)[:3],np.ones(3)]@inv
                if normal((f@v0)[None])[0,axis]*np.sign(x)<0:f=f[::-1]
                cut.append(f@v0);charts.append(f@src)
        reports.append(dict(axis=axis,old_faces=int(omit.sum()),new_visible_m2=float(area),bay_extent=[lo,hi],return_top_m=15.6))
    charts=np.concatenate([q[keep],np.array(charts)])
    v,t=tris([P[keep],np.array(cut)])
    assert len(t)==len(charts)
    return v,t,charts,reports
def run(root,src,geo,out,project=None):
    row=j(root/'index.json')[K];stem=row['base']
    near,wn=data(root/'cache',K,stem,0);mid,wm=data(root/'cache',K,stem,1);old,w=data(root/'cache',K,stem,2)
    body=crown(mesh(src/(K+'.npz')),mid)
    v,t,q,z=crop(body,wn,w,[near,mid])
    v,t,q,changes=update((v,t,q),w,wn,wm)
    # The west end light had been pulled inward by 87 mm.
    xp=v[t].mean(1);m0=(xp[:,0]<-48.01)&(abs(xp[:,1]-30.5)<1)&(xp[:,2]>17.6)&(xp[:,2]<19.2)
    ids=np.unique(t[m0]);assert m0.sum()==2 and len(np.intersect1d(ids,t[~m0]))==0
    v[ids,0]=-48.105
    from scipy.spatial import cKDTree
    for anchor in (wn,wm):
        assert cKDTree(anchor.p).query(v[ids])[0].max()<.0003
    z.update(west_crest_light_x_m=-48.105)
    f=Mesh(v,t,q)
    from rays import points
    from trim import check_points
    P,N,mass=points(f,check_points());back=Mesh(*body)
    fi,d,_=back.closest(P,N,cutoff=2.,angle=.7)
    hidden=((fi>=0)&(d>.01)).reshape(len(t),-1)
    assert hidden.any(1).sum()==hidden.all(1).sum()==11
    pick=hidden.ravel();depths=[]
    for m in [near,mid,back]:
        ids,h,_=m.cast(P[pick]+N[pick],-N[pick])
        assert np.all(ids>=0) and np.allclose(h,.848,atol=.0002)
        depths.append([float(1.-h.max()),float(1.-h.min())])
    z.update(covered_by_west_gable_m2=float(mass[pick].sum()),west_rays=int(pick.sum()),west_inset_m=depths)
    keep=~hidden.all(1);v,t=subset(v,t,keep);q=q[keep];f=Mesh(v,t,q)
    z.update(upper_portal_adjustment=changes,new=len(t),far_near=measures(f,wn),support=support(f,Mesh(*body)),uv=measure(q))
    print(z)
    assert z['support']['no_match_m2']==z['support']['behind_by_1cm_m2']==z['far_near']['different_uv_m2']==0.
    name=stem+'_LOD2_Win.fbx'
    z['model']=rewrite(root/'staged'/K/name,root/'cache'/K/(name+'.npz'),out/'edits'/K/name,v,t,q)
    save(out/'records'/(K+'_Win.json'),z)
    def rule(raw,face,n):
        center=raw.uv.mean(1)
        if .18<n[2]<.94 and face[:,2].max()>16.:
            return (center[:,0]>.5)&(center[:,1]<.5)&(raw.n[:,2]>.2)
        if n[2]<-.999 and np.max(abs(face[:,2]))<.002:
            return (center[:,0]<.5)&(center[:,1]<.5)
    write_geo(body,geo/(K+'.npz'));z=j(src/(K+'.json'));z['gable_faces_m']=[-48.35,36.35]
    save(geo/(K+'.json'),z)
    transfer(root,K,*body,out,rule,project)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
