"""Record precision and intersection diagnostics for the window or surface overlays."""
from pathlib import Path
from review import j,save
import sys,shapely as sh,numpy as np
from guard8 import unsafe
from chart import area2
from glass_metrics import measure
def fields(q):
    p=q.astype('f2').astype('f8');get=lambda x:measure(x)
    h=unsafe(q)
    b=np.floor(q*5)
    return dict(n=len(q),risky=int(h.sum()),cells=int(np.count_nonzero(np.ptp(b,axis=1).max(1))),
      actual=get(q),simulated=get(p),coincident=int(len(q)-len(np.unique(q,axis=0))))
def run(root,dst,roles):
    data={}
    for k,b in sorted(j(root/'index.json').items()):
        group={}
        for f in b['final']:
            if not f.endswith(roles):continue
            with np.load(root/'cache'/k/(f+'.npz'))as a:q=a['uv'].astype('f8')
            try:
                d=fields(q)
                group[f]=d
            except Exception as e:
                print('FAILED',k,f,repr(e),flush=True)
        if not group:continue
        for f,d in group.items():
            if any(d[t]['small']or d[t]['intersections']for t in ['actual','simulated']):
                print(k,f,d['n'],d['risky'],d['cells'],*[d[t][v]for t in ['actual','simulated']for v in ['small','intersections']],d['coincident'],flush=True)
        data[k]=group
    save(dst,data)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),tuple('_'+k+'.fbx' for k in sys.argv[3:]))
