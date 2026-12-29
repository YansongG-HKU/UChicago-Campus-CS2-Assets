from geo import *
from building_parts import soup
from surface import Asset
from edge_class import classify
from panel_see import rays
from visibility_street import exposure
from scipy.spatial import cKDTree
from support_scan import clusters
K=key('JonesLaboratory')
R=np.array([[1.,1.,0],[1.,-1.,0],[0.,0.,2**.5]])/2**.5
M=np.sqrt(.5)
def win(d,l):return Asset(d/'staged',d/'cache',K,'JonesLaboratory',l,'_Win')
def grouping(a,ids,w):
    ports=sorted(w.groups)
    cs=[];ns=[];dims=[]
    for i in ports:
        q=w.tri[w.groups[i]]
        lo,hi=bounds(q)
        cs.append((lo+hi)*.5)
        ns.append(normal(q)[0]);dims.append(hi-lo)
    cs=np.array(cs);ns=np.array(ns);dims=np.array(dims)
    for i in np.unique(ids):
        f=np.flatnonzero(ids==i);lo,hi=bounds(a.tri[f]);c=(lo+hi)*.5
        if lo[2]<.015:continue
        dist=np.linalg.norm(c-cs,axis=1)
        index=dist.argmin();t=a.tri[f]
        n=ns[index];G=ports[index];wc=cs[index];q=t@n-wc@n
        yield i,f,c,dist[index],G,n,np.array([q.min(),q.max()]),wc
import shapely as sh
from building_parts import solid,planar,box
from music_hall import triang
from planeaudit import test
from types import SimpleNamespace
def steps(a,far=False):
    # Recover the original tread envelope in the coordinate frame of the oblique landing.
    b=a.tri@R
    groups=[]
    for gid,s in a.groups.items():
        if len(s)!=12:continue
        lo,hi=bounds(b[s])
        if abs(lo[2])<.00003 and .1<hi[2]<1.7 and abs(lo[1]-1.71777)<.0001 and abs(hi[1]-3.81777)<.0001:
            groups.append((int(gid),lo,hi))
    groups.sort(key=lambda r:r[1][0])
    assert len(groups)==17
    start=[x[1][0]for x in groups];end=[x[2][0]for x in groups]
    z=np.array([round(x[2][2],3)for x in groups])
    assert np.allclose(z*5,[1,2,3,4,5,6,7,8,8,8,7,6,5,4,3,2,1])
    # Hold all top positions. Adjacent bricks overlapped by 100 or 200 mm.
    y0=1.7677669529663689;y1=3.8177669529663687
    low=start[0];high=end[-1];xleft=start[7];xright=end[9]
    line=[(low,0.),(low,z[0])]
    for i in range(1,len(z)):
        if z[i]==z[i-1]:continue
        x=start[i]if z[i]>z[i-1]else end[i-1]
        line.extend([(x,z[i-1]),(x,z[i])])
    line.extend([(high,z[-1]),(high,0.)])
    if far:line=[(low,0.),(low,.2),(xleft,1.6),(xright,1.6),(high,.2),(high,0.)]
    # The two axis swaps cancel. Leave a short overlap through the threshold above z=0.
    t=solid(line,y0-.005,y1)[:,:,[0,2,1]]@R
    nr=normal(t)
    assert np.isclose(t[:,:,2].max(),1.6)
    # The underside is trimmed to the real footprint of the L-shaped main volumes.
    ground=sh.union_all([sh.box(-18.5,-16,-2.5,16),sh.box(-2.5,2,18.5,16),sh.Polygon([(-2.5,2),(-2.5,-5),(4.5,2)])])
    footprint=sh.Polygon((np.array([(low,y0-.005),(high,y0-.005),(high,y1),(low,y1)])@R[:2,:2]))
    remainder=sh.difference(footprint,ground)
    bottom=planar(triang(remainder),0,2,-1)
    assert abs(sh.area(sh.union_all(sh.polygons(bottom[:,:,:2])))-remainder.area)<.000001
    t=np.r_[t[nr[:,2]>-.9999],bottom]
    return t,a.group(*[x[0]for x in groups]),dict(min=float(low),max=float(high),width=float(y1-y0+.005),bottom_m2=remainder.area,profile=line,triangles=len(t))
def coord(p,lo,hi,l1,h1):
    # Keep a 190 mm trim strip at either end, including the sill and vertical returns.
    px=np.clip((p-lo-.19)/(hi-lo-.38),0.,1.)
    return p+(l1-lo)*(1-px)+(h1-hi)*px
def corners(t,i):
    if i in [20,22,24,26]:
        t[...,1]=coord(t[...,1],-7.175,-4.825,-7.175,-5.175)
    if i in [136,138,140]:
        t[...,0]=coord(t[...,0],4.25,7.15,4.675,7.15)
