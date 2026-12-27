"""Blaine Hall • local sections and projected visibility on Blender reimports."""
from section_targets import *
from alpha_sections import low,windows,group,visible
from glass_metrics import measure
from guard8 import unsafe
from spandrel import voids
from masked_delta import assess
K='Chicago/BlaineHall'
def sections(m,w,l,root):
    A=[]
    for i in range(7):
        y=-22.485+.36*i;Y=y+.36 if i<6 else -18.689
        X=7.475 if i<6 else 5.58
        p=grid(np.linspace(-X,X,149),np.linspace(y+.006,Y-.006,39 if i<6 else 97),[.867])
        A.append(exact(m,p,.21+.105*i))
    # Model base, below the original wall/step line. Do not count a
    # buried internal ledge as ground. Rays enter the floor from below.
    pads=[(-39.997,-30.003,-18.622,19.372), (30.003,39.997,-18.622,19.372),
          (-29.997,29.997,-16.622,-6.628),(-7.497,7.497,-22.48,-4.63)]
    ground=[]
    for a,b,c,d in pads:
        ground.append(exact(m,grid(np.linspace(a,b,103),np.linspace(c,d,119),[-.105]),0.,2,1))
    assert abs(m.p[:,2].min())<.0001
    tip=[]
    for x,y,h in [(0.,-18.725,27.75),(-7.35,-17.725,24.55),(7.35,-17.725,24.55)]:
        v=m.p[np.linalg.norm(m.p[:,:2]-[x,y],axis=1)<.31]
        H=v[:,2].max()
        assert abs(H-h)<.0001
        tip.append(float(round(H,5)))
    # Test 12 large and 8 small upper lights against their actual end
    # walls, without relying on visibility of the trim in an alpha chart.
    faces=[]
    for s in [-1,1]:
        for x,y,z in [(13.85,-17.14,16.15),(21.25,-17.14,16.15),(28.65,-17.14,16.15),
                      (10.15,-16.39,17.45),(17.55,-16.39,17.45),(24.95,-16.39,17.45),(32.35,-16.39,17.45)]:
            p=grid(s*x+np.linspace(-.47,.47,15),[y-.1],z+np.linspace(.03,.82,16))
            faces.append(exact(w,p,y,1,1))
        for y in [-8.625,2.375,13.375]:
            p=grid([s*40.71],y+np.linspace(-1.03,1.03,25),np.linspace(16.28,17.07,17))
            faces.append(exact(w,p,s*40.565,0,-s))
    assert len(faces)==20
    # Check the front door stones in all three tiers. Test a patch
    # above every crown, including the original gaps on the right.
    M,img=group(root,K,l)
    door=[]
    for x in [-4.,0.,4.]:
        p=grid(x+np.linspace(.22,1.16,33),[-19.42],np.linspace(4.758,4.785,31))
        contact=visible(M,p,np.array([0.,1.,0.]),img)+p[:,1]
        assert np.isfinite(contact).all() and max(contact)<-18.60,(l,contact.max())
        door.append(dict(samples=len(p),min_max_m=np.round([min(contact),max(contact)],5).tolist()))
    return dict(treads=A,underside=ground,finials_m=tip,upper_lights=faces,door_heads=door)
def repair(old,m,l):
    if l==2:return {}
    gaps=voids(old.tri);after=voids(m.tri)
    assert len(gaps)==56 and not after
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
        assert len(w.t)==1269
        assert np.array_equal(w.uv,master.uv)
        assert np.max(abs(w.tri-master.tri))<.00003
        if l==2:assert len(m.t)<=500
        assert abs(m.p[:,2].max()-27.75)<.0002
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
