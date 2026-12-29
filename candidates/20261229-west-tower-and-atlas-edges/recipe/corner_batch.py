"""Separate authored hard points only where the native import identified a degenerate point average."""
from geo import *
from crease_fix import split
import hashlib
def split_all(d,k,native,dest):
    row=j(d/'index.json')[k];totals={}
    for f,h in row['final'].items():
        if not f.endswith('.fbx'):continue
        rec=j(native/k/(f+'.json'));p=d/'staged'/k/f
        assert h==rec['sha256']==hashlib.sha256(p.read_bytes()).hexdigest(),(k,f)
        ids=np.asarray(rec['risk']['faces'],dtype=int)
        if not len(ids):continue
        assert not rec['authored']['count']
        seeds=np.c_[np.repeat(ids,3),np.tile(np.arange(3),len(ids))]
        changes=split(p,dest/'edits'/k/f,seeds)
        assert changes is not None,(k,f)
        totals[f]=dict(source_sha=rec['sha256'],risk=ids.tolist(),count=len(ids),info=changes)
    if totals:savej(dest/'records'/k/'corners.json',totals)
    return totals
if __name__=='__main__':
    d,native,dest=map(P,sys.argv[1:4])
    for k in sorted(set(sys.argv[4:])):
        for n,r in split_all(d,k,native,dest).items():print(k,n,r['count'],r['info']['delta_bytes'],flush=True)
