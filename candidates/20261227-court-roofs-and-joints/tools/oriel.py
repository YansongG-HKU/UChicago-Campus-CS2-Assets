"""Keep inclined jambs, both rows of oriel windows and their measured reveals in the Women's Quadrangle."""
from quadrangle import *
from oriel_joints import braces
from window_match import measures,data
from scipy.spatial import cKDTree
from chart import area2
def patch(a,b,c,d,normal0):return list(tri4(a,b,c,d,normal0))
def oriented(f,axis):
    a=np.asarray(f,dtype=float)
    return a if normal(a[None])[0]@axis>0. else a[::-1]
def pane_wall(A,B,n,base,top,rectangles):
    # A horizontal run cut by rectangular reveals defined in (length, height).
    vector=B-A;L=np.linalg.norm(vector);tangent=vector/L
    def point(x,z,depth=0.):return np.r_[A+x*tangent-depth*n,z]
    strips=[];openings=[]
    for x,X,y,Y,depth in rectangles:
        assert abs(x-X)>.015 and y<Y and x>=-.0001 and X<=L+.0001 and depth>.001
        openings.append(shapely.box(x,y,X,Y))
        points=[(x,y),(X,y),(X,Y),(x,Y)]
        for (a,b),(u,v) in zip(points,points[1:]+points[:1]):
            direction=np.r_[-(v-b)*tangent,(u-a)]
            strips.extend(patch(point(a,b),point(u,v),point(u,v,depth),point(a,b,depth),direction))
        strips.extend(patch(*(point(a,b,depth)for a,b in points),np.r_[n,0]))
    face=shapely.box(0,base,L,top).difference(shapely.union_all(openings))
    for f in shapely.get_parts(shapely.constrained_delaunay_triangles(face)):
        if f.area>1.e-7:strips.append(oriented([point(x,z)for x,z in shapely.get_coordinates(f)[:3]],np.r_[n,0.]))
    return np.array(strips)
def oriel(model,j0):
    ids=model.G[j0];f=model.raw[ids];side=np.sign(f[:,:,0].mean()-4.)
    low,high=np.round([f[:,:,2].min(),f[:,:,2].max()],4)
    q=f[(f[:,:,2].min(1)<low+.01)&(f[:,:,2].max(1)>low+.5)]
    a=q[abs(q[:,:,2]-low)<.0002]
    center=np.round((a.min(0)+a.max(0))*.5,4)
    u=np.unique(q[q[:,:,2]>low+.01].round(4),axis=0)
    assert len(u)==4,(u,j0)
    upper=u[np.argsort(u[:,1])]
    seg=[]
    support=ids[model.h[ids]>.0001]
    for a,b in zip(upper,upper[1:]):
        line=b[:2]-a[:2];t=line/np.linalg.norm(line)
        n=np.array([t[1],-t[0]])*side
        sel=support[(model.ns[support,:2]@n)>.9999]
        # A neighbouring wall may conceal one of the panels. Retrieve
        # the full set of matching backings from that same recess.
        if len(sel):
            target=float(a[:2]@n-np.median(model.raw[sel,:,:2]@n))
            assert .15<target<.66
            ids2=ids[(model.ns[ids,:2]@n)>.9999]
            z=np.max(abs((a[:2]@n-model.raw[ids2,:,:2]@n)-target),1)<.0002
            sel=ids2[z]
        else:
            ids2=ids[(model.ns[ids,:2]@n)>.9999]
            alt=a[:2]@n-np.median(model.raw[ids2,:,:2]@n,1)
            sel=ids2[abs(alt-.48)<.001]
            if not len(sel):
                seg.append(pane_wall(a[:2],b[:2],n,a[2],high,[]))
                continue
            target=.48
        faces=model.raw[sel]
        marks=[]
        for tri in faces:
            X=(tri[:,:2]-a[:2])@t
            ab=np.array([min(X),max(X),min(tri[:,2]),max(tri[:,2])])
            if ab[3]-ab[2]<2.:continue
            if not any(np.max(abs(ab-k))<.0002 for k in marks):marks.append(ab)
        assert len(marks)in (2,4,8,16),(j0,len(marks))
        # The original Kelly LOD2 had reduced recesses by 18cm. This
        # restores the exact bearing used by the other two tiers.
        if model.n=='KellyHall':
            assert abs(target-.3)<.001
            target=.48
        if model.n=='FosterHall':
            bins={}
            for x0,x1,z0,z1 in marks:
                g=bins.setdefault((round(x0,4),round(x1,4)),[])
                g+= [z0,z1]
            marks=[np.array([x0,x1,min(g),max(g)])for (x0,x1),g in bins.items()]
        rect=[(*x.round(4),round(target,5))for x in marks]
        seg.append(pane_wall(a[:2],b[:2],n,a[2],high,rect))
    # True low bracket silhouette from the original sloped underside.
    faces=np.concatenate([*seg,q,fill_ring(footprint_ring(upper[:,:2],high))])
    return faces
def upper(model,lowlevel=False):
    n=model.n
    if n not in ('KellyHall','BeecherHall'):return np.zeros((0,3,3))
    ends=specs[n][:2];y=-20.1 if n=='KellyHall'else 41.75
    parts=[]
    for side,x0 in zip((-1.,1.),ends):
        L,H=y-2.255,y+2.255
        A,B=(np.array([x0+side*.9,yy])for yy in (L,H))
        if not lowlevel:
            # Ring between the actual inboard rear frame plane and wall.
            A[0]=B[0]=x0+side*.58
        D=.9 if lowlevel else .58
        X=x0+side*D
        p=np.array([13.46,15.95])
        for a,sign in [(L,-1),(H,1)]:
            parts.extend(patch([X,a,p[0]],[x0,a,p[0]],[x0,a,p[1]],[X,a,p[1]],[0,sign,0]))
        for z,sign in [(p[0],-1),(p[1],1)]:
            parts.extend(patch([X,L,z],[x0,L,z],[x0,H,z],[X,H,z],[0,0,sign]))
        if lowlevel:
            d=.115
            panels=[(s-.615-L,s+.615-L,13.7,15.75,d)for s in [y-1.45,y,y+1.45]]
            parts.extend(pane_wall(A,B,np.array([side,0]),p[0],p[1],panels))
    return np.asarray(parts)