def corner_parts(t,ids):
    for g in np.unique(ids):
        if g==0:continue
        ix=np.flatnonzero(ids==g)
        lo,hi=bounds(t[ix])
        if lo[0]>-2.46 and hi[0]<-2.16 and lo[1]>-7.36 and hi[1]<-4.63 and lo[2]>1.8:
            v=t[ix].copy();corners(v,20);t[ix]=v
        if lo[0]>4.06 and hi[0]<7.34 and lo[1]>1.66 and hi[1]<1.96 and lo[2]>1.8:
            v=t[ix].copy();corners(v,136);t[ix]=v
def wall_depth(n,c):
    if n[0]<-.99:return 19.8 if c[0]<-19 else 18.5
    if n[0]>.99:return 18.5 if c[0]>0 else -2.5
    if n[1]<-.99:return (16.555 if c[1]<-16.4 else 16.) if c[1]<0 else -2.
    if n[1]>.99:return 16.
    return 2.5*M
def invisible(f):
    lo,hi=bounds(f)
    return lo[0]>.99 and hi[0]<3.61 and lo[1]>1.66 and hi[1]<1.96 and hi[2]<13.4
def is_hidden(wi):
    return [int(i)for i,s in wi.groups.items()if invisible(wi.tri[s])]
def panel_vertices(wi,far=False):
    inactive=is_hidden(wi);assert inactive==[130,132,134,275],inactive
    select=wi.group(*inactive)
    faces=wi.tri.copy()
    for i,s in wi.groups.items():
        p=faces[s];corners(p,i)
        if far:
            n=normal(p)[0];lo,hi=bounds(p);c=(lo+hi)*.5
            off=wall_depth(n,c)+.018
            if i==208:off+=.055
            p+=(off-p@n)[...,None]*n
        faces[s]=p
    return faces,select
def publish_win(d,wi,out,l,faces,removed):
    src=win(d,l)
    keep=np.setdiff1d(np.arange(len(faces)),removed)
    t=faces[keep];n=wi.n[keep]
    assert np.min((normal(t)*normal(wi.tri[keep])).sum(1))>.9999
    return src.write(out/'edits',np.arange(len(src.t)),t,wi.q[keep],n,eps=1e-9)
def perimeter(t):
    _,ip,iv=np.unique(np.round(t.reshape(-1,3),5),axis=0,return_index=True,return_inverse=True)
    ind=iv.reshape(-1,3);e=np.stack([ind,np.roll(ind,-1,axis=1)],axis=2).reshape(-1,2)
    _,idx,num=np.unique(np.sort(e,1),axis=0,return_counts=True,return_inverse=True)
    return t.reshape(-1,3)[ip[e[num[idx]==1]]]
def reveal(edges,n,start,end,s=-1):
    # Front side faces towards the reveal air. Arched and flat edges use the same winding.
    t=edges.copy()
    u=t+(start-t@n)[...,None]*n
    v=t+(end-t@n)[...,None]*n
    faces=np.stack([v[:,0],v[:,1],u[:,1],u[:,0]],axis=1)
    tris=faces[:,[[0,1,2],[2,3,0]]].reshape(-1,3,3)
    # On a CCW front contour d x n faces outward. A reveal is the inside face.
    return tris if s>0 else tris[:,::-1]
def clean(a,t,dead,out,extra):
    shift=np.flatnonzero((t!=a.tri).any((1,2)))
    remove=np.union1d(shift,dead).astype(int);mod=np.setdiff1d(shift,dead)
    stack=np.vstack([t[mod],*extra])
    nr=flat(stack);cos=(normal(a.tri[mod])*normal(t[mod])).sum(1)
    assert np.min(cos)>.42, (np.min(cos),mod[np.argmin(cos)])
    ix=np.flatnonzero(cos>.999999999);nr[ix]=a.n[mod[ix]]
    # Reuse exactly the existing pale stone region for the new returns.
    stone=np.array([[[.246,.504],[.004,.746],[.004,.504]],[[.246,.504],[.246,.746],[.004,.746]]])
    dep=len(stack)-len(mod);uv=np.vstack([a.q[mod],stone[np.arange(dep)%2]])
    return a.write(out/'edits',remove,stack,uv,nr,eps=1e-9)
def jambs(a,t,w,faces,ids,l,extra,rec):
    tab={};left=[]
    for i,f,c,s,k,n,r,wc in grouping(a,ids,w):
        if len(f)not in [2,21]or s>.02 or invisible(a.tri[f]):continue
        ref=faces[w.groups[k]]
        assert np.max(abs((ref-ref[0,0,:])@n))<.00002
        base=wall_depth(n,wc)
        depth=float(ref[0,0]@n);gap=depth-base
        rear=depth-min(.018,gap*.64)
        assert gap>.022 and gap<.064,(i,k,gap)
        t[f]+=(rear-t[f]@n)[...,None]*n
        # The backing is dark. Seat each edge into the wall with a reveal which runs
        # out to the underside of the retained ring. Arches project less than a box frame.
        edge=perimeter(t[f])
        assert len(edge)==len(f)+2,(i,k,len(edge))
        if np.allclose(n,R[:,1],atol=.0001):
            extent=rear
        elif len(f)==21:extent=rear
        else:extent=depth+(.03 if l==0 else .115)
        extra.append(reveal(edge,n,extent,base-.0004,1 if extent==rear else -1))
        tab[int(i)]=[int(k),base,rear,depth,extent,len(edge)]
    rec['backings']=tab
