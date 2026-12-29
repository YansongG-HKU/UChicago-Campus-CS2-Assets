from geo import *
from surface import tangent_basis
from precision import orient
from vertex_move import pierce
K=key('HenryCrownFieldHouse')
def finish(src,out,l):
 m=asset(src,K,l);p=m.tri
 retired=[];replaced=[];mapped=[];groups=[];labels=[]
 evidence=[]
 for ax,d in [(0,56.085),(1,25.145)]:
    lx=np.abs(p[:,:,ax]);w=lx.max(1)-lx.min(1);o=abs(lx.max(1)-d)<.00004
    q=np.flatnonzero(o&((abs(w-.38)<.00004)|(abs(w-.7)<.00004)))
    sides=np.delete(p[q],ax,axis=2)
    lookup=defaultdict(list)
    for i,r in zip(q,sides):
       code=(int(np.sign(p[i,0,ax])),tuple(r.min(0).round(4)),tuple(r.max(0).round(4)))
       lookup[code].append(i)
    groups=[v for v in lookup.values()if len(v)==4 and np.ptp(w[v])>.3 and np.min(normal(p[v])@normal(p[v]).T)>.99999]
    assert len(groups)==[[816,1536],[448,848]][l][ax]
    z=np.array(groups)
    short=z[w[z]<.5].reshape(-1,2)
    long=z[w[z]>.5].reshape(-1,2)
    assert (w[short]<.5).all()and (w[long]>.5).all()
    # Match projected quadrilaterals, including both endpoints of every sloped arch segment.
    def corners(ids):
        pts=p[ids]
        out=abs(abs(pts[:,:,:,ax])-d)<.00004
        assert np.all(out.sum((1,2))==3)
        return pts[out].reshape(-1,3,3),pts[~out].reshape(-1,3,3)
    so,si=corners(short);ao,ai=corners(long)
    for point in [so,si,ai]:
        distances=np.linalg.norm(np.delete(point,ax,axis=2)[:,:,None]-np.delete(ao,ax,axis=2)[:,None],axis=3)
        assert max(distances.min(1).max(),distances.min(2).max())<.00002
    dist=np.linalg.norm(np.delete(ao,ax,axis=2)[:,:,None]-np.delete(si,ax,axis=2)[:,None],axis=3)
    idx=long.ravel();new=p[idx].copy()
    outsel=abs(abs(new[:,:,ax])-d)<.00004
    new[outsel]=si[np.arange(len(si))[:,None],dist.argmin(2)].reshape(-1,3)
    change=new-p[idx]
    frac=(np.linalg.norm(change,axis=2).max(1)/w[idx])
    assert abs(frac-.38/.70).max()<.0001
    # Affinely interpolate UV along depth. No new swatches or procedural colour.
    A=p[idx,1:]-p[idx,:1];uv=m.q[idx]
    M=np.linalg.pinv(A)@(uv[:,1:]-uv[:,:1])
    result=uv+change@M
    assert (np.sum(normal(new)*normal(p[idx]),axis=1)>.999999).all()
    assert (orient(uv)*orient(result)>0).all()
    def area(t):
        return np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)*.5
    before=area(p[idx]);after=area(new)
    overlap=area(p[short.ravel()]);gap=np.abs((before-after-overlap).reshape(-1,2).sum(1))
    assert gap.max()<.000015
    evidence.append(dict(axis=ax,count=len(groups),deleted_overlap=float((before-after).sum()),max_union_error=float(gap.max()),pairs=np.c_[short,long].tolist()))
    retired.append(idx);replaced.append(new);mapped.append(np.clip(result,0,1));labels.extend([ax]*len(new))
 bad=np.concatenate(retired);t=np.concatenate(replaced);u=np.concatenate(mapped)
 assert len(bad)==len(set(bad.tolist()))
 assert min(abs(orient(u.astype('f2').astype('f8'))))>2e-9
 w=readmesh(src,K,l,'_Win')
 rec=m.write(out/'edits',bad,t,u,m.n[bad],labels)
 savej(out/'records'/(K+f'-{l}.json'),dict(groups=evidence,export=rec,old_window_edges=pierce(p,w),new_window_edges=pierce(np.r_[np.delete(p,bad,axis=0),t],w)))
 print(l,len(bad),sum(e['deleted_overlap']for e in evidence),rec,flush=True)
if __name__=='__main__':
 for l in (1,0):finish(P(sys.argv[1]),P(sys.argv[2]),l)
