"""Four exposed treads, one new contact between the measured landing and the entrance wall."""
from geo import *
from building_parts import solid
from guard8 import unsafe
from surface import topology
from isac_junction import carve
I='Chicago/ISAC'
def strip(u,v):
    q=np.stack([u,np.roll(u,-1,0),np.roll(v,-1,0),v],axis=1)
    return q[:,[0,1,2,0,2,3]].reshape(-1,3,3)
def rect(x,y0,y1,z0,z1):
    return np.array([[x,y0,z0],[x,y1,z0],[x,y1,z1],[x,y0,z1]])
from roof_atlas import texture,weights,ROLES,sample,Image
from precision import overlap
def reference(a):
    ix=a.group(6493 if not a.level else 2451)
    v=a.tri[ix];n=normal(v)
    tops=v[n[:,2]>.9999].round(4)
    z=sorted(set(tops[:,0,2]),reverse=True)
    assert z==[.50,.40,.30,.20] and len(tops)==8
    boxes=np.array([bounds(tops[tops[:,0,2]==h])for h in z])
    Ys=boxes[:,:,1]
    assert np.max(abs(Ys-(np.arange(4)[:,None]*.32+[31.75,32.65])))<.00001
    assert np.max(abs(boxes[:,:,0]-[-27.55,-21.85]))<.00001
    backs=np.array([bounds(v[(n[:,2]<-.9999)&(np.abs(v[:,0,2]-h)<.00006)])for h in (.3,.2,.1,0.)])
    assert np.max(abs(backs[:,:,1]-Ys))<.00005
    return ix
def steps():
    # Original exposed tread, riser and sloping sequence of undersides. The 0.10 plane faces down.
    profile=[[31.60,.5],[32.65,.5],[32.65,.4],[32.97,.4],[32.97,.3],[33.29,.3],[33.29,.2],[33.61,.2],
             [33.61,0.],[32.71,0.],[32.71,.1],[32.39,.1],[32.39,.2],[32.07,.2],[32.07,.3],[31.60,.3]]
    t=solid(profile,-27.55,-21.85,0)
    keep=abs(t[:,:,1]-31.60).max(1)>.0001
    assert np.sum(~keep)==2 and len(t)==60 and normal(t[~keep])[:,1].max()<-.999
    return t[keep]
def station(a):
    t=a.tri;n=normal(t)
    g=np.flatnonzero((np.max(abs(t[:,:,1]-31.6),1)<.00004)&(n[:,1]>.99999))
    assert len(g)>1 and np.max(abs(np.r_[*bounds(t[g])]-[-29.1,31.6,0.,-20.3,31.6,7.8]))<.00006
    return g
def texture_map(a,ix,t):
    src=a.tri[ix];n=normal(src);q=a.q[ix]
    uv=[]
    for p,N in zip(t,normal(t)):
        # Plates share the same limestone chart. For the visible faces keep the authored orientation.
        ax=np.argmax(abs(N));side=int(np.sign(N[ax]));lo,hi=bounds(p)
        if ax==2 and side>0:
            z=p[0,2];y=32.65+(.5-z)*3.2
            coords=np.c_[(p[:,0]+27.55)/5.7,(p[:,1]-y+.90)/.90]
            # The only extension is under the doorway. Fit the original swatch onto the wider upper landing.
            if z>.499:coords[:,1]=(p[:,1]-31.60)/1.05
        elif ax==1 and side>0:
            h=hi[2]
            coords=np.c_[(-21.85-p[:,0])/5.7,(p[:,2]-h+.20)/.20]
        else:
            axes=[1,2] if ax==0 else [0,2] if ax==1 else [0,1]
            coords=((p-lo)[:,axes]/(hi-lo)[axes])
            if (ax==0 and side<0)or (ax==2 and side<0):coords[:,0]=1.-coords[:,0]
        assert coords.min()>-.0001 and coords.max()<1.0001
        uv.append(coords.clip(0.,1.)*[.242,.242]+[.004,.504])
    assert abs(q.min((0,1))-[.004,.504]).max()<.00001 and abs(q.max((0,1))-[.246,.746]).max()<.00001
    return np.array(uv)
def frame(sign,h):
    def arr(x,w):return rect(x*sign,-8.55-w,-6.05+w,h-w,h+3.8+w)
    # Retain the exposed ridge. The two slopes end on the opaque wall.
    wall=27.7492 if sign>0 else 27.75
    a,b,c=arr(wall,.085),arr(28.005,0.),arr(wall,-.085)
    t=np.r_[strip(a,b),strip(b,c)]
    if normal(t)[0,0]*sign<0:t=t[:,::-1]
    assert np.min(normal(t)[:,0]*sign)>0
    if sign>0:
        # The ends toward the inner court continue beyond Y=-6.40. Close them at the rear.
        rear=strip(c,a)
        if normal(rear)[0,0]>0:rear=rear[:,::-1]
        t=np.vstack([t,rear])
    return t
