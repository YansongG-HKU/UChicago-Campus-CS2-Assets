"""Compare the taper in front of each stepped buttress to the same probe in the imported reference."""
from geo import *
def elevations(a,b,offset=8.27):
    detail={};errs=[]
    for i,(x,y,sign)in enumerate(((-9.95,23,-1),(-.05,23,-1),(-10.105,offset,1),(.105,offset,1),(-19.,-23.,1),(19.,-23.,1))):
        tall=i<4
        z=np.r_[np.linspace(4.17,28.51,134),np.linspace(28.72,42.56,101),np.linspace(42.62,42.718,6)]if tall else np.r_[np.linspace(4.17,7.21,61),np.linspace(7.39,10.77,67),np.linspace(10.825,10.92,4)]
        X,Z=np.meshgrid(np.linspace(x-.048,x+.048,9),z)
        p=np.c_[X.ravel(),np.full(X.size,y),Z.ravel()]
        actual=[]
        for m in (a,b):
            j,h,_=m.cast(p,np.broadcast_to([0.,sign,0.],p.shape))
            actual.append(np.where(j>=0,h,np.nan))
        ok=np.isfinite(actual).all(0)
        e=np.abs(actual[0][ok]-actual[1][ok])
        detail[str(i)]=dict(axis=[x,y,sign],probes=len(p),no_pair=int((~ok).sum()),
                       mean_m=round(float(e.mean()),7),max_m=round(float(e.max()),7))
        errs.extend(e)
    e=np.array(errs)
    return dict(buttresses=detail,matched=len(e),mean_m=round(float(e.mean()),7),max_m=round(float(e.max()),7))
