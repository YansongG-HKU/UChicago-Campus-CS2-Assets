"""Project only shallow architectural relief from the same asset at LOD1, normal to the facade."""
import numpy as np,sys
def relief(stem,x,n,mid):
    X,Y,Z=x.T
    ax,ay,az=n.T
    if 'PhilosophyHall' in stem:
        pick=(Z>1.0)&(Z<26.81)&((abs(ax)>.997)&(abs(X)<22.85)|(abs(ay)>.997)&(Y>-4.28))
        radius=.89
        # Include the raking cornice where the original building is stepped.
        pick|=(Z>26.)&(Z<26.8)&(az<0.)
    elif 'PupinHall' in stem:
        if '--pupin' in sys.argv:
            from pupin_atlas import projection
            return projection(x,n,mid)
        pick=(Z>52.701)&(abs(X)<7.751)&(Y<1.751)&(Y>-3.751)&(az>-.001)
        radius=.51
    elif 'KentHall' in stem:
        pick=(Z>.85)&(Z<23.6)&((abs(ax)>.997)&(abs(X)>7.)|(abs(ay)>.997)&(Y>-6.1))
        radius=.76
    else:raise KeyError(stem)
    ids=np.flatnonzero(pick)
    normals=n[ids].copy()
    if 'PhilosophyHall' in stem:
        normals[:,2]=0.;normals/=np.linalg.norm(normals,axis=1,keepdims=True).clip(1.e-8)
    hit,d,b=mid.cast(x[ids]+normals*radius,-normals)
    cos=(mid.n[hit]*normals).sum(1)
    take=(hit>=0)&(d<=radius+.23)&(cos>.28)
    return ids[take],hit[take],b[take],abs(d[take]-radius),dict(
        targets=len(ids),source_hits=int(take.sum()),max_offset=radius,
        raised_gt_2cm=int(((d<radius-.02)&take).sum()))
