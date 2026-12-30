"""Cobb Lecture Hall • local sections and projected visibility on Blender reimports."""
from section_targets import *
from alpha_sections import low,windows,group,visible
from glass_metrics import measure
from guard8 import unsafe
from room_clearance import slab
from masked_delta import assess
K='Chicago/CobbLectureHall'
def sections(m,w,l,root):
    # True heights on the four east runs, including the new return to
    # the door. Keep the old overlaps out of the walking surface.
    treads=[]
    for x,X,height in [(15.25,16.8,.60),(16.8,17.12,.48),(17.12,17.44,.36),(17.44,17.76,.24)]:
        p=grid(np.linspace(x+.008,X-.008,109),np.linspace(-2.965,2.965,101),[.631])
        treads.append(exact(m,p,height))
    ground=[]
    for a,b,c,d in [(-14.97,14.97,-29.97,-11.06),(-14.97,14.97,11.06,29.97),(-10.98,10.98,-10.99,10.99),
        (-14.97,14.97,-4.96,4.96),(15.001,17.74,-3.13,3.13)]:
        ground.append(exact(m,grid(np.linspace(a,b,127),np.linspace(c,d,101),[-.15]),0.,2,1))
    assert abs(m.p[:,2].min())<.0001
    tip=[]
    for x,y,h in [(s*14.65,v,29.4)for s in [1.,-1.]for v in [-28.6,-12.4,12.4,28.6]]+[(15.,-5.,27.),(15.,5.,27.),
       (13.4,0.,31.75),(-15.05,0.,31.75)]+[(x,y,30.65)for x in [-15.05,15.05]for y in [-20.5,20.5]]+[(x,y,26.95)for x in [-11.08,11.08]for y in [-8.1,8.1]]+[(0.,y,30.25)for y in [-30.08,30.08]]+[(-4.,a,31.27 if l==0 else 31.17)for a in [-21.,3.,21.]]:
        v=m.p[np.linalg.norm(m.p[:,:2]-[x,y],axis=1)<(.31 if h<31.14 or h>31.40 else 1.49)]
        H=v[:,2].max()
        assert abs(H-h)<.0002,(l,x,y,H,h)
        tip.append(dict(x=x,y=y,z=round(float(H),5)))
    M,img=group(root,K,l)
    # Moving toward the door from the fourth tread, rays should hit
    # the wood, never the original band or an open gap.
    door=[]
    for a,b in [(.8,1.08),(1.12,1.28),(1.32,3.54)]:
        p=grid([16.275],np.linspace(-1.3,1.3,97),np.linspace(a,b,39))
        x=p[:,0]-visible(M,p,np.array([-1.,0.,0.]),img)
        assert np.isfinite(x).all()and min(x)>14.986
        if l<2:assert max(x)<15.152 and min(x)>15.147,(min(x),max(x))
        door.append(dict(samples=len(p),min_max_m=np.round([min(x),max(x)],6).tolist()))
    return dict(treads=treads,underside=ground,peaks=tip,entry=door)
def layers(old,m,w,l):
    f=slab(m,w)
    assert not f,(l,f[:2])
    r=pane_check(m,w,37)
    for k in ['missed_back','below_1mm','deep_20cm']:assert not r[k],(l,r)
    note=dict(near_slab_pairs=len(f),test_m=.001,edge_omitted_m=.001,dense=r)
    if l<2:
        _,W=fbx(old,K,l,'_Win');_,M=fbx(old,K,l)
        c=slab(M,W)
        note.update(old_pairs=len(c),old_room_groups=len(set(row[0]for row in c)))
        # Rectangle union in the four small gables. Cardinal pane normals
        # allow us to compare the covered region after the four notches.
        import shapely as sh
        def patches(x,y,g):
            v=g.tri;u=v.mean(1)
            select=(abs(u[:,0]-x)<.001)&(abs(u[:,1]-y)<1.81)&(u[:,2]>18.)
            return sh.polygons(v[select][:,:,[1,2]])
        pieces=[]
        for x in [-11.575,11.575]:
            for y in [-8.1,8.1]:
                p=patches(x,y,W);q=patches(x,y,w)
                a,b=sh.union_all(p),sh.union_all(q)
                diff=a.symmetric_difference(b).area
                over=sh.area(q).sum()-b.area
                assert diff<.00015 and over<.000025,(diff,over)
                pieces.append(dict(x=x,y=y,original_overlap_m2=round(float(sh.area(p).sum()-a.area),7),
                    new_overlap_m2=round(float(over),7),outline_delta_m2=round(float(diff),7)))
        note['gable']=pieces
    return note
def study(old,root):
    levels=[]
    _,master=fbx(root,K,0,'_Win')
    for l in range(3):
        m,row=audit(old,root,K,l)
        _,w=fbx(root,K,l,'_Win')
        assert len(w.t)==535
        assert np.array_equal(w.uv,master.uv)
        assert np.max(abs(w.tri-master.tri))<.00003
        if l==2:assert len(m.t)<=500
        assert abs(m.p[:,2].max()-31.75)<.0002
        d=row['after']
        assert not d['disconnected_groups_above_grade'] and not d['exposed_plate_centers']
        assert not any(d['topology'][k]for k in ['wrong_pair','repeated_triangles','collapsed_edges'])
        for k in ['missed_back','below_1mm','deep_20cm']:assert not d['fine_window'][k]
        row['clearance']=layers(old,m,w,l)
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
