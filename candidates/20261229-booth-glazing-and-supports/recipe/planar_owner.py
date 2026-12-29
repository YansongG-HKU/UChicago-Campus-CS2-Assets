"""Resolve same-facing overlaps on *opaque* FBX only using planar set differences.
No two-sided or perpendicular joint is booleaned. Every accepted connected component has a union check.
"""
from geo import *
import shapely as sh
from precision import orient
from planeaudit import test
from rays import bary,unit
from surface import topology
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
class Reject(Exception):pass
def guard(ok,why):
    if not ok:raise Reject(why)
def connected(pairs):
    ids,inv=np.unique(pairs,return_inverse=True)
    e=inv.reshape(-1,2);n=len(ids)
    A=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n))
    _,lab=connected_components(A,directed=False)
    seq=np.argsort(lab,kind='stable')
    return np.split(ids[seq],np.flatnonzero(np.diff(lab[seq]))+1)
def try_order(a,ix,ax,xy,shapes,perm):
    result=[];retain=[];remove=[];reservoir=[];cost=0.
    for i in perm:
        old=shapes[i];idx=int(ix[i])
        overlap=[p for p in reservoir if sh.intersects(p,old)]
        reservoir.append(old)
        if not overlap:retain.append(old);continue
        q=sh.difference(old,sh.union_all(overlap))
        if sh.area(q)>=sh.area(old)-2e-12:retain.append(old);continue
        remove.append(idx)
        if sh.is_empty(q):continue
        tp=sh.get_parts(sh.constrained_delaunay_triangles(q))
        tri=sh.get_coordinates(tp).reshape(-1,4,2)[:,:3]
        guard(len(tri)and abs(float(sh.area(tp).sum()-sh.area(q)))<1e-8,'area')
        w=bary(np.broadcast_to(xy[i],(len(tri)*3,3,2)),tri.reshape(-1,2)).reshape(-1,3,3)
        guard(w.min()>-1e-6 and w.max()<1+1e-6,'extrapolation')
        w=np.clip(w,0.,1.);w/=w.sum(2,keepdims=True)
        xyz=w@a.tri[idx]
        guard(np.linalg.norm(np.cross(xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0]),axis=1).min()>1e-10,"fragment")
        reverse=(normal(xyz)@normal(a.tri[[idx]])[0])<0
        w[reverse]=w[reverse,::-1]
        xyz=w@a.tri[idx];uv=w@a.q[idx];nn=unit(w@a.n[idx])
        guard(uv.min()>=0 and uv.max()<=1.,'UV domain')
        u=orient(uv.astype('f4').astype('f8'));v=orient(uv.astype('f2').astype('f8'))
        guard(np.all((u*orient(a.q[[idx]])>0)&(u*v>0)&(abs(u)>2e-9)&(abs(v)>2e-9)),'UV precision')
        for part in (xyz,xyz.astype('f4').astype(float)):
            area2=np.linalg.norm(np.cross(part[:,1]-part[:,0],part[:,2]-part[:,0]),axis=-1)
            lengths=np.linalg.norm(np.roll(part,1,axis=1)-part,axis=-1)
            guard(np.all(area2>1e-8) and lengths.min()>1.2e-5 and np.min(area2/lengths.max(1))>.00001,'sliver')
            guard(np.min((normal(part)[:,None]*nn).sum(2))>.02,'normal')
        retain.extend(sh.polygons(np.delete(xyz,ax,axis=2)))
        result.append((idx,xyz,uv,nn))
        cost+=np.sum(abs(w-np.eye(3)))
    guard(len(remove)>0 and len(retain),'unchanged')
    before=sh.union_all(shapes);after=sh.union_all(retain)
    area=float(sh.area(before))
    gap=float(sh.area(sh.symmetric_difference(before,after)))
    residual=float(sum(sh.area(retain))-sh.area(after))
    guard(max(gap,residual)<min(1e-7,1e-8*(1+area)),'coverage')
    return dict(remove=remove,result=result,loss=gap,projected=area,redundant=float(sum(sh.area(shapes))-area),residual=residual,
            delta=int(sum(len(x[1])for x in result)-len(remove)),cost=cost)
