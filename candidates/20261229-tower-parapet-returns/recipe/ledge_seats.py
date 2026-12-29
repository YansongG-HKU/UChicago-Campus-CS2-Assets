"""Use a site's own opaque backing to close an open joint behind an unsupported stone surround."""
from geo import *
from vertex_move import relocate
from reveal_study import loose
from building_parts import soup
from collections import Counter,defaultdict
queries=['Penn/SteinbergDietrich','Penn/PennMuseum','Penn/FisherFineArts','Columbia/PupinHall','Columbia/HavemeyerHall','Columbia/JohnJayHall','Columbia/MathematicsHall','Columbia/FayerweatherHall','Columbia/SchermerhornHall','Columbia/DodgeHall','Columbia/KentHall','Columbia/LewisohnHall','Columbia/PhilosophyHall','Columbia/LernerHall']
def tangent(t):
    E=(np.roll(t,1,axis=1)-t).reshape(-1,3)
    H=E[np.abs(E[:,2])<2e-5]
    dot=normal(t)
    axes=dot[np.abs(dot[:,2])<.0001]
    if not len(axes):return
    best=None
    for v in axes:
        v=np.r_[v[:2],0];v/=np.linalg.norm(v)
        u=np.array([v[1],-v[0],0])
        M=np.stack([u,v,[0.,0.,1.]],1)
        x,y,z=np.ptp(t.reshape(-1,3)@M,axis=0)
        if best is None or y<best[0]:best=(y,M,np.array([x,y,z]))
    if best:return best[1:]
def frame(a):
    link,groups=loose(a);g=group(a)
    rows=[];counts=Counter();types=Counter()
    for j,ix in enumerate(groups):
        members=np.unique(g[ix]);found=0;T=a.tri[ix]
        for i in members:
            s=a.groups[i];t=a.tri[s]
            if len(s)>26 or len(s)<6 or abs(np.ptp(t[:,:,2])-.18)>1e-4:continue
            result=tangent(t)
            if result is None:continue
            mat,size=result
            if abs(size[1]-.28)>5e-5 or size[0]<.85:continue
            local=t@mat
            hi=local.max((0,1));lo=local.min((0,1))
            if np.max(np.minimum(np.abs(local-hi),np.abs(local-lo)))>1e-4:continue
            rows.append((j,int(i),members,mat,lo,hi));found+=1
        counts[found]+=1
        if not found:
            lo,hi=bounds(T)
            types[(len(ix),tuple(np.round(hi-lo,2)))]+=1
    return link,groups,rows,counts,types
def origins(rows):
    x,z=np.meshgrid(np.linspace(.0002,.9998,17),np.linspace(.002,.998,7));x=x.ravel();z=z.ravel()
    M=np.stack([i[3]for i in rows]);lo=np.stack([i[4]for i in rows]);hi=np.stack([i[5]for i in rows])
    D=[];Q=[]
    for sign in (1,-1):
        g=np.stack([x,np.full_like(x,.5+sign*.5),z],1)
        xyz=lo[:,None]+g*(hi-lo)[:,None]
        Q.append(xyz@M.transpose(0,2,1))
        D.append(np.broadcast_to(sign*M[:,None,:,1],xyz.shape))
    return np.stack(Q,axis=1),np.stack(D,axis=1)
def check(a,limit=.305):
    link,groups,rows,counts,types=frame(a)
    if not rows:return link,groups,[],(counts,types,Counter(),[])
    body=Mesh(a.p,a.t[link])
    p,n=origins(rows)
    i,s,b=body.cast(p.reshape(-1,3),n.reshape(-1,3))
    sd=s.reshape(p.shape[:-1])
    a0=(body.n[i]*-n.reshape(-1,3)).sum(-1).reshape(sd.shape)
    G=group(a)[link][i].reshape(sd.shape)
    ok=(sd.max(-1)<limit)&(sd.min(-1)>.0008)&(a0.min(-1)>.99999)&((sd.max(-1)-np.minimum(sd.min(-1),1.))<4e-5)
    accept=[];h=Counter();lost=[]
    for ix,r in enumerate(rows):
        use=np.flatnonzero(ok[ix])
        if len(use)!=1:
            w=sd[ix].min(1).argmin();y=sd[ix,w]
            lost.append((r[1],*np.round(np.r_[y.min(),np.median(y),y.max()],4),round(a0[ix,w].min(),4),*np.unique(G[ix,w])[:5]))
            continue
        w=use[0];direction=n[ix,w,0];distance=float(np.median(sd[ix,w]));h[round(distance,4)]+=1
        accept.append((*r,direction,distance))
    return link,groups,accept,(counts,types,h,lost)
def run(d,k,l):
    a=asset(d,k,l);_,gs,A,(counts,t,h,lost)=check(a)
    print(k,l,len(gs),len(A),dict(counts),dict(h),'left',len(lost),lost[:2],str(t.most_common(1))[:108],flush=True)
if __name__=='__main__':
    for k in sys.argv[2:] or queries:
        for l in [1,0]:run(P(sys.argv[1]),k,l)
