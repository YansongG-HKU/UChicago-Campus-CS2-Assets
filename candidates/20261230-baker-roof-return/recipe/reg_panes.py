"""Clip the low glazing at the actual entrance, the two soffits and the stone returns."""
from reg_fit import *
from edge_class import impacts,edge_score
from visibility import Wgrid
from surface import Asset
from precision import orient
def panes(d,l):
    return Asset(d/'staged',d/'cache',R,j(d/'index.json')[R]['base'],l,'_Win')
def crossing(m,w):
    i,j,p=impacts(m,w);D=edge_score(w,j,p);k,f,s=impacts(w,m)
    h=group(w)
    return np.r_[i[D>.0001],f],h[np.r_[j[D>.0001],k]],np.vstack([p[D>.0001],s])
def stones(d,w):
    data=defaultdict(list)
    for l in (0,1):
        m=readmesh(d,R,l);obs=readmesh(d,R,l,'_Win')
        A,J,P=crossing(m,obs)
        for i in np.unique(J):
            g=w.groups[i];t=w.tri[g]
            ax=1-abs(normal(t)[0]).argmax()
            sel=(J==i)&(abs(m.n[A,ax])>.98)
            if sel.any():data[i].extend(P[sel,ax])
    return data
def coords(t,ax):
    return t[:,:,[ax,2]]
def totri(shape):
    f=sh.get_parts(sh.constrained_delaunay_triangles(shape))
    if not len(f):return np.empty((0,3,2))
    return sh.get_coordinates(sh.orient_polygons(f)).reshape(-1,4,2)[:,:3]
def planar(old,P):
    x=old.reshape(-1,2)
    p=np.c_[x,np.ones(len(x))]
    a=P.reshape(len(p),-1);m=np.linalg.lstsq(p,a,rcond=None)[0]
    return m,np.max(abs(p@m-a))

def fronts(d,l):
 a=asset(d,R,l);w=panes(d,l)
 T=a.tri;N=normal(T).round(4);m=defaultdict(list);keys=Counter()
 for i,G in a.groups.items():
    # stone or metal returns have two sides and one outer plate
    q=T[G];q0=q.min((0,1));q1=q.max((0,1))
    if len(G)>19 or len(G)<4:continue
    thick=q1-q0
    for x in (0,1):
        if abs(thick[x]-.066)>.0001:continue
        inner=N[G,x]
        face=np.flatnonzero(abs(inner)>.9999)
        if not len(face):continue
        n=N[G[face[0]],x]
        if min(inner*n)<-.9:continue
        loc=np.mean(q[face,:,x]);mask='low' if thick[2]<.061 else 'high'
        m[x,int(n)].append([i,loc,q0[1-x],q1[1-x],q0[2],q1[2]])
        keys[mask]+=1
 # print('strips',l,len(m),keys)
 F={k:np.array(u)for k,u in m.items()};out={};H=Counter();S=Counter()
 for i,G in w.groups.items():
    x=abs(normal(w.tri[G])[0]).argmax();y=1-x;n=int(np.round(normal(w.tri[G])[0,x]))
    X=w.tri[G];p=X[:,:,x].mean()
    J=F[x,n]
    sel=(J[:,2]<X[:,:,y].max()-.0001)&(J[:,3]>X[:,:,y].min()+.0001)&(J[:,4]<X[:,:,2].max()-.0001)&(J[:,5]>X[:,:,2].min()+.0001)&((J[:,1]-p)*n>.0)&((J[:,1]-p)*n<.066)
    if not sel.any():continue
    out[i]=J[sel];S.update(np.round((J[sel,1]-p)*n,4).tolist());H.update(np.round(J[sel,5]-J[sel,4],3).tolist())
 # print('affected',len(out),S,H.most_common(7))
 return out