def east_posts(h):
    out=[]
    for y in (-8.55+2.5/3.,-8.55+5./3.):
        pts=np.array([[27.816,y-.06,h],[28.,y,h],[27.816,y+.06,h]])
        # Both end sections lie within the closed horizontal frame members.
        ring=strip(pts,pts+[0.,0.,3.8])
        assert normal(ring)[-1,0]<-.99
        out.extend(ring)
    f=h+2.356
    bar=np.array([[27.820,-8.55,f-.06],[28.005,-8.55,f],[27.820,-8.55,f+.06]])
    web=strip(bar,bar+[0.,2.5,0.])
    if normal(web)[-1,0]>0:web=web[:,::-1]
    out.extend(web)
    if h==2.:
        pts=np.array([[-27.816,-8.55+2.5/3.-.06,h],[-28.,-8.55+2.5/3.,h],[-27.816,-8.55+2.5/3.+.06,h]])
        post=strip(pts,pts+[0.,0.,3.8])
        if normal(post)[-1,0]<0:post=post[:,::-1]
        out.extend(post)
    return np.array(out)
def piers(n,m):
    out=[]
    for j in range(4):
        u=n.tri[n.group(1503+10*j)]
        v=m.tri[m.group(1109+10*j)]
        lo,hi=bounds(v.round(4))
        assert abs(np.array(bounds(u))-[lo,hi]).max()<.00006
        assert np.max(abs(hi-lo-[.6,.54,12.2]))<.0001
        x,y,z=lo;X,Y,Z=hi
        t=solid([[x,-31.6],[x,y],[X,y],[X,-31.6]],0.,Z)
        out.append(t[normal(t)[:,1]<.99999])
    return np.vstack(out)
def swatches(a,ids):
    q=a.q[ids];hist={}
    for role in ROLES:
        arr=np.asarray(Image.open(texture(a,role)))
        r={}
        for t in ('f4','f2'):
            x=sample(arr,(np.vstack([np.eye(3),weights(13)])@q.astype(t).astype('f8')).reshape(-1,2),role)
            assert np.ptp(x,axis=0).max()<1.02,(role,t,np.ptp(x,axis=0))
            if role=='BaseColor':assert np.min(x[:,3])>254.99
            r[t]=dict(count=len(x),minimum=x.min(0).round(5).tolist(),maximum=x.max(0).round(5).tolist())
        hist[role]=r
    return q,hist
def apply(d,out,extra=None):
    n,m,f=[asset(d,I,l)for l in range(3)]
    T=steps()
    P=piers(n,m)
    for a in (n,m,f):
        l=a.level;g=station(a)
        rec=dict(interior_face=g.tolist(),stair=len(T),wall=31.6,old_back=31.75)
        if l<2:
            drop=reference(a);t=T;q=texture_map(a,drop,T)
        else:
            drop=np.r_[a.group(188),a.group(256),a.group(344)[:32],a.group(408)[:32]]
            drop=np.r_[drop,a.group(376,386,440,450,396,460,212)]
            F=np.vstack([frame(s,h)for s in (-1,1)for h in (2.,8.)])
            t=np.vstack([F,T,P,east_posts(2.),east_posts(8.)]);assert len(t)==220
            cells,h=swatches(a,drop)
            # Use the largest of the released opaque charts, with no shared islands.
            order=np.argsort(-np.abs(np.linalg.det(cells[:,1:]-cells[:,0:1])),kind='stable')
            ids,join,chart,notes=carve(a)
            q=np.vstack([cells[order[:len(t)]],chart])
            t=np.vstack([t,join]);drop=np.r_[drop,ids]
            # Conform neighbours of the cut planes as well. Several original roof edges differ
            # from the fascia by 0.02 mm after interchange.
            at=a.tri
            mask=(np.abs(at[:,:,2]-13.2)<.00005)|(np.abs(at[:,:,1]+6.4)<.00005)
            align=np.setdiff1d(np.flatnonzero(mask.any(1)),drop)
            adj=at[align].copy()
            z=mask[align]
            adj[z]=adj[z].round(4)
            err=float(np.abs(adj-at[align]).max())
            assert err<.00004
            t=np.vstack([t,adj]);q=np.vstack([q,a.q[align]]);drop=np.r_[drop,align]
            # Split the return exactly at the existing eave node. Leave the other two vertices unchanged.
            u,v,w=at[146]
            assert abs(np.array([u,v,w]).round(4)-[[31.,16.8,0.],[31.,16.8,14.5],[31.,16.6,14.5]]).max()<.00001
            node=at[2,1].round(4)
            assert np.max(abs(node-[31.,16.8,13.2]))<1.e-5
            U,V,W=a.q[146]
            mid=U+(V-U)*(13.2/14.5)
            t=np.vstack([t,[[u,node,w],[node,v,w]]])
            q=np.vstack([q,[[U,mid,W],[mid,V,W]]])
            drop=np.r_[drop,146]
            rec.update(rounded_faces=len(align),rounding_metres=err)
            rec.update(frames=len(F),piers=len(P),tiles=h,join=notes,remap=len(join))
        if extra is not None:
            drop,t,q=extra(a,drop,t,q,rec)
        assert len(set(drop))==len(drop)and not unsafe(q).any()
        if l==2:
            final=np.vstack([np.delete(a.q,drop,0),q])
            assert len(final)<=500,len(final)
            for prec in ('f4','f2'):assert not overlap(final.astype(prec).astype('f8'))['pairs_gt_1e_minus_9']
        section=np.unique(normal(t).round(5),axis=0,return_inverse=True)[1].ravel()
        rec['export']=a.write(out/'edits',drop,t,q,flat(t),sections=section,eps=1.e-7)
        print('tier',l,rec['export']['after'],rec['export']['after_topology'],flush=True)
        savej(out/'records'/I/('plane%d.json'%l),rec)
if __name__=='__main__':apply(*map(P,sys.argv[1:3]))
