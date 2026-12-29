"""Verify candidate back-facing raster hits by recomputing depth at the same pixel in double precision."""
from geo import *
from ortho import axes
import shapely as sh
def exact(p,t,x,y):
    q=p[t].astype('f8')
    a,b,c=q.transpose(1,0,2)
    u,v=(b-a)[:,:2].T;s,h=(c-a)[:,:2].T
    det=u*h-v*s
    nonzero=np.abs(det)>1.e-12
    div=np.where(nonzero,det,1.)
    X=x-a[:,0];Y=y-a[:,1]
    wb=(h*X-s*Y)/div;wc=(u*Y-v*X)/div
    w=np.column_stack([1.-wb-wc,wb,wc])
    z=np.sum(q[:,:,2]*w,1)
    good=(w.min(1)>=-1.e-12)&nonzero
    ids=np.flatnonzero(good)
    best=ids[np.argsort(-z[ids])[:3]]
    return [dict(face=int(i),depth=float(z[i]),side='back' if det[i]<0 else 'front',min_bary=float(w[i].min()))for i in best]
def face_check(a,N,m,angles):
    observed=[];count=0;flagged=0
    for e in angles:
        for az in np.arange(0,360,360/m):
            [p],step,o=project([(a.p,a.t)],az,e,N)
            z,i=raster(p,a.t,N)
            live=i>=0;count+=int(live.sum())
            d=(a.n@axes(az,e)[:,2])
            rows=np.argwhere(live&(d[i]<0))
            if not len(rows):continue
            flagged+=len(rows)
            vertices=p[a.t,:2]
            x0,y0=vertices.min(1).T-1.e-7
            x1,y1=vertices.max(1).T+1.e-7
            for y,x in rows:
                X=x+.5;Y=y+.5
                keep=np.flatnonzero((x0<X)&(y0<Y)&(x1>X)&(y1>Y))
                j=exact(p,a.t[keep],X,Y)
                if not j or j[0]['side']!='back':continue
                entry=j[0];face=int(keep[entry['face']])
                observed.append(dict(face=face,x=int(x),y=int(y),azimuth=float(az),elevation=float(e)))
    return dict(resolution=N,views=m*len(angles),hits=count,raster_back=flagged,verified_back_hits=len(observed),affected_faces=len({x['face']for x in observed}),examples=observed[:48])

def contact(m):
    t=m.tri
    plane=(m.n[:,2]<-.999)&(t[:,:,2].max(1)<.04)
    assert plane.any()
    floor=sh.union_all(sh.polygons(t[plane,:,:2]),grid_size=.00001)
    return floor
def shoot(m,p,d,limit=.00002,cut=None):
    ids,h,w=m.cast(p,np.broadcast_to(d,p.shape))
    live=ids>=0;z=p[:,2]+d[2]*h
    expected=live&(np.abs(z)<limit)if cut is None else live&(z>=cut[0])&(z<=cut[1])
    return dict(n=len(p),miss=int((~live).sum()),off_target=int((live&~expected).sum()),wrong_orientation=int((m.n[ids[live]]@d>-.005).sum()),
           low=float(z[live].min()) if live.any() else None,high=float(z[live].max()) if live.any() else None,p05_p50_p95_m=np.percentile(z[live],[5,50,95]).round(7).tolist() if live.any() else [])
def span(lo,hi,count):
    return lo+(hi-lo)*(np.arange(count)+.5)/count
def xy(x,X,y,Y,z=68,n=59,m=61):
    a,b=np.meshgrid(span(x,X,n),span(y,Y,m))
    return np.c_[a.ravel(),b.ravel(),np.full(a.size,z)]
