"""Mount frame edges onto the measured local ward planes. Keep every original glazing and backing chart."""
from geo import *
from scipy.spatial import cKDTree
from guard8 import unsafe
K='Chicago/BillingsHospital'
def reveal(n,a):
    ix=n.group(0);t=n.tri[ix].copy()
    coat=np.arange(190777,195963)
    r=n.tri[coat];rear=r.reshape(-1,3)
    center=(r+.018*normal(r)[:,None]).reshape(-1,3)
    D,J=cKDTree(center).query(t.reshape(-1,3));ok=D<.00007
    assert ok.sum()==19692,ok.sum()
    assert np.max(cKDTree(t.reshape(-1,3)).query(center)[0])<.00007
    # At the centre the original shelf at 5.10 bisected the arch while
    # the top of both masonry faces, the wood and the arch meet at 5.45.
    old=(abs(t[:,:,2]-5.10).max(1)<.00006)&(abs(t[:,:,0]).max(1)<1.401)&(t[:,:,1].max(1)<-16.77)&(t[:,:,1].min(1)>-17.001)
    assert old.sum()==2
    t.reshape(-1,3)[ok]=rear[J[ok]]
    t[old,:,2]+=.35
    t[old,:,1]=n.tri[ix[old],:,1]
    np.testing.assert_allclose(normal(t),normal(n.tri[ix]),atol=.0002)
    meta=dict(name='reveals',donor=0,backing_faces=len(coat),moved=int(ok.sum()),panels=689,ledge=ix[old].tolist(),added=len(t)-len(a.group(0)))
    from bill_seam import common
    t,q,meta["eaves"]=common(t,n.q[ix])
    meta["added"]=len(t)-len(a.group(0))
    print("eave",meta["eaves"])
    return a.group(0),t,q,meta
def rail_id(t,l):
    lo,hi=bounds(t);s=hi-lo
    ax=int(s[:2].argmin());c=(lo[ax]+hi[ax])/2
    tag=None
    if abs(abs(c-round(c))-.10)<.00005 and ((l==1 and len(t)in (6,36)and s[ax]<.00005)or(l==0 and len(t)in(28,148) and abs(s[ax]-.16)<.00005)):tag='jamb'
    if abs(abs(c-round(c))-.16)<.00005 and abs(s[2]-.23)<.00005 and s[1-ax]>2.6 and (s[ax]<.0001 or abs(s[ax]-.23)<.0001):tag='bed'
    if not tag:return
    return tag,ax,round(float(c),3),round(float((hi[1-ax]+lo[1-ax])/2),3),round(float(lo[2]),3)
def mounts(a):
    out={}
    for i,g in sorted(a.groups.items()):
        if len(g)not in (2,6,12,28,36,148):continue
        k=rail_id(a.tri[g],a.level)
        if k:
            assert k not in out
            out[k]=i
    return out
def seat(t,ax,c,off):
    u=t.copy()
    wall=round(c);sgn=np.sign(c-wall)
    D=(t[:,:,ax]-wall)*sgn
    assert abs(D.min()-off)<.00006
    # Terminate within the masonry, not on its visible face.
    u[:,:,ax][D<off+.0001]=wall-.002*sgn
    assert (normal(t)*normal(u)).sum(1).min()>.9999
    return u
