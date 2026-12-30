"""Separate corners on faces with different hard normals, keeping points and face order exact."""
from geo import *
def sharp(out,k):
    path=out/'geo'/(k+'.npz')
    with np.load(path)as a:p,t,names=(a[x]for x in ('p','t','names'))
    tri=p[t]
    direction=normal(tri)
    ids=np.c_[t.ravel(),np.repeat(np.round(direction,5),3,axis=0)]
    _,ii,w=np.unique(ids,axis=0,return_index=True,return_inverse=True)
    q=tri.reshape(-1,3)[ii];f=w.reshape(-1,3)
    assert np.array_equal(q[f],tri)
    np.savez(path,p=q,t=f,names=names)
    print('hard edge stations',len(p),len(q),flush=True)
