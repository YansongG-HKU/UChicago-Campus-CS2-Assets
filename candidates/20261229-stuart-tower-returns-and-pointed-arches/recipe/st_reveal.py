"""Check the actual boundary of a window in the aperture plane, even when there is no opaque rear wall."""
from geo import *
def perimeter(m,w,n=19):
    edge=np.stack([w.t,np.roll(w.t,-1,axis=1)],axis=2).reshape(-1,2)
    # In this source each opening is planar. Count the shared diagonals only once.
    _,v=np.unique(w.p.round(4),axis=0,return_inverse=True)
    _,seq,count=np.unique(np.sort(v.ravel()[edge],axis=1),axis=0,return_counts=True,return_inverse=True)
    use=count[seq.ravel()]==1
    x,y=w.p[edge[use]].transpose(1,0,2)
    f=np.flatnonzero(use)//3
    labels=group(w)[f]
    d=np.cross(y-x,w.n[f]);d=d/np.linalg.norm(d,axis=1)[:,None]
    q=(np.arange(n)+.5)/n
    p=(x[:,None,:]+(y-x)[:,None,:]*q[None,:,None]).reshape(-1,3)
    u=np.repeat(d,n,0)
    i,h,_=m.cast(p-u*.004,u);delta=h-.004
    z=np.repeat(labels,n)
    parts=[]
    for g in np.unique(z):
        sel=z==g;good=sel&np.isfinite(delta)&(abs(delta)<.001)
        parts.append(dict(index=int(g),edges=int(sel.sum())//n,face_count=len(w.groups[g]),points=int(sel.sum()),
            under_mm=int(good.sum()),over20mm=int((sel&(abs(delta)>.0201)).sum()),miss=int((sel&(i<0)).sum())))
    a=delta[np.isfinite(delta)]
    return dict(points=len(p),panels=len(parts),under_mm=int((abs(delta)<.001).sum()),
        over_20mm=int((abs(delta)>.0201).sum()),no_hit=int((i<0).sum()),negative=int((delta<-.001).sum()),
        first_mm=np.round(np.percentile(a,[0,5,50,95,100])*1000.,6).tolist(),measurements=parts)
if __name__=='__main__':
 for d in sys.argv[1:]:
    for l in range(2):
        r=perimeter(readmesh(d,'StuartHall',l),readmesh(d,'StuartHall',l,'_Win'))
        print(d,l,{k:v for k,v in r.items()if k!='measurements'},[q['index']for q in r['measurements']if q['over20mm']][:14])
