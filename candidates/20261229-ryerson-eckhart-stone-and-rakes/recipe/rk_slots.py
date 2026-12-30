from rek_belts import *
def slots(a):
 r=[];n=normal(a.tri)
 for i,s in a.groups.items():
    if len(s)!=2:continue
    lo,hi=bounds(a.tri[s]);x=(hi+lo)/2-[4.8,-20.134,0.]
    if abs(hi[2]-lo[2]-1.5)<.0001 and abs(n[i]@x-1.355)<.00005:
        assert np.max(abs(a.q[s]-[.125,.875]))<.125
        r.append(s)
 return sorted(r,key=lambda s:int(min(s)))
def inspect(a):
 q=slots(a)
 _,seq=bodies(a)
 t=a.tri;w=soup(np.delete(t,np.concatenate(q),axis=0))
 for s in q:
    k=normal(t[s])[0]
    u=np.linspace(-.169,.169,21);v=np.linspace(-.749,.749,21)
    u,v=[p.ravel()for p in np.meshgrid(u,v)]
    m=t[s].mean((0,1))
    p=m+u[:,None]*np.cross([0.,0.,1.],k)+v[:,None]*[0,0,1.]
    i,h,_=w.cast(p,np.broadcast_to(-k,p.shape))
    j,H,_=w.cast(p,np.broadcast_to(k,p.shape))
    if s[0] in seq and (abs(h-.04309)<.0002).all():continue
    print(s[0],s[0]in seq,m.round(3),Counter(h.round(4).tolist()).most_common(3),'blocked',int(np.sum((H<.6)&(j>=0))))
if __name__=='__main__':inspect(asset(P('v152'),R,0))
