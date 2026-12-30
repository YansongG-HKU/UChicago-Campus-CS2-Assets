"""Screen long narrow horizontal components. Absence of a nearby surface is a review trigger only."""
from components import components
from review import j,save
from rays import Mesh
from pathlib import Path
import numpy as np,sys,re
def inspect(m):
    idx=components(m.p,m.t,.0001)
    c=np.r_[0,np.cumsum(list(map(len,idx)))]
    order=np.concatenate(idx)
    a=np.minimum.reduceat(m.tri.min(1)[order],c[:-1],axis=0)
    b=np.maximum.reduceat(m.tri.max(1)[order],c[:-1],axis=0)
    extent=b-a
    active=(extent[:,:2].max(1)>=2.5)&(extent[:,:2].min(1)<.7)&(a[:,2]>=.5)&(extent[:,2]<.65)
    active&=(extent[:,:2].min(1)>.015)&(extent[:,2]>.012)
    sel=np.flatnonzero(active)
    if not len(sel):return dict(candidates=0,marks=[])
    ax=extent[sel,:2].argmax(1)
    g=np.eye(3)[ax];h=np.eye(3)[1-ax];z=np.tile([0.,0.,1.],(len(ax),1))
    orig=(a[sel]+b[sel])*.5
    steps=np.linspace(-.465,.465,37)
    P=orig[:,None]+(extent[sel]*g)[:,None]*steps[None,:,None]
    # Cast both inside each bar and outside its short sides. The interior
    # trace finds intersecting walls, not just visible faces underneath.
    clear=np.full((len(P),len(steps)),9999.)
    down=None
    for N in (-z,z,h,-h):
        L=.5*(extent[sel]*abs(N)).sum(1)
        d=np.repeat(N,len(steps),axis=0)
        def dist(origin):
            return m.cast(origin.reshape(-1,3),d)[1].reshape(len(P),-1)
        eps=.00035
        hit=dist(P+(L+eps)[:,None,None]*N[:,None])+eps
        contact=dist(P)<(L-eps)[:,None]
        D=np.where(contact,0.,hit)
        clear=np.minimum(clear,D)
        if down is None:down=D.copy()
    marks=[]
    for i,j0 in enumerate(sel):
        if np.count_nonzero(clear[i]>.24)<29:continue
        if np.median(down[i])<.35:continue
        e=np.abs(extent-extent[j0]).max(1)<.0005
        e&=np.abs(a[:,:2]-a[j0,:2]).max(1)<.0005
        e&=a[:,2]<a[j0,2]-.02
        candidate=idx[j0]
        m0=np.median(down[i])
        marks.append(dict(start_face=int(candidate.min()),count=len(candidate),low=a[j0].round(4).tolist(),high=b[j0].round(4).tolist(),
            fraction_open_24cm=round(float(np.mean(clear[i]>.24)),4),median_below_m=round(float(m0),4) if np.isfinite(m0)else None,
            matching_at_lower_z=a[e,2].round(3).tolist(),span_m=round(float(extent[j0,:2].max()),4)))
    return dict(candidates=len(sel),marks=sorted(marks,key=lambda r:-r['span_m']))
def main(root,dest,rx='.'):
    for k,r in sorted(j(root/'index.json').items()):
        if not re.search(rx,k):continue
        f=dest/(k+'.json')
        if not f.exists():
            levels=[inspect(Mesh.read(root/'cache'/k/(r['base']+s+'.fbx.npz')))for s in ('','_LOD1','_LOD2')]
            save(f,dict(asset=k,scope='Opaque body horizontal bar screen, 37 points, 4 directions. Does not establish a detached assembly or justify deletion.',levels=levels))
        d=j(f)
        print(k,*[len(u['marks'])for u in d['levels']],*[sum(1 for x in u['marks']if x['matching_at_lower_z'])for u in d['levels']],max([x['span_m']for u in d['levels']for x in u['marks']]+[0]),flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*sys.argv[3:])