def collect(t,ax):
    # Extract the two boundary runs of the original middle frame in sequence.
    p={};links=defaultdict(list)
    for f in t:
        for a,b in zip(f,np.roll(f,-1,0)):
            x=tuple(np.delete(a,ax).round(4));y=tuple(np.delete(b,ax).round(4))
            p[x]=a;p[y]=b
            if x in links[y]:links[y].remove(x)
            else:links[x].append(y)
    assert all(len(v)==1 for v in links.values())and len(p)==len(t)+2,(len(links),len(p),len(t),[z for z in links.items()if len(z[1])!=1])
    h=min(k[1]for k in p);a=min(k for k in p if abs(k[1]-h)<.0001)
    seq=[a]
    for j in range(len(p)-1):seq.append(links[seq[-1]][0])
    if abs(seq[1][1]-h)<.0001:seq=[a]+seq[1:][::-1]
    s=np.stack([p[v]for v in seq])
    assert len(seq)==len(set(seq))and abs(seq[len(p)//2-1][1]-h)<.0001
    left,right=s[:len(s)//2],s[len(s)//2:][::-1]
    if len(left)>4:
        assert len(left)==19
        mask=[0,1,3,5,7,9,11,13,15,17,18]
        left,right=left[mask],right[mask]
    return left,right
def colour(t,a,ix):
    q=a.q[ix];lo=q.min((0,1));hi=q.max((0,1))
    assert (hi-lo>.01).all(),(ix[0],lo,hi)
    # Reuse the local stone patch. Leave the 2K masonry sheet and its lighting maps untouched.
    tri=lo+(hi-lo)*np.array([[[0,0],[1,0],[1,1]],[[1,1],[0,1],[0,0]]])
    return np.tile(tri,((len(t)+1)//2,1,1))[:len(t)]
def chevron(t,ax,c):
    wall=round(c);sgn=np.sign(c-wall)
    left,right=collect(t,ax)
    a=left.copy();b=.76*left+.24*right;c0=.55*left+.45*right
    a[:,ax]=c0[:,ax]=wall
    b[:,ax]=wall+sgn*.18
    # Outer and inner faces run in opposite directions.
    faces=[]
    for u,v in [(a,b),(b,c0)]:
        for j in range(len(u)-1):
            faces.extend([[u[j],v[j],v[j+1]],[v[j+1],u[j+1],u[j]]])
    faces.extend([[a[0],c0[0],b[0]],[a[-1],b[-1],c0[-1]]])
    faces=np.array(faces)
    if normal(faces)[0,ax]*sgn<0:faces=faces[:,::-1]
    assert (normal(faces)[:-2,ax]*sgn>0.).all() and (normal(faces)[-2:,2]<-.999).all(),(desc(t),normal(faces)[:-2,ax]*sgn,normal(faces)[-2:,2])
    return faces
def sill(t,ax,c):
    wall=round(c);sgn=np.sign(c-wall);lo,hi=bounds(t)
    # Front and two faces ending on the wall plus the two end caps.
    l,b=lo[2],hi[2];peak=wall+.23*sgn
    pts=[[wall,l],[peak,l+.046],[peak,b-.012],[wall,b]]
    ends=[]
    for v in (lo[1-ax],hi[1-ax]):
        coords=np.array([[x,v,z]for x,z in pts])
        if ax:coords=coords[:,[1,0,2]]
        ends.append(coords)
    u,v=ends
    tri=[]
    for j in range(3):tri.extend([[u[j],v[j],v[j+1]],[v[j+1],u[j+1],u[j]]])
    tri.extend([u[[0,1,2]],u[[2,3,0]],v[[2,1,0]],v[[0,3,2]]])
    tri=np.array(tri)
    if normal(tri)[2,ax]*sgn<0:tri=tri[:,::-1]
    assert normal(tri)[-1,1-ax]>.999 and normal(tri)[0,2]<0
    return tri
def fix(root,n,a):
    out=[reveal(n,a)];hist=Counter()
    orig=mounts(n);dst=mounts(a)
    assert orig.keys()==dst.keys()and len(dst)==1411,(len(dst),len(orig),set(dst)^set(orig))
    for k,i in dst.items():
        tag,ax,c,x,z=k;ix=a.group(i);t=a.tri[ix]
        if a.level==0:
            u=seat(t,ax,c,.02 if tag=='jamb' else .045)
            q=a.q[ix]
        else:
            u=(chevron if tag=='jamb' else sill)(t,ax,c)
            q=colour(u,a,ix)
        hist[tag]+=1
        out.append((ix,u,q,dict(name=tag,group=i,added=len(u)-len(ix))))
    print('stone',hist)
    return out
