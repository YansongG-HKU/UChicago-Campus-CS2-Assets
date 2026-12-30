"""Bartlett Hall, after Blender reimport. Section and cutout tests only."""
from section_targets import *
from alpha_sections import low,windows,group,visible
from glass_metrics import measure
from guard8 import unsafe
K='Chicago/BartlettHall'
def sections(m,g,w,l,root):
    # Check each landing and each of the four nosings on both sides.
    A=[]
    for a,b,h in [(13.93,15.12,.60),(15.13,15.4,.48),(15.41,15.68,.36),(15.69,15.96,.24)]:
        v=np.linspace(a+.002,b-.002,35)
        A.append(exact(m,grid(np.r_[-v,v],np.linspace(-.45,3.29,111),[.85]),h))
    J=[]
    for a,b,c,d,y in [(-3.59,3.59,.091,3.40,-38.9708),(-5.78,-4.84,.068,2.23,-39.168)]:
        J.append(exact(m,grid(np.linspace(a,b,83),[y-.006],np.linspace(c,d,46)),y,1,1))
    # Interior side of the north crown and the corresponding window.
    arch=grid(np.linspace(-.32,.32,65),[31.945],np.linspace(16.82,17.01,31))
    west=exact(m,arch,31.90,1,-1)
    face=exact(w,arch+[0.,.02,0.],31.955,1,-1)
    # 20 exact buttress footprints retained up to the exposed plinth.
    centres=[-27.68,-22.23,-16.73,-11.23,-5.73,8.57,14.07,19.57,25.07,30.52]
    v=np.linspace(12.488,12.788,24)
    feet=exact(m,grid(np.r_[-v,v],np.add.outer(centres,np.linspace(-.306,.306,26)).ravel(),[-1.]),0.,2,1)
    towers=exact(m,grid([-13.8,13.8],[-3.08,5.92],[26.]),22.2)
    # Paired closed roof panes. 18 mm is measured along the normal.
    v=np.linspace(.052,1.485,41)
    light=grid(np.r_[-v,v],np.linspace(-28.613,31.456,379),[25.])
    H=22.206-.008-abs(light[:,0])*5.2/12.325
    upper=exact(g,light,H)
    lower=exact(g,light-[0.,0.,4.1],H-.018*np.hypot(1.,5.2/12.325),2,1)
    # Ensure the alpha clipped crossbars do not block the clear bays.
    body,base=group(root,K,l);count=[96,48,48][l]
    bars=[]
    for offset in [0.,.5]:
        y=-28.7+(np.arange(int(not offset),count)+offset)*60.25/count
        x=np.r_[np.linspace(-1.35,-.19,18),np.linspace(.19,1.35,18)]
        P=grid(x,y,[24.])
        z=24.-visible(body,P,[0.,0.,-1.],base)
        glass=22.206-.008-abs(P[:,0])*5.2/12.325
        clear=z<glass-.001
        assert (clear if offset else ~clear).all(),(l,offset,len(z),clear.sum(),np.percentile(z-glass,[0,1,50,99,100]))
        bars.append(dict(positions=len(y),samples=len(z),min_max_delta_m=np.percentile(z-glass,[0,100]).round(5).tolist()))
    return dict(steps=A,portal=J,backing=west,arch=face,buttress_footings=feet,parapets=towers,top=upper,soffit=lower,roof_bars=bars)
def study(old,root):
    levels=[]
    _,master=fbx(root,K,0,'_Win');_,glass=fbx(root,K,0,'_Gls')
    for l in range(3):
        m,row=audit(old,root,K,l)
        _,w=fbx(root,K,l,'_Win');_,g=fbx(root,K,l,'_Gls')
        assert len(w.t)==559 and len(g.t)==24
        assert np.array_equal(w.uv,master.uv)and np.array_equal(g.uv,glass.uv)
        assert np.max(abs(w.tri-master.tri))<.00003 and np.max(abs(g.tri-glass.tri))<.00003
        if l==2:assert len(m.t)<=500
        assert abs(m.p[:,2].max()-23.20)<.0002
        d=row['after']
        assert not d['disconnected_groups_above_grade'] and not d['exposed_plate_centers']
        assert not any(d['topology'][k]for k in ['wrong_pair','repeated_triangles','collapsed_edges'])
        for k in ['missed_back','below_1mm','deep_20cm']:assert not d['fine_window'][k]
        row['glass_topology']=topology(g.p,g.t,.00001)
        assert not any(row['glass_topology'].values())
        row['layers']={}
        for code,M in [('_Win',w),('_Gls',g),('',m)]:
            f,B=fbx(old,K,l,code)
            item=dict(old_triangles=len(B.t),old_half_risk=int(unsafe(B.uv).sum()),triangles=len(M.t),half_risk=int(unsafe(M.uv).sum()))
            assert not item['half_risk']
            if code or l==2:
                for name,prec in [('native','f4'),('half','f2')]:
                    u=measure(M.uv.astype(prec).astype('f8'))
                    assert not any(u[k]for k in ['small','zero','intersections'])
                    item[name]=u
            row['layers'][code or 'body']=item
        row['survey']=sections(m,g,w,l,root)
        levels.append(row)
        print(l,len(m.t),d['fine_window']['backing_distance_m_p0_p50_p100'],flush=True)
    return dict(levels=levels,low_before=low(old,K),low_after=low(root,K),
        previous_visibility=windows(old,K,720),visible_windows=windows(root,K,720,(1,2,4)))
if __name__=='__main__':save(Path(sys.argv[3]),study(Path(sys.argv[1]),Path(sys.argv[2])))
