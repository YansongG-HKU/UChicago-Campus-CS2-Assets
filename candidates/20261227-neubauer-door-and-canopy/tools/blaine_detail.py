"""Grade, reveals and articulated frames. Input is an unmodified Blaine export."""
from blaine_plan import *
from blaine_windows import windows
from spandrel import voids,uv_arc
from support_scan import tags
from scipy.spatial import cKDTree
import sys

def floating(q):
    idx=tags(q,[.001])[0]
    keys=set(idx)-set(idx[q[:,:,2].min(1)<.001])
    return [np.where(idx==k)[0]for k in sorted(keys)]
def frame(t):
    # Restore the same rectangular annulus without the micron-width
    # triangular offcuts on the middle-tier joints. Extend both borders
    # back into their own facade, leaving the opening completely clear.
    n=normal(t)[0];h=np.cross([0.,0.,1.],n)
    T=np.stack([h,[0.,0.,1.],n])
    p=t@T.T
    q=sh.union_all(sh.polygons(p[:,:,:2]),grid_size=.00002).simplify(.00003)
    assert q.geom_type=='Polygon' and len(q.interiors)==1 and len(sh.get_coordinates(q))==10
    q=sh.orient_polygons(q)
    d=p[:,:,2].mean();e=[polygon(q,d)]
    for r in [q.exterior,*q.interiors]:
        a=np.array(r.coords)[:-1]
        s=np.c_[a,np.full(len(a),d)]
        # Shallow splay under the inner lip embeds the return into the
        # jamb without co-planar faces on the opening edge.
        b=s-[0.,0.,.056]
        if r!=q.exterior:b[:,:2]+=.0015*np.sign(s[:,:2]-s[:,:2].mean(0))
        e.append(link(b,s))
    return np.concatenate(e)@T
def support(q):
    # Return directly along the local normal. The octagonal window
    # mouldings have different directions even on the same tower.
    a=q.min((0,1));b=q.max((0,1))
    x,y,z=(a+b)*.5;n=np.array([0.,-1.,0.])
    if 5.45<abs(x)<9.25 and z<16.:
        X=np.sign(x)*7.35;Y=-17.725
        th=(np.floor(np.arctan2(y-Y,x-X)/(np.pi/4))+.5)*np.pi/4.
        n=np.array([np.cos(th),np.sin(th),0.])
        return n,X*n[0]+Y*n[1]+1.65*np.cos(np.pi/8.),'tower'
    if abs(x)>40.:return np.array([np.sign(x),0.,0.]),40.525,'side'
    if z<14. and abs(x)<5.:return n,18.625,'rosettes'
    if z<12. and abs(x)>29.:return n,18.625,'pipe'
    if y<-18.69:return n,18.725,'arch' if abs(x)<5 else 'end'
    if y>19.45:return -n,19.475,'end'
    if -16.68<y<-16.41:return n,16.35,'small'
    if -17.43<y<-17.:return n,17.10,'dormer'
    raise ValueError((len(q),a,b))
def brackets(t):
    n,D,key=support(t)
    v=t.reshape(-1,3)
    h=np.cross([0.,0.,1.],n)
    T=np.stack([n,h,[0.,0.,1.]])
    q=v@T.T
    a,r,z=q.min(0);b,R,Z=q.max(0)
    add=[]
    def mount(u,m,w,W,A):
        assert A>D-.003,(a,b,D,u,key)
        add.append(box(D-.004,A,u-m,u+m,w,W)@T)
    if key=='pipe':
        for H in [z+.48,Z-.48]:
            mount((r+R)*.5,.026,H,H+.088,a+.031)
            if max(abs(r),abs(R))<31.:
                f=add[-1]
                f[:,:,0]+=np.sign(r)*.336*np.clip((a-.065+f[:,:,1])/.163,0.,1.)
    elif key=='rosettes':
        for u in np.linspace(r+.25,R-.25,4):mount(u,.016,Z-.041,Z-.007,b-.013)
    elif key=='arch' and z>22.:
        for k in [r+.02,R-.02]:mount(k,.015,(z+Z)*.5-.046,(z+Z)*.5+.046,b-.024)
    else:
        gap=.12 if key=='arch' else (.152 if len(t)>90 else .079) if key=='tower' else (.138 if len(t)>74 else .071)
        m=.029 if key in ['tower','arch']else .023
        for k in [r+gap,R-gap]:
            # Stay below the spring line, behind the broad part of
            # the moulding, outside the clear glass.
            top=z+(Z-z)*(.54 if key in ['arch','end'] else .83)
            mount(k,m,z+(Z-z)*.17,top,min(b-.007,a+(.066 if key=='tower' else .065)))
    return key,np.concatenate(add)
