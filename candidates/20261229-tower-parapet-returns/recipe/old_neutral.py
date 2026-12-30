"""Preserve face geometry and the original hard corner normals at Blender's degenerate averaged points."""
from geo import *
from crease_fix import split
import hashlib
def hard(d,k,native,dest,tiers=(0,1,2)):
    row=j(d/'index.json')[k];totals={}
    for l in tiers:
        f=row['base']+suf(l)+'.fbx'
        rec=j(native/k/(f+'.json'));p=d/'staged'/k/f
        assert row['final'][f]==rec['sha256']==hashlib.sha256(p.read_bytes()).hexdigest()
        ids=np.asarray(rec['risk']['faces'],dtype=int)
        if not len(ids):continue
        assert not rec['authored']['count']
        seeds=np.c_[np.repeat(ids,3),np.tile(np.arange(3),len(ids))]
        changes=split(p,dest/'edits'/k/f,seeds)
        assert changes is not None
        totals[f]=dict(source_sha=rec['sha256'],risk=ids.tolist(),count=len(ids),info=changes)
    if totals:savej(dest/'records'/k/'corners.json',totals)
    return totals
if __name__=='__main__':
 d=P(sys.argv[1]);dest=P(sys.argv[2])
 for k in j(d/'subset.json'):
    x=hard(d,k,d/'normals',dest)
    print(k,[(v['count'],v['info']['new_point_ids'])for v in x.values()],flush=True)
