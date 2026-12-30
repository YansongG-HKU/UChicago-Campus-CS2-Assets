"""Bring the four stone pier bases and the original stair footprint to the distance tier."""
from club_lintel import K
from free_tile import *
from building_parts import soup
from scipy.spatial import cKDTree
from precision import overlap
from guard8 import unsafe

from club_gables import merge,seats
from strip_patch import Fitted
from building_parts import solid
def restore(d,out):
    a,m=[asset(d,K,l)for l in (2,1)]
    g,p,q,notes=merge(a)
    dims,r,s=seats(a)
    drop=g+dims+a.group(76).tolist()
    assert len(drop)==len(set(drop))
    used=np.delete(a.q,drop,axis=0)
    t=Fitted(a,np.vstack([used,q,s]),1024,4)
    T=[p,r];Q=[q,s]
    def put(p,q):
        T.append(p);Q.append(q)
    cols=[3373,3379,3385,3391]
    piers=m.group(*cols)
    assert len(piers)==48
    for i,c in zip(cols,[-9.8,-3.5,3.5,9.8]):
        z=m.groups[i]
        assert abs(np.array(bounds(m.tri[z]))-[[c-.35,-4.35,0.],[c+.35,-3.55,4.6]]).max()<.00002
    for i in cols:
        for j,v in enumerate(([1.,0.,0.],[0.,-1.,0.],[-1.,0.,0.],[0.,0.,-1.],[0.,1.,0.],[0.,0.,1.])):
            n=np.array(v)
            f=m.groups[i];f=f[normal(m.tri[f])@n>.99999]
            assert len(f)==2
            p=m.tri[f].copy()
            # Keep the ground face as its exact unmasked donor geometry.
            opts=[(49,9),(37,7),(28,6),(19,5),(13,4),(9,3)] if abs(n[2])<.9 else [(9,8),(7,6),(5,5),(3,3)]
            uv=t.patch('pier %d %d'%(i,j),p,opts,m,f)
            put(p,uv)
    # Keep the landing, the first riser and the ground polygon exactly.
    # Merge only collinear interior stations along the underside.
    land=m.groups[3397]
    q=m.tri[land]
    assert np.max(abs(np.array(bounds(q))-np.array([[-2.35,14.2,0.],[2.35,16.34,.92]])))<.00002
    stair=solid([[14.2,0.],[16.34,0.],[16.34,.2],[15.96,.2],[15.96,.44],[15.58,.44],[15.58,.68],[15.2,.68],[15.2,.92],[14.2,.92]],-2.35,2.35,axis=0)
    assert len(stair)==36
    n=normal(stair)
    for face in [np.arange(8),np.arange(8,16)]+[np.arange(s,s+2) for s in range(16,36,2)]:
        v=n[face[0]];p=stair[face]
        side=abs(v[0])>.1
        view=v
        opts=[(48,20),(32,14),(24,9),(17,7),(12,5)] if side else [(69,16),(44,11),(35,8),(23,6),(14,4)]
        ix=land[normal(q)@view>.99999]
        uv=t.patch('stair '+str(len(T)),p,opts,m,ix,direction=view,offset=.02,depth=.04)
        put(p,uv)
    T=np.vstack(T);Q=np.vstack(Q)
    assert not any(unsafe(Q))
    for typ in ('f4','f2'):
        r=overlap(np.vstack((used,Q)).astype(typ).astype('f8'))
        assert not r['pairs_gt_1e_minus_9']
    f=a.write(out/'edits',drop,T,Q,flat(T),sections=(normal(T)[:,2]<-.99999).astype(int).tolist())
    maps=t.save(out/'edits')
    savej(out/'records'/K/'approach.json',dict(changed=f,finish=notes,source_piers=cols,flight=land.tolist(),atlas=maps))
    print(f['after'],flush=True)
if __name__=='__main__':restore(*map(P,sys.argv[1:3]))
