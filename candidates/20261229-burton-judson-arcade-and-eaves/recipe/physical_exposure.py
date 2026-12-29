"""Confirm any outward escape from behind a surface in double precision."""
from visibility_street import directions,Wgrid
from geo import *
def trace(tri,p,d):
    a,b,c=tri.astype('f8').transpose(1,0,2)
    u=b-a;v=c-a
    A=np.cross(d,v);D=(u*A).sum(1);good=abs(D)>1.e-16
    T=p-a;B=np.cross(T,u)
    div=np.where(good,D,1.)
    U=(T*A).sum(1)/div;V=(B@d)/div
    dist=(v*B).sum(1)/div
    ix=np.flatnonzero(good&(dist>1.e-10)&(U>=-1.e-10)&(V>=-1.e-10)&((U+V)<=1.+1.e-10))
    if not len(ix):return None,None
    t=ix[np.argmin(dist[ix])]
    return int(t),float(dist[t])
def reaffirm(m,ids,n=9,num=32):
    ids=np.array(ids,int)
    w=Wgrid(n)
    p=(w@m.tri[ids].astype('f8')).reshape(-1,3)
    normals=np.repeat(m.n[ids],len(w),axis=0)
    obs=[];n_total=0
    for d in directions(num):
        sel=np.where((normals@d<-.00001)&(p[:,2]>.01))[0]
        n_total+=len(sel)
        if not len(sel):continue
        ids0,_,_=m.cast(p[sel]+d*.0002,np.broadcast_to(d,p[sel].shape))
        for i in sel[ids0<0]:
            pos=p[i]
            face,distance=trace(m.tri,pos+.0002*d,d)
            # The initial 0.2 mm also counts as an obstruction at acute angles.
            face2,h=trace(m.tri,pos,d)
            obs.append(dict(face=int(ids[i//len(w)]),position=pos.round(7).tolist(),direction=d.round(9).tolist(),
                cos=round(float(normals[i]@d),8),exit_after_0_2mm=face,distance_mm=None if distance is None else round(distance*1000.,7),
                exit_from_surface=face2,depth_mm=None if h is None else round(h*1000.,7)))
    return dict(rays=n_total,single_precision_misses=len(obs),confirmed=sum(r['exit_from_surface']is None for r in obs),examples=obs[:24])
if __name__=='__main__':
    m=readmesh(P(sys.argv[1]),sys.argv[2],2)
    x=reaffirm(m,np.arange(len(m.t)));print(x['rays'],x['single_precision_misses'],x['confirmed'],x['examples'][:2],flush=True)