def lights(model):
    # Move only along normals for flat wall glazing. Recover the three-light
    # upper bay on both sides. Preserve triangle order, UV and normals.
    old=model.w;V=old.tri.copy();N=old.n;W=V.mean(1)
    planes=specs[model.n];changed=[]
    for sign,x in zip((-1,1),planes[:2]):
        face=(N[:,0]*sign>.999)
        d=(W[:,0]-x)*sign
        U=face&(abs(d-.053)<.0003)&(W[:,2]>13)&(W[:,2]<16)
        if model.n=='KellyHall':
            assert U.sum()==6
            V[U,:,0]=x+sign*.791
        else:U[:]=False
        # The original 0.05m helper planes were removed. Place the
        # parallax layer within the existing 18mm convention of the solids.
        sel=face&(d>.038)&(d<.054)&~U
        V[sel,:,0]=x+sign*.018
        changed.append((int(U.sum()),int(sel.sum())))
    if model.n=='KellyHall':
        near,mid=[data(model.root/'cache',model.k,model.row['base'],l)[1] for l in [0,1]]
        tree=cKDTree(near.uv.reshape(-1,6))
        err,ix=tree.query(old.uv.reshape(-1,6))
        assert np.max(err)<.00001 and len(np.unique(ix))==len(old.t)
        _,iy=cKDTree(mid.uv.reshape(-1,6)).query(old.uv.reshape(-1,6))
        f=near.tri[ix];assert abs(mid.tri[iy]-f).max()<.0001
        shift=((f-old.tri)*N[:,None]).sum(2).mean(1)
        use=(abs(shift+.18)<.0001)|(abs(shift-.738)<.0001)
        assert use.sum()==44
        V[use]=f[use]
    if model.n=='BeecherHall':
        mask=(abs(W[:,1]-50.65)<.0003)&(N[:,1]>.999)
        V[mask,:,1]=50.618
    P=old.p.copy();P[old.t.ravel()]=V.reshape(-1,3)
    assert np.allclose(P[old.t],V,atol=.000003)
    p=Mesh(P,old.t,old.uv);assert np.allclose(p.n,old.n,atol=.0002)
    result=dict(normal_move=changed,share_same_uv=True,triangles=len(old.t),max_shift=float(np.linalg.norm(P-old.p,axis=1).max()))
    near=data(model.root/'cache',model.k,model.row['base'],0)[1]
    result.update(before=measures(old,near),after=measures(p,near))
    model.w=p;model.shift=result
def write_lights(model,out):
    root=model.root;k=model.k;f=model.row['base']+'_LOD2_Win.fbx'
    path=root/'cache'/k/(f+'.npz')
    w=model.w
    model.shift['model']=rewrite(root/'staged'/k/f,path,out/'edits'/k/f,w.p,w.t,w.uv,np.load(path)['n'])
    save(out/'records'/(k+'_Win.json'),model.shift)
def make(root,name,dest,mode=0):
    b=Form(root,name);blocks=b.blocks
    ids=[308,480]if name=='KellyHall'else[442,763]
    if name=='KellyHall':
        b.base([0],[82],[87,95,103,112,120,128])
        blocks['stacks']=b.take([137,143])
        # Retain the exposed outer, upper and lower courses. The
        # embedded returns reach the actual bearing of the side walls.
        bands=[]
        for i,x,sign in [(266,11.5,1),(272,11.5,1),(278,-1.,-1),(284,-1.,-1)]:
            raw=b.take([i]);u=raw.reshape(-1,3)
            lo,hi=u.min(0),u.max(0);tip=hi[0]if sign>0 else lo[0]
            mid=(lo[2]+hi[2])*.5
            run=[]
            for lev,toward in [(lo[2],-1),(hi[2],1)]:
                run.extend(patch([x,lo[1],lev],[x,hi[1],lev],[tip,hi[1],mid],[tip,lo[1],mid],[0,0,toward]))
            for pos,toward in [(lo[1],-1),(hi[1],1)]:
                run.append(oriented([[x,pos,lo[2]],[x,pos,hi[2]],[tip,pos,mid]],[0,toward,0]))
            bands.append(np.array(run))
        blocks['rim']=np.concatenate(bands+[b.take([290])])
    else:
        b.base([0],[66],[71,79,87,95,103,111])
        blocks['stacks']=b.take([119,125])
    blocks['oriels']=np.concatenate([oriel(b,i)for i in ids])
    blocks['top_lights']=upper(b,True)
    blocks['braces']=braces(b,ids)
    b.attached=np.concatenate([upper(b),blocks['braces']])
    if name=='BeecherHall':
        a=blocks['masonry']
        a[abs(a[:,:,2]-16.7)<.00015,2]=16.55
    crest(b)
    lights(b)
    b.finish(dest,mode)
    return b
if __name__=='__main__':
    root,dest=map(Path,sys.argv[1:3])
    for n in sys.argv[4:]:
        b=make(root,n,dest,int(sys.argv[3]))
        print(b.shift,flush=True)