def sills(m,t,cut):
    # The old rectangular window boxes also left 48 isolated horizontal
    # sheets in the main mesh. Tie the visible sills and heads into the
    # measured recess, stopping just underneath / above the clear light.
    units=[]
    for i,g in m.groups.items():
        if i>=len(t) or len(g)!=2:continue
        p=t[g]
        x,y,z=p.mean((0,1))
        if not (5.6<abs(x)<9.1 and -19.4<y<-16. and z<15.1 and abs(normal(p)[0,2])>.99):continue
        C=np.array([np.sign(x)*7.35,-17.725,0.])
        th=(np.floor(np.arctan2(y-C[1],x-C[0])/(np.pi/4.))+.5)*np.pi/4.
        N=np.array([np.cos(th),np.sin(th),0.])
        A=np.stack([N,np.cross([0.,0.,1.],N),[0.,0.,1.]])
        q=(p-C)@A.T
        assert abs(np.ptp(q[:,:,0])-.06)<.0001 and abs(np.ptp(q[:,:,1])-.64)<.0001
        cut[g]=True
        if abs(x)<6.1:continue
        z=round(z,2)
        low,high=(z-.023,z) if normal(p)[0,2]<0 else (z,z+.023)
        units.append(C+box(1.518,1.588,-.352,.352,low,high)@A)
    assert len(units)==36
    return np.concatenate(units)
def body(root,out,l):
    m=asset(root,l)
    w=asset(root,l,'_Win')
    B=len(m.t)-len(w.t)
    t=m.tri[:B].copy()
    # Locate every duplicate by actual triangle centroid, not by order.
    v=m.tri[B:]
    d,i=cKDTree(v.mean(1)).query(w.tri.mean(1))
    assert len(np.unique(i))==1470
    err=float(abs(v[i]-w.tri+d[:,None,None]*normal(w.tri)[:,None,:]).max())
    assert err<.00001 and np.max(np.minimum(abs(d-.018),abs(d-.005)))<.00001
    cut=np.zeros(B,bool);stats=Counter()
    # Vertex joins in the source were offset by a few micrometres.
    x=t[:,:,0];y=t[:,:,1];z=t[:,:,2]
    x[abs(abs(x)-27.2)<.00002]=np.sign(x[abs(abs(x)-27.2)<.00002])*27.2
    y[(abs(abs(x)-7.5)<.00002)&(abs(y+11.625)<.00002)]=-11.625
    for k in [[3918,8876],[1258,3242]][l]:
        g=m.group(k);s=t[g,:,0]
        assert len(g)==12 and np.ptp(s)>27.
        t[g,:,0]=np.sign(s)*np.maximum(abs(s),7.489)
    if not l:
        for k in [15276,15329]:
            g=m.group(k);q=t[g,:,1]
            q[abs(q+6.625)<.0001]-=.004
            t[g,:,1]=q
    stairs0=m.group([30831,10847][l])
    assert len(stairs0)==108 and abs(t[stairs0,:,2].max()-.84)<.0001
    cut[stairs0]=True
    bottom=np.max(abs(t[:,:,2]),1)<.0001
    assert bottom.sum()==14 and (normal(t[bottom])[:,2]<-.99999).all()
    cut[bottom]=True
    add=[stairs()];backs=[skin(),foundation()]
    for g in floating(t):
        p=t[g];n=normal(p)
        if not l and int(g.min()) in [30897,30903]:
            # Two 110 mm pipes lie entirely inside the octagonal shaft.
            C=[np.sign(p[:,:,0].mean())*7.35,-17.725]
            assert np.linalg.norm(p[:,:,:2]-C,axis=2).max()<1.65*np.cos(np.pi/8) and p[:,:,2].max()<17.8
            cut[g]=True;stats['buried_in_shaft']+=1
        elif l and len(g) in [16,18,20,24] and np.max(abs(n-n[0]))<.0001:
            assert np.ptp(p@n[0])<.00005
            add.append(frame(p));cut[g]=True;stats['frames']+=1
        else:
            k,b=brackets(p);add.append(b);stats[k]+=1
    for i,g in m.groups.items():
        if i>=B or cut[g].any() or not unsafe(m.q[g]).any():continue
        assert l and len(g)==20 and abs(abs(t[g,0,0].mean())-29.945)<.001
        add.append(frame(t[g]));cut[g]=True;stats['returns']+=1
    assert not unsafe(m.q[:B][~cut]).any()
    add.append(sills(m,t,cut))
    holes=voids(t)
    assert len(holes)==56
    h=np.stack([r[0] for r in holes])
    assert (np.max(h[:,:,2],axis=1)>4.69).sum()==3
    R=np.concatenate(add)
    V=np.concatenate(backs)
    idx=np.where((abs(t-m.tri[:B]).max((1,2))>.0000001)&~cut)[0]
    p=np.concatenate([t[idx],R,V,h])
    u=np.concatenate([m.q[idx],uv(R),uv(V,False),uv_arc(h)])
    assert not unsafe(u).any()
    rec=m.write(out/'edits',np.r_[idx,np.flatnonzero(cut),B:len(m.t)],p,u,flat(p),eps=.0000001)
    return dict(body=rec,added_spandrels=len(holes),patch_area_m2=float(sh.area(sh.polygons(h[:,:,[0,2]])).sum()+sh.area(sh.polygons(h[:,:,[1,2]])).sum()),seating=dict(stats),replaced_individual_supports=len(v),residual_m=err)
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    w=windows(root,out)
    records=[body(root,out,l) for l in range(2)]
    save(out/'blaine.json',dict(data=records,windows=w))
