from visibility import *
def directions(n=48,angles=(-40,-22,-10,-5,-1,-.1,.1,1,5,10,22,40,65,85)):
    return np.array([[np.sin(a)*np.cos(e),-np.cos(a)*np.cos(e),np.sin(e)]for e in np.deg2rad(angles) for a in np.arange(n)*(np.pi*2/n)+.013])
def exposure(a,ix,n=6,num=24,drop=set()):
    if not len(ix):return [],[]
    obs=a if not drop else Mesh(a.p,np.delete(a.t,list(drop),axis=0))
    w=Wgrid(n);p=(w@a.tri[ix]).reshape(-1,3);fn=np.repeat(a.n[ix],len(w),axis=0)
    front=np.zeros(len(ix),int);back=front.copy()
    for d in directions(num):
        live=(p[:,2]>.01)&(abs(fn@d)>1e-5)
        u=p[live];it=np.nonzero(live)[0]
        if not len(it):continue
        j,ds,_=obs.cast(u+.0002*d,np.broadcast_to(d,u.shape))
        win=(j<0)
        ii=it[win];positive=(fn[ii]@d)>0
        np.add.at(front,ii[positive]//len(w),1);np.add.at(back,ii[~positive]//len(w),1)
    return front,back
def scan2(d,k):
    p=d/'visibility'/(k+'.json')
    m=readmesh(d,k,2);g=group(m)
    ix=np.array(j(p)['retire']);a,b=exposure(m,ix)
    i=ix[(np.maximum(a,b)==0)&(m.tri[ix,:,2].min(1)>.01)]
    j0=ix[(a==0)&(m.tri[ix,:,2].min(1)>.01)]
    print(k,len(ix),len(j0),len(i),'unseen from both sides',i[:30],flush=True)
    savej(d/'street'/(k+'.json'),dict(test=ix.tolist(),front=a.tolist(),back=b.tolist(),front_only=j0.tolist(),both=i.tolist()))
if __name__=='__main__':
 d=P(sys.argv[1])
 for k in sys.argv[2:]:scan2(d,key(k))
