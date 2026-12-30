"""Neubauer • local sections and projected visibility on Blender reimports."""
from section_targets import *
from alpha_sections import low,windows,group,visible
from glass_metrics import measure
from guard8 import unsafe
from spandrel import voids
from masked_delta import assess
K='Chicago/NeubauerCollegium'
def sections(m,w,l,root):
    A=[];door=[];posts=[]
    M,img=group(root,K,l)
    for y in [-8.355,5.645]:
        for x,X,h in [(-9.85,-9.53,.21),(-9.53,-9.21,.315),(-9.21,-8.475,.42)]:
            p=grid(np.linspace(x+.004,X-.004,87),y+np.linspace(-1.06,1.06,77),[.555])
            A.append(exact(m,p,h))
        # Threshold, leaf and crown from the street. Test the footprint
        # separately. Projecting trim is expected in front of the doors.
        for a,b in [(.63,2.7),(3.61,4.41),(4.96,5.14)]:
            p=grid([-8.689],y+np.linspace(-.925,.925,81),np.linspace(a,b,43))
            x=visible(M,p,np.array([1.,0.,0.]),img)+p[:,0]
            assert np.isfinite(x).all() and max(x)<(-8.0698 if b==4.41 else -8.238),(l,y,x.max())
            door.append(dict(samples=len(p),min_max_m=np.round([min(x),max(x)],5).tolist()))
        for s in [-1.,1.]:
            for x,h in [(-9.74,.21),(-8.78,.42)]:
                z=.65+(x+9.80)*.45/1.1
                p=grid([x-.081],[y+1.30*s],np.linspace(h+.005,z-.047,28))
                i,r=cast(m,p,0,1)
                assert (i>=0).all() and max(abs(x-r))<.029
                posts.append(dict(samples=len(r),min_max_m=np.round([min(r),max(r)],5).tolist()))
    pads=[(-8.496,7.496,8.149,15.641),(-8.496,7.496,-18.351,-10.859),
          (-6.496,5.496,-10.851,8.141),(5.504,8.496,-6.051,.941)]
    pads.extend([(-9.846,-6.501,y-1.317,y+1.317)for y in [-8.355,5.645]])
    floor=[exact(m,grid(np.linspace(a,b,113),np.linspace(c,d,71),[-.095]),0.,2,1)for a,b,c,d in pads]
    assert abs(m.p[:,2].min())<.0001
    canopy=[]
    for x in [-4.35,-.05]:
        p=grid(x+np.linspace(-.057,.057,17),[18.52],np.linspace(.006,3.39,139))
        canopy.append(exact(m,p,18.355,1,-1))
    p=grid(np.linspace(-4.412,.014,89),np.linspace(15.84,18.117,81),[2.92])
    canopy.append(exact(m,p,3.42,2,1))
    tip=[]
    for x,y,h in [(-5.4,11.895,17.06),(-5.4,-14.605,18.36),(-3.4,2.445,18.86),(-.5,-5.,16.06),(7.,-2.,14.66)]:
        p=grid(x+np.linspace(-.078,.078,13),y+np.linspace(-.078,.078,13),[20.])
        # All five ridges have a 45-degree upper profile.
        axis=0 if h in (16.06,14.66) else 1
        tip.append(exact(m,p,h-abs(p[:,axis]-[x,y][axis])))
    return dict(treads=A,underside=floor,ridges=tip,west=door,handrail_posts=posts,north=canopy)
def repair(old,m,l):
    if l==2:return {}
    gaps=voids(old.tri);after=voids(m.tri)
    assert len(gaps)==2 and not after
    # Verify the centroid inside each triangular patch now lies at
    # the original wall. Start inside the applied trim.
    samples=0;err=[]
    for t,ax,s,_ in gaps:
        b=np.array([[.34,.33,.33],[.2,.2,.6],[.2,.6,.2],[.6,.2,.2]])
        p=b@t
        i,q=cast(m,p+s*.00025*np.eye(3)[ax],ax,-s)
        assert (i>=0).all()and np.min(m.n[i,ax]*s)>.999
        err.extend(abs(q-p[:,ax]).tolist());samples+=len(p)
    assert max(err)<.00005
    return dict(identified=len(gaps),remaining=len(after),patch_probes=samples,max_error_m=round(max(err),7))
def study(old,root):
    levels=[]
    _,master=fbx(root,K,0,'_Win')
    for l in range(3):
        m,row=audit(old,root,K,l)
        _,w=fbx(root,K,l,'_Win')
        assert len(w.t)==188
        assert np.array_equal(w.uv,master.uv)
        assert np.max(abs(w.tri-master.tri))<.00003
        if l==2:assert len(m.t)<=500
        assert abs(m.p[:,2].max()-18.86)<.0002
        d=row['after']
        assert not d['disconnected_groups_above_grade'] and not d['exposed_plate_centers']
        assert not any(d['topology'][k]for k in ['wrong_pair','repeated_triangles','collapsed_edges'])
        for k in ['missed_back','below_1mm','deep_20cm']:assert not d['fine_window'][k]
        row['spandrel']=repair(fbx(old,K,l)[1],m,l)
        row['layers']={}
        for code,M in [('_Win',w),('',m)]:
            f,B=fbx(old,K,l,code)
            item=dict(old_triangles=len(B.t),old_half_risk=int(unsafe(B.uv).sum()),triangles=len(M.t),half_risk=int(unsafe(M.uv).sum()))
            assert not item['half_risk']
            if code or l==2:
                for name,prec in [('native','f4'),('half','f2')]:
                    u=measure(M.uv.astype(prec).astype('f8'))
                    assert not any(u[k]for k in ['small','zero','intersections'])
                    item[name]=u
            row['layers'][code or 'body']=item
        row['survey']=sections(m,w,l,root)
        levels.append(row)
        print(l,len(m.t),d['fine_window']['backing_distance_m_p0_p50_p100'],flush=True)
    return dict(levels=levels,masked_sides=assess(root,K),low_before=low(old,K),low_after=low(root,K),
        previous_visibility=windows(old,K,720),visible_windows=windows(root,K,720,(1,2,4)))
if __name__=='__main__':save(Path(sys.argv[3]),study(Path(sys.argv[1]),Path(sys.argv[2])))
