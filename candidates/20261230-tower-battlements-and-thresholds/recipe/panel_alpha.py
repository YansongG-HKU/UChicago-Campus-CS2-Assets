from geo import *
from masked_views import texture_a,cast
from scipy.ndimage import map_coordinates
def alpha(d,k,l,A=None):
    if A is None:A=texture_a(d,k,l)
    a=readmesh(d,k,l)
    # low discrepancy sampling of the UV interior
    u=np.random.default_rng(172).random((2,512));s=np.sqrt(u[0])
    b=np.c_[1-s,s*(1-u[1]),s*u[1]]
    ix=np.arange(len(a.t));out=np.empty(len(ix))
    for i in range(0,len(ix),1024):
        f=ix[i:i+1024];x,y=(b@a.uv[f]).transpose(2,0,1)
        valid=map_coordinates(A.astype('f4'),[(1.-y)*A.shape[0]-.5,x*A.shape[1]-.5],order=1,mode='grid-wrap')>127.5
        out[f]=valid.mean(1)
    return a,out
def report(d,k,l=2):
    A=texture_a(d,k,l)
    if A is None:return
    a,rate=alpha(d,k,l,A);g=group(a);active=np.flatnonzero(rate<.99);cost=(1.-rate)*a.area
    print(k,l,len(active),'alphaArea',round(float(cost.sum()),3),'full',int((rate<.01).sum()),'under',round(float(cost[a.tri[:,:,2].max(1)<.1].sum()),3))
    for s in sorted(set(g[active]),key=lambda s:-cost[a.groups[s]].sum())[:4]:
        t=a.groups[s];f=t[rate[t]<.99]
        print(' ',s,len(f),len(t),round(float(cost[f].sum()),3),desc(a.tri[f]),np.round(sorted(rate[f])[:6],3))
if __name__=='__main__':
 for k in sys.argv[2:]:report(P(sys.argv[1]),key(k))
