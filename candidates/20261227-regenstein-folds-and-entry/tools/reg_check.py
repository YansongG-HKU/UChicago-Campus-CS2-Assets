"""Geometric section checks for the actual Regenstein exports.
These are not survey elevations, glass shader tests or CS2 transitions."""
from section_targets import *
from window_match import views
from glass_metrics import measure
from emission_study import evaluate
K='Chicago/RegensteinLibrary'
def section(m,g,l):
    x=np.linspace(14.85,22.34,197)
    stairs=[]
    for j in range(6):
        a=-23.5575+j*.42
        s=grid(x,np.linspace(a+.027,a+.392,26),[2.14])
        stairs.append(exact(m,s,(j+1)*.14))
    walk=exact(m,grid(x,np.linspace(-21.013,-20.659,24),[1.84]),.84)
    centres=np.array([10.846,18.256,26.239])
    centres=np.r_[9.38,12.31,16.34,20.17,24.77,27.7,centres]
    frames=exact(m,grid(np.concatenate([centres+dx for dx in [-.014,0,.014]]),[-20.56],np.linspace(.91,2.96,147)),-20.4125,1,1)
    panes=[];glass=[];vestibule=[]
    for x,X in [(9.416,12.276),(16.376,20.136),(24.809,27.669)]:
        for a,b in [(x,(x+X)*.5-.035),((x+X)*.5+.035,X)]:
            panes.append(grid(np.linspace(a+.028,b-.028,28),[-20.555],np.linspace(.932,2.923,83)))
        panes.append(grid(np.linspace(x+.028,X-.028,67),[-20.555],np.linspace(3.067,3.119,9)))
    u=np.concatenate(panes)
    glass=exact(g,u,-20.3825,1,1)
    vestibule=exact(m,u,-15.6875,1,1)
    # Probe roof decks away from raised plant and copings. The centre
    # band and western stacks have independent roof planes.
    decks=[]
    for x,X,y,Y,z in [(-50.,-33.,-50.,7.,25.73),(-30.,-12.,-47.,19.,27.93),
        (-8.,7.,-37.,-.5,30.13),(11.,45.,-17.,30.,27.93),(44.,50.,-56.,-44.,17.23)]:
        decks.append(exact(m,grid(np.linspace(x,X,87),np.linspace(y,Y,111),[38.]),z))
    plant=[]
    for x,y,X,Y,z in [(15.,35.,23.,45.,29.41),(28.5,33.,35.5,41.,29.11),(-40.25,8.9,-37.75,11.1,26.48),
        (-18.25,20.9,-15.75,23.1,28.68),(-4.25,-.1,-1.75,2.1,30.88),(19.75,46.9,22.25,49.1,28.68)]:
        plant.append(exact(m,grid(np.linspace(x+.27,X-.27,29),np.linspace(y+.27,Y-.27,33),[36.]),z))
    return dict(stairs=stairs,landing=walk,mullions=frames,glass=glass,rear_sill=vestibule,roofs=decks,mechanical=plant)

def study(prev,root):
    body=[];before=[];levels=[]
    _,base=fbx(root,K,0,'_Win')
    _,doors=fbx(root,K,0,'_Gls')
    for l in range(3):
        _,M=fbx(prev,K,l);_,W=fbx(prev,K,l,'_Win')
        i,r=[(47280,.0008),(19796,.0008),(760,.006)][l]
        v=W.tri-M.tri[i:i+len(W.t)]
        residual=float(np.max(abs(v-r*W.n[:,None,:])))
        assert residual<.000025,(l,residual)
        m,row=audit(prev,root,K,l)
        _,w=fbx(root,K,l,'_Win');_,d=fbx(root,K,l,'_Gls')
        assert np.array_equal(w.uv,base.uv) and len(w.t)==2326
        assert np.max(abs(doors.tri-d.tri))<.00001
        assert np.max(abs(doors.uv-d.uv))<.000001
        assert len(d.t)==108
        assert not inspect(w)[0]['centers_exposed']
        f=row['after']['fine_window']
        for k in ['missed_back','below_1mm','deep_20cm']:assert not f[k],f
        for k in ['disconnected_groups_above_grade','exposed_plate_centers']:assert not row['after'][k]
        for k in ['wrong_pair','repeated_triangles','collapsed_edges']:assert not row['after']['topology'][k]
        if l==2:assert len(m.t)==500
        row['eliminated_cards']=dict(number=len(v),offset_m=r,residual_m=residual)
        row['sections']=section(m,d,l)
        row['window_overlap_m2']=[inspect(a)[0]['pairwise_m2']for a in [W,w]]
        row['glass_door_shift_m']=round(float(d.p[:,1].min()-fbx(prev,K,l,'_Gls')[1].p[:,1].min()),6)
        for tag,M0 in [('window',w),('glass',d)]:
            for name,dt in [('native','f4'),('half','f2')]:
                u=measure(M0.uv.astype(dt).astype('f8'))
                assert not(u['intersections']or u['small'] or u['zero'])
                row[tag+'_'+name]=u
        for name,B in [('old',M),('new',m)]:
            z=B.uv.astype('f2').astype('f8')
            det=lambda q:np.linalg.det(q[:,1:]-q[:,:1])
            bad=int((det(z)*np.sign(det(B.uv.astype('f8')))<=1.e-10).sum())
            row[name+'_half_risk']=bad
            if name=='new':assert bad==0
        body.append((m,w));before.append((M,W));levels.append(row)
        print(l,len(m.t),len(d.t),len(w.t),f['backing_distance_m_p0_p50_p100'],flush=True)
    return dict(levels=levels,previous_visibility=views(before,768),visible_windows=views(body,768),
                emission=dict(before=evaluate(prev,K),after=evaluate(root,K)))
if __name__=='__main__':save(Path(sys.argv[3]),study(Path(sys.argv[1]),Path(sys.argv[2])))
