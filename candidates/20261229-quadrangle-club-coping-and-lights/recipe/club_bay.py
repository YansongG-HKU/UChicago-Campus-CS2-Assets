"""Reproject the original side glazing and masonry to the existing three structural planes."""
from free_tile import *
from building_parts import soup
from scipy.spatial import cKDTree
def sidewall(a,m,charts):
    mesh=soup(m.tri)
    records=[];tiles=[]
    for face in (402,400,404):
        t=a.tri[face:face+2]
        N=normal(t)[0]
        along=np.array([-N[1],N[0],0.])
        v=np.array([0.,0.,1.])
        basis=np.stack([v,along])
        local=t@basis.T;low=local.reshape(-1,2).min(0);size=np.ptp(local.reshape(-1,2),axis=0)
        origin=(t[0,0]@N)*N+low@basis
        q=(local-low)/size
        assert np.max(abs(q-np.rint(q)))<1.e-5
        q=np.rint(q)
        def photo(x,y,M,w,h):
            uv=np.c_[x,y]*size
            uv=np.clip(uv,.004,size-.004)
            p=origin+uv@basis
            j,r,b=mesh.cast(p+.40*N,np.broadcast_to(-N,p.shape))
            ok=(j>=0)&(r>=.05)&(r<.65)
            assert ok.mean()>.96,(face,ok.mean())
            ids=np.arange(len(p));ids[~ok]=ids[ok][cKDTree(p[ok]).query(p[~ok])[1]]
            data=material(m,j[ids],b[ids],M)
            assert data['BaseColor'][:,3].min()==255
            records.append(dict(old=face,size_px=[w,h],window_local_m=np.round(size,5).tolist(),
                                samples=len(p),hits=int(ok.sum()),range_m=np.round([.4-r[ok].max(),.4-r[ok].min()],5).tolist()))
            return data
        options=[tuple(np.rint(size*scale).astype(int))for scale in [18.,16.,14.,13.,12.,11.,10.,9.,8.,7.,6.,5.,4.,3.]]
        if face==402:
            # Use the old front decal itself as the centre chart (including
            # the unlit room backing). Translate in the normal direction only.
            uv=a.q[406:408].copy()
            r=a.tri[406:408].copy()
            dist,ix=cKDTree(r.reshape(-1,3)).query(t)
            assert abs(dist-.010).max()<.00001
            q0=uv.reshape(-1,2)[ix]
            assert np.max(abs(r.reshape(-1,3)[ix]-t-.01*N))<.00002
            # Both triangles in the chart must stay on the same affine UV frame.
            pred=np.c_[np.rint(((r@basis.T-low)/size).reshape(-1,2)),np.ones(6)]
            assert abs(pred@np.linalg.lstsq(pred,uv.reshape(-1,2),rcond=None)[0]-uv.reshape(-1,2)).max()<2.e-6
            tiles.append((t,q0));records.append(dict(old=face,shared_from=[406,407],shift_m=.01))
        else:
            uv=charts.add('bay'+str(face),t,q,options,photo)
            tiles.append((t,uv))
    return records,np.vstack([x for x,y in tiles]),np.vstack([y for x,y in tiles])
