"""Positive-area overlap and precision probes on actual reimported glass UV layers."""
import numpy as np,json,shapely,sys
from pathlib import Path
def measure(q):
    a=abs(np.linalg.det(q[:,1:]-q[:,:1]))/2
    geom=shapely.polygons(q)
    i,j=shapely.STRtree(geom).query(geom)
    keep=(i<j)&(a[i]>1e-9)&(a[j]>1e-9)
    ratios=shapely.area(shapely.intersection(geom[i[keep]],geom[j[keep]]))
    return dict(zero=int((a==0).sum()),small=int((a<=1e-9).sum()),intersections=int((ratios>1e-9).sum()),
                max_overlap=round(float(ratios.max(initial=0)),12),min_area=float(a.min()))
def main(root,out):
    results={}
    for f in sorted(root.glob('*/*/*_Gls.fbx.npz')):
        q=np.load(f)['uv'].astype('f8')
        key=f.relative_to(root).as_posix()[:-4]
        results[key]=dict(tris=len(q),actual=measure(q),fp16=measure(q.astype('f2').astype('f8')))
        a=results[key]['actual']
        if a['small'] or a['intersections']:print(key,a['small'],a['intersections'],flush=True)
    out.write_text(json.dumps(results,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
