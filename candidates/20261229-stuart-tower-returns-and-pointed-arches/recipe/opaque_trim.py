"""Subtract same-facing opaque coverage using the existing local planes of two components."""
from geo import *
from surface import Asset
from plane_clip import triangulate,chart,sign_ok
import shapely as sh
def regions(t,N=None,dig=5):
    if N is None:N=normal(t)
    direction=N.round(5)
    d=(direction*t[:,0]).sum(1)
    key=np.c_[direction,d.round(dig)]
    K,idx,cnt=np.unique(key,axis=0,return_inverse=True,return_counts=True)
    idx=idx.ravel();order=np.argsort(idx,kind='stable');end=np.cumsum(cnt)
    for j in np.flatnonzero(cnt>1):
        ids=order[end[j]-cnt[j]:end[j]]
        yield K[j],ids
def same(m,ignore=(),permitted=None,threshold=1.e-6):
    g=np.empty(len(m.t),int);t=m.tri;n=normal(t)
    omit=np.zeros(len(t),bool);omit[np.array(list(ignore),int)]=True
    for i,v in m.groups.items():g[v]=i
    new=[];uv=[];norms=[];parts=[];rm=[];data=[]
    for plane,full in regions(t,n):
        if max(abs(plane[:3]))!=1 or np.sum(abs(plane[:3]))!=1:continue
        ids=full[~omit[full]]
        if len(ids)<2 or len(np.unique(g[ids]))<2:continue
        ax=np.argmax(abs(plane[:3]))
        sub=np.roll(t[ids],2-ax,axis=2)[:,:,:2]
        if plane[ax]<0:sub=sub[:,:,::-1]
        polys=sh.polygons(sub);ia,ib=sh.STRtree(polys).query(polys)
        pairs=(ia<ib)&(g[ids[ia]]!=g[ids[ib]])
        a,b=ia[pairs],ib[pairs]
        if not len(a):continue
        areas=sh.area(sh.intersection(polys[a],polys[b]))
        hits=areas>threshold
        if not hits.any():continue
        def prefer(i):
            part=g[ids[i]]
            return (-len(m.groups[part]),part)
        overlaps=defaultdict(set)
        for i,j in zip(a[hits],b[hits]):
            top,low=sorted((i,j),key=prefer)
            if permitted and not permitted(g[ids[low]],g[ids[top]],plane):continue
            overlaps[low].add(g[ids[top]])
        for r in sorted(overlaps):
            face=ids[r];chart0=sub[r];key=plane.tolist()
            assert np.all((abs(t[face,:,ax]-plane[-1]*plane[ax]))<.000011)
            cutters=polys[np.isin(g[ids],list(overlaps[r]))]
            kept=sh.difference(polys[r],sh.union_all(cutters,grid_size=.00001),grid_size=.00001)
            kept=sh.simplify(kept,.000015,preserve_topology=True)
            q=triangulate(kept)
            orig=polys[r].area;loss=orig-kept.area
            if loss<threshold:continue
            max_uv=0.
            if len(q):
                A=np.c_[chart0,np.ones(3)]
                bary=np.dstack([q,np.ones((len(q),3))])@np.linalg.inv(A)
                newT=bary@t[face];newQ=bary@m.q[face]
                newN=bary@m.n[face]
                if np.min(np.linalg.norm(np.cross(newT[:,1]-newT[:,0],newT[:,2]-newT[:,0]),axis=1))<=1.e-8:continue
                if np.max(np.abs(newQ-.5))>.500009:continue
                if not sign_ok(newQ):
                    # Only the two long stone trim panels admit an affine V correction.
                    # Leave every unrelated chart in place.
                    if len(m.groups[g[face]])!=60:continue
                    from plane_clip import resolve_u
                    shifted,max_uv=resolve_u(newQ[:,:,::-1]);newQ=shifted[:,:,::-1]
                    assert max_uv<=.00025 and sign_ok(newQ)

                if np.min(normal(newT)@n[face])<.99999:continue
                new.extend(newT);uv.extend(newQ);norms.extend(newN);parts.extend([int(g[face])]*len(newT))
            data.append(dict(face=int(face),group=int(g[face]),plane=key,cover=list(map(int,sorted(overlaps[r]))),m2=float(loss),before=float(orig),pieces=len(q),max_uv=max_uv))
            rm.append(int(face))
    return rm,np.array(new).reshape(-1,3,3),np.array(uv).reshape(-1,3,2),np.array(norms).reshape(-1,3,3),parts,data
