"""Join adjacent vertical limestone courses with a common material and texel density."""
from reg_fit import *
from scipy.spatial import cKDTree
def merge(t,q):
    n=normal(t)
    h=np.ptp(t[:,:,2],1);w=np.linalg.norm(np.ptp(t[:,:,:2],1),axis=1)
    tex=np.ptp(q,1);ll=q.min(1)
    selection=(np.abs(h-1.)>.0001)&(h>.08)&(h<6.)&(abs(n[:,2])<.0001)&(abs(tex[:,0]-w*.0615)<.000005)&(abs(tex[:,1]-h*.0615)<.000005)&(abs(ll-.004).max(1)<.000001)
    ids=np.flatnonzero(selection)
    # Both halves must share the same diagonal and UV axes. A mesh cut
    # spanning a doorway, UV break or fold isn't eligible.
    m=t[ids];key=np.round(np.c_[m.min(1),m.max(1),n[ids]],5)
    _,label,count=np.unique(key,axis=0,return_inverse=True,return_counts=True)
    ind=np.argsort(label,kind='stable');G=ids[ind[np.cumsum(count)[count==2,None]-[2,1]]]
    a=t[G].reshape(-1,6,3);u=q[G].reshape(-1,6,2)
    box=(u>u.mean(1)[:,None,:]).astype(int)
    station=box[:,:,1]*2+box[:,:,0]
    J=np.argmax(station[:,:,None]==np.arange(4),axis=1)
    p=a[np.arange(len(J))[:,None],J]
    use=(np.sort(station,axis=1)[:,[0,1,2,5]]==[0,0,1,3]).all(1)|(np.sort(station,axis=1)[:,[0,1,3,5]]==[0,1,2,3]).all(1)
    use&=(np.max(abs(p[:,[0,1],:2]-p[:,[2,3],:2]),(1,2))<.00003)&((p[:,2,2]-p[:,0,2])>.01)
    use&=(np.min((normal(p[:,[0,1,3]])*n[G[:,0]]).sum(1).reshape(-1,1),1)>.999999)
    use&=np.all(np.any(station[:,:,None]==np.arange(4),axis=1),axis=1)
    p=p[use];G=G[use]
    flat=p.reshape(-1,12);d1=flat[:,:6];d2=flat[:,6:]
    distance,j=cKDTree(d1).query(d2)
    edge=distance<.00008
    after={i:int(j[i])for i in np.flatnonzero(edge)}
    out=[];charts=[];count=Counter();remove=[];drift=[];maximum=0.
    for root in sorted(set(range(len(p)))-set(after.values())):
        i=root
        while True:
            seq=[i]
            while i in after and p[after[i],2,2]-p[seq[0],0,2]<7.99:
                i=after[i];seq.append(i)
            if len(seq)>1:
                start=seq[0];last=seq[-1]
                v=np.vstack([p[start,:2],p[last,2:]])
                full=v[[[0,1,3],[0,3,2]]]
                g=G[seq].ravel()
                oo=(normal(full)@n[g].T)
                wall=p[seq];axis=v[1,:2]-v[0,:2]
                W=np.linalg.norm(axis);H=v[2,2]-v[0,2]
                data=(wall[:,:,2]-v[0,2])/H
                target=(1.-data[:,:,None])*v[[0,1,0,1],:2]+data[:,:,None]*v[[2,3,2,3],:2]
                error=float(np.max(np.linalg.norm(wall[:,:,:2]-target,axis=2)))
                if error<.000015 and oo.min()>.99999995:
                    r=.004+.0615*np.array([[0.,0.],[W,0.],[0.,H],[W,H]])[[[0,1,3],[0,3,2]]]
                    assert r.max()<.496 and H>.2
                    charts.append(r);out.append(full);remove.extend(g);count[len(seq)]+=1
                    drift.append(error);maximum=max(maximum,H)
            if i not in after:break
            i=after[i]
    f=np.flatnonzero(~np.isin(np.arange(len(t)),remove))
    note=dict(sequences=dict(count),merged=len(remove),new=2*len(out),net=2*len(out)-len(remove),max_xy_error_m=max(drift),max_join_height=maximum)
    return np.vstack([t[f],*out]),np.vstack([q[f],*charts]),f,note