def detail(a,t,ids,l,extra,rec):
    # Ground-level beads at the diagonal entrance. The lower bearing terminates just
    # inside the existing platform, leaving the rest of the shaft and portal unchanged.
    ledger={}
    for gid in np.unique(ids):
        if gid==0:continue
        s=np.flatnonzero(ids==gid);p=t[s];lo,hi=bounds(p);n=len(p)
        r=p@R
        if lo[2]<.015:continue
        def grip(z,sign,delta,axis=2):
            mask=abs(p[:,:,axis]-z)<.00004
            assert mask.any(),(gid,delta)
            p[mask,axis]+=sign*delta
        name=None
        if lo[2]>1.649 and lo[2]<1.651 and n in (25,120,264):
            grip(1.65,-1,.0503)
            name='arch base'
        if n==12 and abs(lo[2]-5.01)<.0001:
            grip(5.19,1,.0105)
            name='west bay lintel'
        if n in (144,48)and hi[1]<1.7 and lo[1]>1.60:
            assert abs(hi[1]-1.69)<.0001
            p[:,:,1]+=.3105;name='medallion'
        if n==48 and hi[1]<-16.18 and abs(lo[0]+10.89)<.01:
            p[:,:,1]+=.2005;name='gable panel'
        if n in (276,88) and abs(lo[2]-14.17)<.05:
            grip(-16.005,1,.0054,1);name='oriel'
        if n==24 and abs(lo[2]-14.88904)<.001:
            # Preserve the stone pediment's outer tips and connect its rear edge.
            m=(r[:,:,1]<1.95);r[m,1]=2.5*M-.0004;p=r@R
            name='pediment'
        if n in [348,3252]:
            # The trunk is cut stone around the double-height glazing. Bring only the
            # rear edge of the side pilasters to the wall, outside the pane projection.
            mask=np.zeros(len(p),bool)
            for i in np.unique(group(a)[s]):
                groupids=np.nonzero(group(a)[s]==i)[0]
                lo1,hi1=bounds(r[groupids])
                if (hi1[0]<-3.004 or lo1[0]>2.297) and hi1[2]-lo1[2]>1:
                    mask[groupids]=True
            m=mask[:,None]&(r[:,:,1]<1.91)
            if m.any():
                assert np.ptp(r[m,1])<.002
                r[m,1]=2.5*M-.0004;p=r@R
                name='arched surround'
        if name:
            t[s]=p;ledger[int(gid)]=name
    rec['seats']=ledger
def base(d,out,l,check=True):
    a=asset(d,K,l);w=win(d,l);rec={}
    t=a.tri.copy();ids=tags(t,(.001,))[0]
    w1,drop=panel_vertices(w)
    stair,s,sec=steps(a)
    rec['steps']=sec
    rec['steps']['replaced']=list(map(int,s))
    buried=[int(i)for i in np.unique(ids)if invisible(a.tri[ids==i])]
    dead=np.flatnonzero(np.isin(ids,buried))
    print(l,'buried',buried,len(dead),flush=True)
    rec['behind_entry']=dead.tolist();extra=[stair]
    corner_parts(t,ids)
    jambs(a,t,w,w1,ids,l,extra,rec)
    detail(a,t,ids,l,extra,rec)
    from jones_bearings import seam
    seam(t,ids,l,R,extra,rec,reveal,perimeter)
    retired=np.r_[dead,s];m1=np.vstack([np.delete(t,retired,axis=0),*extra])
    b=soup(m1)
    ww=soup(np.delete(w1,drop,axis=0))
    info=classify(b,ww)
    print(l,info,len(extra),len(m1),flush=True)
    rec['frame_test']=info
    support=clusters(m1)
    print('undocked',support[0]['above'],support[1]['above'],flush=True)
    rec['support']=support
    if check:
        rare=np.vstack([t[dead],w1[drop]])
        ix=np.arange(len(m1),len(m1)+len(rare))
        front,back=exposure(soup(np.vstack([m1,rare])),ix,n=12,num=42,drop=set(ix))
        print('concealed',front.sum(),back.sum(),flush=True)
        rec['probes']=dict(grid=12,az=42,front=int(front.sum()),back=int(back.sum()),removed_windows=drop.tolist())
        assert not (front+back).any(),np.where(front+back)[0][:15]
    rec['export_body']=clean(a,t,retired,out,extra)
    rec['export_layer']=publish_win(d,w,out,l,w1,drop)
    savej(out/'records'/(K+f'-{l}.json'),rec)
if __name__=='__main__':
    for l in [1,0]:base(P(sys.argv[1]),P(sys.argv[2]),l,len(sys.argv)==3)
