"""Partition the primary control points on selected sharp shading boundaries after the stonework has been fitted."""
from hanchors import *
from crease_fix import split
def apply(d,l,risk,out,limit=.18):
    a=asset(d,A,l);v=readmesh(d,A,l);f=a.f
    sample=j(risk/A/(f.name+'.json'))
    from hashlib import sha256
    assert sample['sha256']==sha256(f.read_bytes()).hexdigest()
    mark=v.area>=limit;ids=sample['risk']['faces']
    mark[ids]=True
    i=np.flatnonzero(mark)
    seed=np.c_[np.repeat(i,3),np.tile(np.arange(3),len(i))]
    op=split(f,out/'edits'/A/f.name,seed)
    assert op
    print(l,len(ids),len(i),op['new_point_ids'],op['delta_bytes'],flush=True)
    savej(out/'records'/('crease'+str(l)+'.json'),dict(threshold=limit,warning=len(ids),seed_count=len(i),**op))
