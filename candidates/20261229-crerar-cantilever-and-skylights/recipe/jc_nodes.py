"""Match stations along the E and W wall runs, preventing single-precision T-junctions."""
from collections import defaultdict,Counter
import numpy as np
from precision import orient
from surface import normal
def node(tri,uv,owner,pillar=False):
    if pillar:tri=tri[:,:,[0,2,1]]
    found=defaultdict(list)
    X=np.rint(tri*1.e4).astype('i8');N=normal(tri)
    for face in np.flatnonzero(abs(N[:,0])>.999999):
        for i in range(3):
            p=X[face,i];q=X[face,(i+1)%3]
            if p[2]!=q[2]or p[1]==q[1]:continue
            if pillar and (p[0]!=188976 or p[2] not in (-249250,-170750)):continue
            found[p[0],p[2],int(np.sign(N[face,0]))].append((min(p[1],q[1]),max(p[1],q[1]),int(face),i,p[1]<q[1]))
    change={};omitted=Counter()
    for rows in found.values():
        if len(rows)==1:continue
        for x,X1,f,i,forward in rows:
            cuts=sorted({z for a,b,k,j,v in rows if forward!=v for z in (a,b) if x<z<X1})
            if not cuts:continue
            assert f not in change
            j=(i+1)%3
            idx=(i+2)%3
            p=tri[f,i];q=tri[f,j]
            fractions=(np.array([x]+cuts+[X1])-x)/(X1-x)
            if not forward:fractions=1.-fractions[::-1]
            def fan(A):
                s=A[f,i]+(A[f,j]-A[f,i])*fractions[:,None]
                return np.stack([s[:-1],s[1:],np.broadcast_to(A[f,idx],s[1:].shape)],axis=1)
            t=fan(tri);u=fan(uv)
            risk=orient(u.astype('f2').astype('f8'))
            if (abs(risk)<2.e-9).any() or (risk*orient(u)<=0).any():
                # Move only the intermediate UV stop by at most one FP16 step.
                along=np.argmax(abs(uv[f,i]-uv[f,j]))
                for y in np.flatnonzero((abs(risk)<2.e-9)|(risk*orient(u)<=0)):
                    assert y==0 or y==len(u)-1
                    m=1 if not y else y
                    start=u[m-1,1,along]
                    edge=u[0,0,along] if not y else u[-1,1,along]
                    end=u[-1,1,along] if not y else u[0,0,along]
                    adjusted=float(np.nextafter(np.float16(edge),np.float16(end)))
                    assert abs(adjusted-start)<.000125
                    u[m-1,1,along]=u[m,0,along]=adjusted
                    omitted[int(owner[f])]+=1
                assert (orient(u.astype('f2').astype('f8'))*orient(u)>0).all()
            change[f]=(t,u)
    ids=np.ones(len(tri),bool)
    ids[list(change)]=False
    t=np.vstack([tri[ids]]+[s[0]for s in change.values()])
    q=np.vstack([uv[ids]]+[s[1]for s in change.values()])
    o=np.concatenate([owner[ids]]+[np.full(len(s[0]),owner[f])for f,s in change.items()])
    if pillar:t=t[:,:,[0,2,1]]
    return t,q,o,dict(affected=len(change),added=len(t)-len(tri),fp16_fraction_adjustments=sum(omitted.values()))