def clip(d,eps=.00045):
    F=fronts(d,0)
    w=panes(d,0);m=panes(d,1);f=panes(d,2);r=stones(d,w)
    assert np.array_equal(w.q,m.q) and np.array_equal(w.tri,m.tri)and abs(f.q-w.q).max()<.000001
    seed=[1096,1142,1162,1172,1182,1192,1212,1224,1234,1266,1292,1312,1322,1346,1356,1368,1378,1410,1430]
    high=[1172,1182,1192,1212,1224,1234,1312,1322,1346,1356,1368,1378]
    t=[];v=[];q=[];g=[];info={}
    for i,s in w.groups.items():
        def keep():
            t.append(w.tri[s]);v.append(f.tri[s]);q.append(w.q[s]);g.extend([i]*len(s))
        if i in [1592,1964]:
            a=w.tri[s].copy();b=f.tri[s].copy()
            assert len(a)==4
            for arr in (a,b):
                for half,Y in zip([slice(0,2),slice(2,4)],[-43.003,-42.997]):
                    v0=arr[half,:,1]
                    v0[abs(v0+43.)<.004]=Y
            t.append(a);v.append(b);q.append(w.q[s]);g.extend([i]*len(s));continue
        if i not in r and i not in seed:
            keep();continue
        a=w.tri[s];n=normal(a)[0].round(4);ax=1-abs(n).argmax()
        src=coords(a,ax);X=src[:,:,0]
        base=sh.union_all(sh.polygons(src),grid_size=.00001).simplify(.00006)
        assert base.is_valid
        left=X.min();right=X.max();bot=a[:,:,2].min();top=a[:,:,2].max()
        u0=left;u1=right
        for p in r[i]:
            if left+.0001<p<left+.06 and p<(left+right)/2:u0=max(u0,p+eps)
            if right-.0001>p>right-.06 and p>(left+right)/2:u1=min(u1,p-eps)
        if i not in seed and u0==left and u1==right:
            keep();continue
        mask=sh.box(u0,bot-.01,u1,top+.01)
        new=base&mask
        if i in seed:
            # Two returns are crossed by the rear floor and the 100 mm lid.
            lower=sh.box(-98.,-.1,28.202,.84+eps)
            new=new-lower
            if i in high:
                new=new-sh.box(-98.,4.25-eps,98.,4.35+eps)
            if i in [1162,1266,1292,1430]:
                for a0,b0 in DOORS:new=new-sh.box(a0-eps,0.,b0+eps,3.2+eps)
        if i in F:
            for stone,depth,x0,x1,z0,z1 in F[i]:
                if z1-z0>.065:
                    new=new-sh.box(x0-eps,z0-eps,x1+eps,z1+eps)
        if i in [1162,1430]:
            # The last two full-height bars are front strips, without side returns.
            for x0 in ([12.4634] if i==1162 else [28.00846]):
                new=new-sh.box(x0-eps,.37,x0+.070+eps,5.3)

        new=new.simplify(.00006)
        if new.is_empty:raise ValueError((int(i),left,right,u0,u1))
        S=totri(new)
        if np.mean(orient(src))<0:S=S[:,::-1]
        assert np.all(orient(src)*orient(src)[0]>0)and (orient(S)*orient(src)[0]>0).all()
        B=np.concatenate([S,np.ones_like(S[:,:,:1])],2)
        m0,e=planar(src,a);m1,y=planar(src,f.tri[s]);m2,z=planar(src,w.q[s])
        if y>.0002 or e>.00015 or z>.0001:print('fit',i,e,y,z)
        uv=B@m2
        if i==1096:
            # Retain both original U boundaries of the narrow return to span two FP16 values.
            x0=w.q[s,:,0].min();x1=w.q[s,:,0].max()
            u=uv[:,:,0];uv[:,:,0]=np.interp(u,[u.min(),u.max()],[x0,x1])
        t.append(B@m0);v.append(B@m1);q.append(uv)
        g.extend([i]*len(S));info[int(i)]=dict(area=base.area,trim=base.area-new.area,bounds_m=[u0-left,right-u1],old=len(s),new=len(S),far_error_m=y,uv_error=z)
    return np.vstack(t),np.vstack(v),np.vstack(q),np.array(g),info
