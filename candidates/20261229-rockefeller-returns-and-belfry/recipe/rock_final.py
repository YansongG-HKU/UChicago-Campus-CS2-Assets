"""Build a closed main envelope with separate attached masonry at measured stations of Rockefeller Chapel.
Plan coordinates are the raw FBX positions after the same import rotation as the previous candidate.
"""
from base_footprint import *
from building_parts import OrderedDict,oriented
from surface import topology
from building_parts import solid
import manifold3d as ma
from support_scan import clusters
from planeaudit import test
def prism(poly,z,Z,ax=2):
    t=solid(poly,z,Z,ax)
    p,i=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
    h=ma.Manifold(ma.Mesh64(vert_properties=p,tri_verts=i.reshape(-1,3).astype('uint64')))
    assert h.volume()>0
    return h
def cub(x,y,z,X,Y,Z):
    assert X>x and Y>y and Z>z
    return ma.Manifold.cube((X-x,Y-y,Z-z)).translate((x,y,z))
def hull(*sets):
    u=ma.Manifold.hull_points(np.concatenate([np.asarray(v,'f8').reshape(-1,3)for v in sets]))
    assert u.volume()>0
    return u
def xy(x,y,X,Y,z):return [[x,y,z],[X,y,z],[X,Y,z],[x,Y,z]]
def extract(m):
    r=m.to_mesh64();p=np.asarray(r.vert_properties)[:,:3]
    return p[np.asarray(r.tri_verts)]
def unite(objects):
    return ma.Manifold.batch_boolean(objects,ma.OpType.Add).as_original().simplify(.00001)
