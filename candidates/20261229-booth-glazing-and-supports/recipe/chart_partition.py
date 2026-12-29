"""Treat adjacent coplanar, UV-affine triangles as single paint surfaces before resolving overlap."""
from planar_owner import *
import planar_owner as simple
import itertools
from types import SimpleNamespace
def group_charts(a,ix,xy,ax):
    # A common edge is necessary. Neither coincident plates nor a hard material split may be joined.
    edges=defaultdict(list);p=a.tri[ix]
    for i,t in enumerate(p):
        for v in range(3):
            edges[tuple(sorted((tuple(t[v]),tuple(t[(v+1)%3]))))].append(i)
    normals=normal(p);groups=[[i]for i in range(len(ix))]
    def matrix(i):
        u=a.q[ix[i]]
        e=np.linalg.inv(xy[i,1:]-xy[i,0])
        J=e@(u[1:]-u[0])
        return J,u[0]-xy[i,0]@J
    transforms=[matrix(i)for i in range(len(ix))]
    for edge,ids in edges.items():
        if len(ids)!=2:continue
        g,h=map(lambda x:groups[x],ids)
        if g is h or len(g)+len(h)>16:continue
        seq=g+h;j=seq[0]
        if np.min(normals[seq]@normals[j])<.999999999:continue
        if np.min(a.n[ix[seq]]@normals[j])<.999995:continue
        A,b=transforms[j];err=np.max(abs((xy[seq]@A+b)-a.q[ix[seq]]))
        if err>0.0000055:continue
        raw=sh.polygons(xy[seq]);body=sh.union_all(raw)
        if body.geom_type!='Polygon' or sum(sh.area(raw))-body.area>1e-9:continue
        for i in seq:groups[i]=seq
    unique=[];done=set()
    for group in groups:
        u=tuple(sorted(group))
        if u in done:continue
        done.add(u)
        polys=sh.polygons(xy[group])
        part=sh.union_all(polys)
        i=group[0];A,b=transforms[i];err=float(np.max(abs(xy[group]@A+b-a.q[ix[group]])))
        unique.append(SimpleNamespace(ind=ix[group],xy=xy[i],shape=part,tri=p[i],n=a.n[ix[i]],normal=normals[i],
           uv_a=A,uv_b=b,err=err,area=part.area,uv_center=a.q[ix[group]].mean((0,1)),
           depth=float(np.ptp(p[group],axis=(0,1)).max()),index=int(ix[i]),density=abs(np.linalg.det(A))))
    return unique
def cropped(c,poly,ax):
    # The clipped polygon may have holes. No vertex simplification or area-based hole removal.
    pieces=sh.get_parts(sh.constrained_delaunay_triangles(poly))
    guard(len(pieces)>0 and abs(float(sh.area(pieces).sum()-sh.area(poly)))<1e-8,'tessellate')
    pr=sh.get_coordinates(pieces).reshape(-1,4,2)[:,:3]
    w=bary(np.broadcast_to(c.xy,(len(pr)*3,3,2)),pr.reshape(-1,2)).reshape(-1,3,3)
    t=w@c.tri
    t[:,:,np.arange(3)!=ax]=pr
    x=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);h=x@c.normal
    guard(np.min(abs(h))>1e-8,'microface')
    r=h<0;t[r]=t[r,::-1];w[r]=w[r,::-1];pr[r]=pr[r,::-1]
    u=pr@c.uv_a+c.uv_b
    guard(u.min()>-3e-8 and u.max()<1.+3e-8,'UV domain')
    u=np.clip(u,0.,1.);f=orient(u.astype('f4').astype('f8'));g=orient(u.astype('f2').astype('f8'))
    guard(np.all((f*g>0)&(abs(f)>2e-9)&(abs(g)>2e-9)),'UV precision')
    if len(c.ind)==1:n=unit(w@c.n)
    else:n=flat(t)
    for part in (t,t.astype('f4').astype('f8')):
        heights=np.linalg.norm(np.cross(part[:,1]-part[:,0],part[:,2]-part[:,0]),axis=-1)
        lengths=np.linalg.norm(np.roll(part,1,axis=1)-part,axis=-1)
        guard(lengths.min()>1.2e-5 and np.min(heights/lengths.max(1))>1e-5,'sliver')
        guard(np.min((normal(part)[:,None]*n).sum(2))>.02,'normal')
    return t,u,n
