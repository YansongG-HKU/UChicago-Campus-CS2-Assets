"""Return the two first stones of the east wing to their surveyed model outlines without moving the rest of the window wall onto the ribs."""
from regen_set import *
from collections import OrderedDict
from building_parts import planar
from reg_plan import quad
def square(a,b,c,d):
    return np.asarray([[a,b,c],[a,c,d]])
def combine(t):
    # Drop only the two redundant collinear points in the horizontal triangulation.
    # The complete, surveyed roof edge and every original height remain.
    u=t.copy()
    for i,j,axis in [(48,50,0),(55,57,1)]:
        m=u[i].copy()
        m[1]=u[j,1-axis]
        assert np.all(abs(m[:,2]-m[0,2])<1.e-8)
        assert normal(m[None])[0,2]>.999999
        a=sh.Polygon(m[:,:2]);b=sh.union_all(sh.polygons(t[[i,j],:,:2]))
        assert (a^b).area<1.e-9
        u[i]=m
    return np.delete(u[40:90],[10,17],axis=0)
def bevel(t):
    q=t.copy();n=normal(t);out=[];area=lambda a:np.linalg.norm(np.cross(a[:,1]-a[:,0],a[:,2]-a[:,0]),axis=1).sum()/2
    rest=np.ones(len(t),bool)
    for j in [0,20,40]:
        g=np.arange(20)+j
        for sel in (n[g,0]<-.4,n[g,0]>.4,n[g,2]<-.8):
            ids=g[sel];assert len(ids)==4
            w=t[ids]
            if abs(n[ids[0],0])>.4:
                ax=2
            else:ax=0
            verts=np.unique(w.reshape(-1,3),axis=0)
            q1,q2=[u for u in (verts[verts[:,1]==y] for y in np.unique(verts[:,1]))]
            a=q1[np.argmin(q1[:,ax])];b=q1[np.argmax(q1[:,ax])]
            c=q2[np.argmax(q2[:,ax])];d=q2[np.argmin(q2[:,ax])]
            patch=square(a,b,c,d)
            if normal(patch)[0]@n[ids[0]]<0:patch=patch[:,::-1,:]
            assert np.min(normal(patch)@n[ids[0]])>.99999999 and abs(area(w)-area(patch))<1.e-8
            out.append(patch);rest[ids]=False
    return np.vstack([t[rest]]+out)
def profile(d):
    A=shape(soup(asset(d,K,1).tri))
    ans=[]
    for y in [-57.,-42.]:
        p=sh.box(41.82,y-1.5,43.2,y+1.65)&A
        v=sh.get_coordinates(p).round(4)
        v=np.unique(v[abs(v[:,0]-42.0776)<.00001],axis=0)
        assert len(v)==2
        ans.append(v.tolist())
    return np.array(ans)
def generate(d,x=42.4776):
    a=asset(d,K,2);t=a.tri.copy()
    assert len(t)==499
    protrude=profile(d)
    edge=42.0776
    delta=x-edge
    a0,a1=-58.4254,-18.7233
    old=(abs(t[:,:,0]-edge)<.000001)
    assert old.sum()>10
    t[:,:,0][old]=x
    # Keep projection on the sloping returns. Each glass bay stays completely clear of the ends.
    q=dict()
    lower=17.23;upper=27.93
    panels=[];closed=[]
    for (start,stop,level),rib,dy in zip([(a0,-43.,lower),(-43.,a1,upper)],protrude,[.38675,.3516]):
        y,Y=rib[:,1]
        c=delta*dy/.95
        p=np.array([[x,start],[x,y-c],[edge,y],[edge,Y],[x,Y+c],[x,stop]])
        v=[quad(q,r,0.,level) for q,r in zip(p[1:],p[:-1])]
        assert max(normal(np.vstack(v))[:,0])<-.30
        panels.extend(v[:-1] if start==a0 else v[1:])
        closed.append(p[-2 if start==a0 else 1][1])
        apron=p[1:-1]
        pad=planar([apron[[0,1,2]],apron[[0,2,3]]],0.,2,-1)
        q.setdefault('foot',[]).append(pad)
        q.setdefault('roof',[]).append(pad[:,::-1]+np.array([0.,0.,level]))
    # Triangulate both stepped outlines about the re-entrant corner. This
    # retains the original 17.23 m station in both covers after float import.
    def turn(x,y,Y):
        p=np.array([[x,y,0.],[x,Y,0.],[x,Y,upper],[x,-43.,upper],[x,-43.,lower],[x,y,lower]])
        f=p[np.array([[4,5,0],[4,0,1],[4,1,2],[4,2,3]])]
        assert (normal(f)[:,0]>.999999).all()
        return f
    panels.append(turn(x,*closed)[:,::-1])
    other=[turn(52.0256,a0,3.0551)]
    wall=np.vstack([t[90:92],*other,t[98:197],*panels])
    f=bevel(t[343:403])
    data=OrderedDict(foot=np.vstack([t[:40]]+q['foot']),roof=np.vstack([combine(t)]+q['roof']),
        wall=wall,rise=t[203:221],vent=t[221:281],steps=t[281:331],landing=t[331:343],frame=f,jamb=t[403:487],room=t[487:])
    w=readmesh(d,K,2,'_Win');v=w.tri.copy()
    m=abs(v[:,:,0]-(edge-.0135)).max(1)<.0002;assert m.sum()==136
    v[m,:,0]+=delta
    h=(abs(v[:,:,1]+18.7368).max(1)<.00022)&(v[:,:,0].max(1)>41.)
    assert h.sum()==20
    yy=v[h].copy()
    start=float(yy[:,:,0].min())
    yy[:,:,0]+=delta*(yy[:,:,0]-start)/(42.0596-start)
    v[h]=yy
    return data,v
if __name__=='__main__':
 d=P('v202')
 for x in [42.4776,42.5451,42.6776]:
    t,v=generate(d,x)
    b=soup(np.vstack(list(t.values())));g=soup(v)
    A=shape(readmesh(d,K,1));C=shape(b);h=test(b)
    print(x,len(b.t),{k:len(v)for k,v in t.items()},len(cross(b,g)[0]),len(loose(b)[1]),round((A-C).area,4),round((C-A).area,4))
    print('pairs',h['same']['count'],h['opposed']['count'],topology(b.p,b.t,.00001))