def stations(a):
    T=a.tri.round(4)
    def data(g):
        return T[a.groups[g]]
    def envelope(g):
        return bounds(data(g))
    def base(g):
        lo,hi=envelope(g)
        u=data(g).reshape(-1,3)
        return sh.MultiPoint(u[u[:,2]<lo[2]+.00012,:2]).convex_hull.simplify(.00015)
    def outline(g):
        return sh.get_coordinates(base(g))[:-1]
    # Main nave and hip. Derive both from their measured plan stations.
    (x,y,_),(X,Y,h)=envelope(0)
    footprint=outline(0)
    rpts=np.unique(data(282).reshape(-1,3),axis=0)
    eave=rpts[(rpts[:,2]>28.5)&(rpts[:,2]<29.)]
    ridge=rpts[rpts[:,2]>34.]
    ridge=ridge[[ridge[:,1].argmin(),ridge[:,1].argmax()]]
    eaveZ=eave[0,2];ledgeZ=envelope(299)[0][2]
    assert len(footprint)==6 and len(ridge)==2
    a0=prism(footprint,0.,ledgeZ)
    roof=hull(np.c_[footprint,np.full(len(footprint),ledgeZ)],eave,ridge)
    pieces=[a0,roof]
    # Side chapel, east aisle and south-east porch.
    lo,hi=envelope(9543)
    pieces.append(hull(xy(lo[0],lo[1],hi[0],hi[1],0.),data(9543)))
    lo,hi=envelope(23066)
    P0,P1=envelope(23092)
    ext=hi[0];z=P0[2]+(P1[0]-ext)*(P1[2]-P0[2])/(P1[0]-P0[0])
    high=P1[2]+(P0[0]-X)*(P1[2]-P0[2])/(P1[0]-P0[0])
    pieces.append(hull(xy(X,lo[1],hi[0],hi[1],0.),[[X,u,high]for u in [lo[1],hi[1]]],
                       [[ext,u,z]for u in [lo[1],hi[1]]]))
    lo,hi=envelope(22824)
    pieces.append(cub(*lo[:2],0.,*hi[:2],envelope(22830)[1][2]))

    # Array indices 5–14 supply the measured turret caps, gable
    # limits and outer landing levels. Their exposed faces are built below.
    for g,v,b in ((20564,20612,20640),(20879,20927,20955)):
        lo,hi=envelope(g);m,M=envelope(v);z=M[2]
        tip=data(b).reshape(-1,3);tip=tip[tip[:,2].argmax()]
        upper=xy(lo[0],m[1],hi[0],hi[1],z)
        pieces.extend([hull(xy(*lo[:2],*hi[:2],0.),upper),hull(upper,tip)])
    pieces.append(hull(data(21194)))
    # Stair edges and landings follow the measured extents at five levels.
    for g in (23101,23111,23121,23131,23141):
        lo,hi=envelope(g)
        pieces.append(cub(*lo[:2],0.,*hi))
    lo,hi=envelope(11791);left,lower=lo[:2];right,upper=hi[:2]
    slab=envelope(11863)[1][2];hp=envelope(11879)[1][2]
    tower=cub(left,lower,0.,right,upper,hp)
    # Preserve the recess to the inside parapet and the true hipped top.
    x0=envelope(11899)[1][0];x1=envelope(11909)[0][0]
    y0=envelope(11879)[1][1];y1=envelope(11889)[0][1]
    tower-=cub(x0,y0,slab,x1,y1,hp+.6)
    l1,h1=envelope(11919)
    cap=hull(data(11919),xy(*l1[:2],*h1[:2],slab))
    pieces.extend([tower,cap])
    # The top height belongs to the cap. Keep the footprint area
    # of its original octagon in an axial rectangular section at LOD2.
    for g,b in [(11923,11999),(12009,12085),(12095,12171),(12181,12257)]:
        south,north=envelope(b)
        floor=envelope(g)[0][2]
        source=sh.MultiPoint(data(b).reshape(-1,3)[:,:2]).convex_hull
        size=north[:2]-south[:2];centre=(north[:2]+south[:2])*.5
        step=.5*size*np.sqrt(source.area/np.prod(size))
        pieces.append(cub(*(centre-step),floor,*(centre+step),north[2]))
    # Base, shoulders and upper return of the nave and belfry buttresses.
    for g in [4761,4802,4843,4884,4925,9338,9379,9420,9461,9502,10666,10703,11755,11773,13209,13263,14380,14434,15551,15605,16722,16776]:
        lo,hi=envelope(g)
        if g>=13209:
            for p,q in [(0,0),(1,1)]:
                if abs(lo[p]-envelope(11791)[1][p])<.027:lo[p]=envelope(11791)[1][p]
                if abs(hi[p]-envelope(11791)[0][p])<.027:hi[p]=envelope(11791)[0][p]
        t=data(g).reshape(-1,3);tp=t[t[:,2]>hi[2]-.0001];L=tp.min(0);H=tp.max(0)
        l=np.maximum(L[:2]-lo[:2],0.);u=np.maximum(hi[:2]-H[:2],0.)
        delta=(l-u)
        ax=np.argmax(abs(delta))
        for j in range(2):
            if j!=ax or abs(l[j])<.10:L[j]=lo[j]
            if j!=ax or abs(u[j])<.10:H[j]=hi[j]
        shoulder=sorted(set(t[:,2].round(4)))[1]
        if g in (10666,10703,11755,11773):
            # Shallow corner buttress. Keep the measured width at grade.
            L[:2]=lo[:2];H[:2]=hi[:2]
        v0=xy(*lo[:2],*hi[:2],0.);v1=xy(*L[:2],*H[:2],hi[2])
        pieces.append(hull(v0,v1))
    return pieces
