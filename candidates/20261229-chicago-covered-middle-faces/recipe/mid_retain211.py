"""Retain the first occupied and first front-facing triangles on 114 unrelated directions.
Also retain 1 mm contact paths. A detached part retains the faces that connected it."""
from geo import *
from reveal_study import loose
from plane_clip import to_mesh
from ortho import raster,project
from frames_rebate import raw
from masked_views import texture_a
def envelope(m,drop,res=672):
    before=int(drop.sum());rays=0
    for z in [-87.,-26.,-.9,.22,2.2,13.8,38.,68.,88.1]:
        for az in np.arange(12)*30.+7.15:
            [p],s,o=project([(m.p,m.t)],az,z,res)
            for mode in (0,1):
                depth,ids=raster(p,m.t,res,mode)
                hit=ids[ids>=0]
                drop[hit]=False
                rays+=int(len(hit))
    for sign in [-1.,1.]:
        for az in np.arange(3)*120+41.:
            [p],s,o=project([(m.p,m.t)],az,sign*89.998,res)
            depth,ids=raster(p,m.t,res,1)
            hit=ids[ids>=0];drop[hit]=False;rays+=int(len(hit))
    return dict(res=res,original=before,after=int(drop.sum()),first_hits=rays)
def support(m,drop):
    assigned=group(m)
    old,unseated=loose(m)
    r=[]
    for n in range(14):
        keep=np.flatnonzero(~drop)
        mask,sections=loose(to_mesh(m.tri[keep]))
        fail=keep[old[keep]&~mask]
        r.append([int(drop.sum()),len(sections),len(fail)])
        if not len(fail)and len(sections)<=len(unseated):return r
        revivals=np.unique(assigned[fail])
        if not len(revivals):revivals=np.unique(assigned[keep[~mask]])
        prior=int(drop.sum())
        for i in revivals:drop[m.groups[i]]=False
        if not prior>drop.sum():
            # Retain any original shell that touches the disconnected group.
            ids=keep[~mask]
            if not len(ids):break
            lo=m.tri[ids].min(1);hi=m.tri[ids].max(1)
            import shapely as sh
            allidx=np.flatnonzero(drop)
            p=m.tri[allidx].min(1);q=m.tri[allidx].max(1)
            tree=sh.STRtree(sh.box(p[:,0]-.002,p[:,1]-.002,q[:,0]+.002,q[:,1]+.002))
            i,j=tree.query(sh.box(lo[:,0],lo[:,1],hi[:,0],hi[:,1]))
            revive=np.unique(allidx[j[(q[j,2]>=lo[i,2]-.002)&(p[j,2]<=hi[i,2]+.002)]])
            for g in np.unique(assigned[revive]):drop[m.groups[g]]=False
        if not prior>drop.sum():break
    drop[:]=False
    return r
def study(d,k,root,p):
    m=readmesh(d,k,1)
    assert texture_a(d,k,1)is None
    o=j(root/(k+'.json'))
    drop=np.zeros(len(m.t),bool);drop[o['faces']]=True
    r=envelope(m,drop)
    prior=int(drop.sum())
    x=support(m,drop)
    result=dict(required=o['required'],projection=r,connected=x,faces=np.flatnonzero(drop).tolist(),
        source=j(d/'index.json')[k]['final'])
    savej(p/(k+'.json'),result)
    print(k,o['required'],len(o['faces']),prior,int(drop.sum()),int(drop.sum())-o['required'],flush=True)
if __name__=='__main__':
    d,root,p=map(P,sys.argv[1:4])
    for k in sys.argv[4:]or sorted(f.relative_to(root).with_suffix('').as_posix()for f in root.glob('*/*.json')):
        if not (p/(k+'.json')).exists():study(d,k,root,p)
