"""Retain junctions if removing covered triangles would leave an unpaired winding."""
from mid_retain211 import *
from components import weld
from surface import topology
def rejoin(points,faces,drop):
    _,a=weld(points,faces,.00001)
    seq=np.stack([a.ravel(),np.roll(a,-1,axis=1).ravel()],1)
    _,idx,c=np.unique(np.sort(seq,axis=1),return_inverse=True,return_counts=True,axis=0)
    idx=idx.ravel()
    kept=~np.repeat(drop,3)
    C=np.bincount(idx[kept],minlength=len(c))
    Z=np.bincount(idx[kept],weights=np.sign(seq[kept,0]-seq[kept,1]),minlength=len(c))
    restore=np.flatnonzero((C==2)&(Z!=0)&(c>2))
    if len(restore):drop[np.where(np.isin(idx,restore))[0]//3]=False
    return len(restore)
def repair(a,m,drop):
    record=[]
    for _ in range(12):
        last=int(drop.sum())
        r=rejoin(m.p,m.t,drop)
        t=rejoin(a.p,a.t,drop)
        restore=support(m,drop)
        record.append(dict(imported=r,raw=t,contact=restore,count=int(drop.sum())))
        if int(drop.sum())==last:break
    else:raise ValueError('unstable ownership')
    for obj in (a,m):
        prev=topology(obj.p,obj.t,.00001)
        fresh=topology(obj.p,obj.t[~drop],.00001)
        assert all(fresh[f]<=prev[f]for f in ('wrong_pair','collapsed_edges','repeated_triangles','multiple_owners')),(prev,fresh)
    return record
def retry(d,k,src,out,size=1317):
    data=j(src/(k+'.json'))
    assert data['source']==j(d/'index.json')[k]['final']
    m=readmesh(d,k,1)
    a=raw(d,k,1)
    info=np.zeros(len(m.t),bool);info[data['faces']]=True
    assert len(a.t)==len(m.t) and np.max(abs(m.tri-a.tri))<.00012
    # Higher-resolution probes at the previous sight-line gaps. Recheck
    # non-culling as well as the front surface on each screen.
    original=int(info.sum());raycount=0
    for elev in (-59.87,-9.02,-.28,.026,1.42,6.72,14.7,30.93,56.58,84.77,89.999):
        for az in np.arange(15)*24.+(elev*.074)%7.+1.386:
            [p],s,o=project([(m.p,m.t)],az,elev,size)
            for mode in (0,1):
                _,i=raster(p,m.t,size,mode)
                hit=i[i>=0];info[hit]=False;raycount+=int(len(hit))
    passed=int(info.sum());binding=repair(a,m,info)
    record=dict(source=data['source'],required=data['required'],initial=original,checked=passed,
                res=size,rays=raycount,joins=binding,faces=np.flatnonzero(info).tolist())
    savej(out/(k+'.json'),record)
    print(k,record['required'],original,passed,len(record['faces']),len(record['faces'])-record['required'],flush=True)
if __name__=='__main__':
    d,s,o=map(P,sys.argv[1:4])
    for k in sys.argv[4:]or sorted(t.relative_to(s).with_suffix('').as_posix()for t in s.glob('*/*.json')):
        if not (o/(k+'.json')).exists():retry(d,k,s,o)