def nave(a,m):
    C=[]
    def box(i):return bounds(extract(m[i]))
    # Align the eave with the wall. Preserve the chamfer, valley and ridge endpoints.
    b,t=box(0);x,y=b[:2];X,Y=t[:2];h=box(1)[0][2]
    roof=extract(m[1]);p=extract(m[0]).reshape(-1,3);foot=p[p[:,2]==0.]
    peak=roof[roof[:,:,2]>34.]
    z=roof[roof[:,:,2]>28.5][:,2].min()
    # Cornice at the stepped shoulders. Offset of the eave is taken from the actual coping.
    main=hull(foot,foot+[0.,0.,h])
    upper=foot.copy()
    upper[abs(upper[:,0]-x)<.0001,0]=a.tri[a.groups[299]][:,:,0].min().round(4)
    upper[abs(upper[:,0]-X)<.0001,0]=a.tri[a.groups[341]][:,:,0].max().round(4)
    C.extend([main,hull(foot+[0.,0.,h],upper+[0.,0.,z],peak)])
    C.extend(m[2:5])
    # Stepped shoulders can be kept or linearized at distance.
    for u in (5,7):
        lo,hi=box(u);x0=lo[0] if u==7 else x;x1=X if u==7 else hi[0]
        P0,H=box(u+1);r=xy(x0,P0[1],x1,y,P0[2])
        tip=extract(m[u+1]);tip=tip[tip[:,:,2]==H[2]]
        C.extend([hull(xy(x0,lo[1],x1,y,0.),r),hull(r,tip)])
    lo,hi=box(9);s0=box(5)[1][0];s1=box(7)[0][0]
    h=extract(m[9]);eave=round(h[h[:,:,2]<36.][:,2].max(),4)
    valley=h[(h[:,:,2]>28.)&(h[:,:,2]<28.3)][:,2].max()
    C.append(hull(xy(s0,lo[1],s1,y,valley),xy(s0,lo[1],s1,y,eave),[[.5*(s0+s1),i,hi[2]]for i in (lo[1],y)]))
    # Keep the measured bottom step and top landing as the two
    # terminal heights of the distant stair surface.
    lo,hi=box(10);u,v=box(14)
    C.append(hull(xy(*lo[:2],hi[0],y,0.),[[m,lo[1],hi[2]] for m in (lo[0],hi[0])],[[m,y,v[2]] for m in (lo[0],hi[0])]))
    return C
def across(front,back,wall,t0,t1,h0,h1,profile):
    # Lateral returns and two exposed faces. Both edge loops meet the wall
    # or the roof. An exactly buried cap is deliberately not repeated.
    A=np.array([[wall,t0,profile(wall)],[front,t0,profile(front)],[back,t0,h0],[wall,t0,h1]])
    B=A.copy();B[:,1]=t1
    core=(A+B).mean(0)*.5
    shell=np.array([A[[0,1,2]],A[[0,2,3]],B[[0,1,2]],B[[0,2,3]],A[[1,2,2]],B[[1,2,2]],A[[2,3,3]],B[[2,3,3]]])
    shell[4,2]=B[2];shell[5,2]=A[1];shell[6,2]=B[3];shell[7,2]=A[2]
    return oriented(shell,core)
def tilt(a,i,f):
    g=[4761,4802,4843,4884,4925,9338,9379,9420,9461,9502][i-21]
    top=a.tri[a.groups[g+36]][:,:,2].max().round(4)
    v=extract(f);lo,hi=bounds(v)
    rear=hi[0] if i<26 else lo[0]
    v[(v[:,:,0]==rear)&(v[:,:,2]==hi[2]),2]=top
    return hull(v)
def aisle(a,M):
    t=extract(M[3]);lo,b=bounds(t);T=t[normal(t)[:,2]>.65]
    p=T[:,0,:];n=normal(T);assert len(p)==2
    def roof(x):return p[0,2]+(p[0,0]-x)*n[0,0]/n[0,2]
    ans=[]
    for i,g in [(27,9379),(28,9420),(29,9461)]:
        v=a.tri[a.groups[g]].reshape(-1,3).round(4)
        x,y,z=L=v.min(0);X,Y,Z=H=v.max(0)
        upper=v[v[:,2]==Z,0].max()
        front=v[abs(v[:,2]-11.1753)<.001,0].max()
        rise=a.tri[a.groups[g+36]][:,:,2].max().round(4)
        assert .44<X-front<.56 and abs(lo[0]-x)<.00001
        assert roof(x)>6.8 and roof(front)>6.55
        f=across(front,upper,x,y,Y,Z,rise,roof)
        ans.append(f)
    return ans
def roof_piers(a,M):
    t=extract(M[1]);eave=t[t[:,:,2]>28.5];z=eave[:,2].min()
    high=eave[eave[:,2].argmax()]
    x=a.tri[a.groups[341]][:,:,0].max().round(4)
    wall=extract(M[15])[:,:,0].min()
    def roof(P):return z+(x-P)*(high[2]-z)/(x-high[0])
    pieces=[]
    for g in (16722,16776):
        t=a.tri[a.groups[g]].reshape(-1,3).round(4)
        top=t[:,2].max()
        outer=t[t[:,2]==top,0].min()
        lo=t.min(0);hi=t.max(0)
        assert 29.2<roof(outer)<30. and abs(outer-2.8)<.08
        pieces.append(across(outer,outer,wall,lo[1],hi[1],top,top,roof))
    return pieces