def order(parts,perm,ax):
    result=[];keep=[];removed=[];mask=[];cost=0.;replaced=[];ownership=[];error=0.
    for i in perm:
        c=parts[i];a=c.shape
        overlap=[b for b in mask if sh.intersects(a,b)]
        mask.append(a)
        if not overlap:keep.append(a);continue
        p=sh.difference(a,sh.union_all(overlap))
        if p.area>=a.area-1e-12:keep.append(a);continue
        removed.extend(map(int,c.ind))
        cost+=float(p.area)
        if sh.is_empty(p):continue
        xyz,u,n=cropped(c,p,ax)
        result.append((c.index,xyz,u,n))
        keep.extend(sh.polygons(np.delete(xyz,ax,axis=2)))
        error=max(error,c.err)
        ownership.append(dict(affine=c.ind.tolist(),source=c.index))
    guard(removed and len(keep),'unchanged')
    before=sh.union_all(mask);after=sh.union_all(keep)
    loss=float(sh.area(sh.symmetric_difference(before,after)))
    residual=max(0.,float(sum(sh.area(keep))-sh.area(after)))
    guard(max(loss,residual)<min(1e-7,1e-8*(1+before.area)),'coverage')
    return dict(remove=removed,result=result,loss=loss,projected=before.area,redundant=float(sum(sh.area(mask))-before.area),
         residual=residual,delta=int(sum(len(x[1])for x in result)-len(removed)),cost=cost,affine=ownership,max_uv_fit=error)
def merged(a,ix,options=None):
    guard(len(ix)<=384,'dense')
    t=a.tri[ix];n=normal(t);ax=int(abs(n[0]).argmax())
    guard(np.min(n@n[0])>1-1e-8,'orientation')
    slab=float(abs((t-t[0,:1])@n[0]).max())
    guard(slab<.0000301,'depth')
    xy=np.delete(t,ax,axis=2)
    parts=group_charts(a,ix,xy,ax)
    if len(parts)==len(ix):raise Reject('no affine pairs')
    keys=[lambda c:-c.area,lambda c:c.area,lambda c:c.index,lambda c:-c.index,lambda c:-c.density]
    kent=a.k=='Chicago/KentChemicalLaboratory'
    if kent:keys.insert(0,lambda c:(c.uv_center[1]<.50,c.index))
    seen=set();ranked=[];last=Reject('no valid order')
    for i,fn in enumerate(keys):
        perm=tuple(sorted(range(len(parts)),key=lambda k:fn(parts[k])))
        if perm in seen:continue
        seen.add(perm)
        try:ans=order(parts,perm,ax)
        except (Reject,sh.errors.GEOSException)as e:last=e;continue
        ans.update(slab_m=slab,axis=ax,ids=ix.tolist(),order=[parts[a0].index for a0 in perm])
        if kent and not i and ans['delta']<=0:return ans
        ranked.append(ans)
        if ans['delta']<=-len(ix)+1:break
    if not ranked:raise Reject(str(last))
    return min(ranked,key=lambda r:(r['delta'],len(r['remove']),r['cost']))
basic=simple.partition
def choose(a,ix,options=None):
    try:return merged(a,ix,options)
    except (Reject,sh.errors.GEOSException):return basic(a,ix,options)
def refine(d,k,l,out,cap=None,threshold=1e-6):
    original=simple.partition
    try:
        simple.partition=choose
        return simple.resolve(d,k,l,out,cap,threshold=threshold)
    finally:simple.partition=original
if __name__=='__main__':
    d,out=map(P,sys.argv[1:3])
    for k0 in sys.argv[3:]:
        for l in (1,0):refine(d,key(k0),l,out)
