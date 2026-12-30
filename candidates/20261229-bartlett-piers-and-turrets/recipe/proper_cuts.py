"""Measure the actual crossing contour inside the pane, independent of internal diagonals."""
from geo import *
from edge_class import impacts,edge_score
import shapely as sh
def section(T,win,n,edge=.0015):
    # Work in the local frame of one connected, planar window.
    n=n/np.linalg.norm(n)
    v=np.cross([0,0,1.],n)
    if np.linalg.norm(v)<1.e-5:v=np.cross([0,1.,0.],n)
    v/=np.linalg.norm(v);M=np.stack((v,np.cross(n,v),n),1)
    c=win.mean((0,1));w=(win-c)@M
    if np.max(abs(w[:,:,2]))>.0001:return
    region=sh.union_all(sh.polygons(w[:,:,:2]),grid_size=1.e-7).buffer(-edge,join_style='mitre')
    t=(T-c)@M
    s=t[:,:,2]
    ok=(s.min(1)<-.00004)&(s.max(1)>.00004)
    r=t[ok]
    if not len(r):return sh.LineString()
    first,second=[],[]
    # Interpolate at both sign changes per triangle.
    a=r[:,:,2];b=np.roll(a,-1,axis=1)
    ids,k=np.where((a<0)!=(b<0));u=a[ids,k]/(a[ids,k]-b[ids,k])
    pt=r[ids,k,:2]*(1.-u[:,None])+r[ids,(k+1)%3,:2]*u[:,None]
    coords=pt.reshape(-1,2,2)
    assert len(coords)==len(r)
    cuts=sh.intersection(sh.linestrings(coords),region)
    return sh.union_all(cuts,grid_size=.000001)
def near_faces(m,t):
    lo,hi=bounds(t)
    cand=np.flatnonzero(((m.hi>lo-.0002)&(m.lo<hi+.0002)).all(1))
    return m.tri[cand]
def relevant(m,w):
    i,b,p=impacts(m,w)
    ix=edge_score(w,b,p)>.001
    z,ff,q=impacts(w,m)
    return np.unique(group(w)[np.r_[b[ix],z]])
def compare(old,new,w):
    for m in (old,new):
        m.lo=m.tri.min(1);m.hi=m.tri.max(1)
    ids=relevant(new,w);rows=[];nonplanar=[]
    for i in ids:
        t=w.tri[w.groups[i]];n=w.n[i]
        a,b=[section(near_faces(m,t),t,n)for m in [old,new]]
        if a is None or b is None:
            nonplanar.append(int(i));continue
        extra=b.difference(a.buffer(.00015))
        rows.append([int(i),round(a.length,6),round(b.length,6),round(extra.length,6)])
    return dict(rows=rows,nonplanar=nonplanar,new_length_m=round(sum(r[3]for r in rows),6),measured=len(rows))
if __name__=='__main__':
 d,e=map(P,sys.argv[1:3])
 for k in sys.argv[3:]:
    for l in (1,0,2):
        w=readmesh(d,k,l,'_Win')
        if not w or not np.array_equal(w.tri,readmesh(e,k,l,'_Win').tri):continue
        z=compare(readmesh(d,k,l),readmesh(e,k,l),w)
        print(k,l,z['measured'],z['new_length_m'],len(z['nonplanar']),sorted(z['rows'],key=lambda r:-r[3])[:7],flush=True)