def partition(a,ix,options=None):
    guard(len(ix)<=256,'dense')
    faces=a.tri[ix];normals=normal(faces);ax=int(abs(normals[0]).argmax())
    guard(np.min(normals@normals[0])>1.-1.e-8,'orientation')
    distance=abs((faces-faces[0,:1])@normals[0])
    guard(distance.max()<.0000301,'depth')
    xy=np.delete(faces,ax,axis=2)
    shapes=sh.polygons(xy);areas=sh.area(shapes)
    code=np.argsort(-areas,kind='stable')
    seen=set();ranked=[];last=None
    perms=[code,code[::-1],np.arange(len(ix)),np.arange(len(ix)-1,-1,-1)]
    if len(ix)<6:
        for i in range(1,len(ix)):perms.append(np.roll(code,i))
    for perm in perms:
        sig=tuple(perm.tolist())
        if sig in seen:continue
        seen.add(sig)
        try:
            ans=try_order(a,ix,ax,xy,shapes,perm)
        except (Reject,sh.errors.GEOSException)as e:last=e;continue
        ranked.append(ans)
        if ans['delta']<=-len(ix)+1:break
    if not ranked:raise Reject(str(last))
    ans=min(ranked,key=lambda r:(r['delta'],len(r['remove']),r['cost']))
    ans['ids']=ix.tolist();ans['axis']=ax;ans['slab_m']=float(distance.max())
    return ans
def resolve(d,k,l,out,cap=None,guarded=None,threshold=1e-6):
    a=asset(d,k,l);p=d/'planes'/(k+str(l)+'.json')
    if p.is_file():z=j(p)
    else:z=test(readmesh(d,k,l))
    pairs=np.array([[x,y]for v,x,y in z['same']['pairs']if v>threshold and (not guarded or (x not in guarded and y not in guarded))],int)
    if not len(pairs):return None
    groups=connected(pairs);ok=[];skip=[]
    for g in groups:
        try:ok.append(partition(a,g))
        except Reject as e:skip.append([g.tolist(),str(e)])
    good=sorted(ok,key=lambda r:(r['delta'],-r['redundant']))
    plans=[];proj=0
    for x in good:
        if cap is not None and len(a.t)+proj+x['delta']>cap:skip.append([x['ids'],'budget']);continue
        proj+=x['delta'];plans.append(x)
    print(k,l,len(pairs),'accepted',len(plans),'of',len(groups),Counter(v for g,v in skip),'net',proj,flush=True)
    if not plans:return None
    retired=[];children=[];samples=[];smoothing=[];labels=[];offset=len(a.t)+proj-sum(len(q[1])for x in plans for q in x['result'])
    for x in plans:
        retired.extend(x['remove']);x['children']=[]
        for idx,t,u,n in x.pop('result'):
            children.append(t);samples.append(u);smoothing.append(n)
            labels.extend([0]*len(t))
            x['children'].append([idx,offset,offset+len(t)]);offset+=len(t)
        x.pop('cost')
    assert offset==len(a.t)+proj
    edited=a.write(out/'edits',retired,*([np.vstack(z)for z in [children,samples,smoothing]]if children else [[],[],[]]),labels,eps=1e-9)
    assert edited['after']==len(a.t)+proj
    report=dict(export=edited,rejected=skip,accepted=plans,scope='same normal and opaque body only',prior_same_pairs=len(pairs),
        max_union_error=max(x['loss']for x in plans),summed_union_error=sum(x['loss']for x in plans),
        projected_removed=sum(x['redundant']for x in plans))
    savej(out/'records'/(k+f'-{l}.json'),report)
    return report
if __name__=='__main__':
    d,out=map(P,sys.argv[1:3])
    for k0 in sys.argv[3:]:
        k=key(k0)
        for level in (1,0):resolve(d,k,level,out)