def aisle_tower(M):
    t=extract(M[3]);T=t[normal(t)[:,2]>.65];p=T[0,0];n=normal(T)[0]
    lo,hi=bounds(extract(M[35]));r=extract(M[35])
    inside=hi[1];rear=r[(abs(r[:,:,1]-inside)<1.e-6).all(1)]
    face=r[(normal(r)[:,1]<-.99)]
    assert len(rear)==2 and len(face)==2
    upper=face[face[:,:,2]==hi[2],1].min()
    def end(x):
        z=p[2]+(p[0]-x)*n[0]/n[2]
        return [[x,inside,z],[x,lo[1],z],[x,upper,hi[2]],[x,inside,hi[2]]]
    a,b=end(lo[0]),end(hi[0]);V=np.array(a+b)
    W=[[0,1,2],[2,3,0],[4,5,6],[6,7,4],[1,5,6],[6,2,1],[3,2,6],[6,7,3]]
    return oriented(V[W],V.mean(0))
def fit(a):
    M=stations(a)
    body=nave(a,M)
    def bb(m):return bounds(extract(m))
    body.extend([M[15],M[16]])
    corner=[extract(m) for m in M[17:21]]
    posts=[]
    piers=dict(enumerate(M[21:],21))
    # Unobstructed outside surfaces and the upright rear supports.
    # The belfry faces are flush against true wall planes.
    attachments={21:0,22:0,23:0,24:0,36:1,37:-2,38:-2,39:-1,40:-1}
    outer=[]
    for i in (31,32):
        lo0,hi0=bb(piers[i]);hi0[0]=bb(M[2])[0][0]
        # Terminate at the annex wall. The small original overhang
        # in plan is folded into the texture at distance.
        lo0[1]=max(lo0[1],bb(M[2])[0][1])
        hi0[1]=min(hi0[1],bb(M[2])[1][1])
        attachments[i]=0;piers[i]=cub(*lo0,*hi0)
    for i in (33,34):
        lo0,hi0=bb(piers[i]);roof=extract(M[0])
        outline=sh.MultiPoint(roof.reshape(-1,3)[:,:2]).convex_hull
        region=sh.box(*lo0[:2],*hi0[:2])-outline
        coords=sh.get_coordinates(region)[:-1]
        u=extract(prism(coords,0.,hi0[2]))
        omit=(sh.distance(sh.points(u[:,:,:2]),outline.boundary)<1.e-6).all(1)
        outer.append(u[~omit])
    for i in range(21,31):piers[i]=tilt(a,i,piers[i])
    outer.extend(aisle(a,M))
    body.append(piers[26])
    outer.append(aisle_tower(M))
    outer.extend(roof_piers(a,M))
    main=unite(body)
    assert len(main.decompose())==1 and main.genus()==0
    closed=extract(main)
    for idx,order in attachments.items():
        ax=order if order>=0 else abs(order)-1
        f=extract(piers[idx]);plane=f[:,:,ax].max()if order>=0 else f[:,:,ax].min()
        remove=np.all(np.abs(f[:,:,ax]-plane)<1.e-6,1)
        assert remove.sum()==2
        r=f[remove];n=normal(r)
        eq=(abs(closed[:,:,ax]-plane)<1.e-6).all(1)&(normal(closed)@n[0]<-.999999)
        polygon=sh.union_all(sh.polygons(np.delete(closed[eq],ax,axis=2)))
        contact=sh.union_all(sh.polygons(np.delete(r,ax,axis=2)))
        assert (contact-polygon).area<1.e-7,(idx,plane,(contact-polygon).area)
        posts.extend(f[~remove])
    other=[*corner,*outer,np.asarray(posts)]
    t=OrderedDict(main=closed,apse=np.vstack([extract(piers[i])for i in (25,30)]),pilasters=np.vstack(other))
    return t
