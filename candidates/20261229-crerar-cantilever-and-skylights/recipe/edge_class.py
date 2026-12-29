"""Separate body-edge crossings from contact with the window perimeter. Count reverse probes independently."""
from geo import *
def impacts(src,dst,eps=1e-4):
    tri=src.tri;v=np.roll(tri,-1,axis=1)-tri
    start=tri.reshape(-1,3);v=v.reshape(-1,3);L=np.linalg.norm(v,axis=1);n=v/L[:,None]
    f,h,b=dst.cast(start+n*eps,n)
    take=(f>=0)&(h<L-2*eps)
    item=np.where(take)[0];idx=f[take];p=start[take]+(h[take,None]+eps)*n[take]
    return item//3,idx,p
def edge_score(win,idx,p,weld=1e-4):
    # Omit the shared diagonal of each window from the boundary distance.
    pts=np.round(win.p/weld).astype('i8')
    _,v=np.unique(pts,axis=0,return_inverse=True)
    face=v[win.t]
    E=np.stack([face,np.roll(face,1,axis=1)],axis=2)
    _,inv,count=np.unique(np.sort(E.reshape(-1,2),1),axis=0,return_inverse=True,return_counts=True)
    exterior=(count[inv]==1).reshape(-1,3)
    labels=group(win)
    distance=[]
    for i,q in zip(idx,p):
        fc=win.groups[labels[i]]
        edge=exterior[fc]
        x=win.tri[fc][edge];y=np.roll(win.tri[fc],1,axis=1)[edge]
        d=y-x;u=np.clip(((q-x)*d).sum(1)/(d*d).sum(1),0,1)
        distance.append(np.linalg.norm(x+d*u[:,None]-q,axis=1).min(initial=np.inf))
    return np.array(distance)
def classify(m,w):
    a,b,p=impacts(m,w);d,e,r=impacts(w,m)
    z=edge_score(w,b,p)
    return dict(probe_edges=len(a),return_edges=len(d),both_perimeter=int((z<.0001).sum()),interior=int((z>=.0001).sum()),
                interior_over_1mm=int((z>.001).sum()),deep=int((z>.006).sum()),worst=float(max(z,default=0)))
