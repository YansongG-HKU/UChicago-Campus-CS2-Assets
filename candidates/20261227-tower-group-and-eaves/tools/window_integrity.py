"""Audit unique window UV coverage at original and simulated half precision."""
from pathlib import Path
import numpy as np,sys,re
from glass_metrics import measure
from review import j,save
def run(root,out,rx='.'):
    rows={}
    for k,r in j(root/'index.json').items():
        if not re.search(rx,k):continue
        for n in sorted(r['final']):
            if not n.endswith('_Win.fbx'):continue
            with np.load(root/'cache'/k/(n+'.npz'))as m:q=m['uv'].astype('f8')
            a=measure(q);b=measure(q.astype('f2').astype('f8'))
            rows[k+'/'+n]=dict(faces=len(q),actual=a,half=b)
            if any(x['intersections'] or x['small'] for x in (a,b)):print(k,n,a['intersections'],a['small'],b['intersections'],b['small'],flush=True)
    save(out,rows)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:])
