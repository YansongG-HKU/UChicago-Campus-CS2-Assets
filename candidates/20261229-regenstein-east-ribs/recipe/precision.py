"""Inspect UV winding after quantization and search same-role window and glass islands for collisions."""
import json,numpy as np,sys,shapely
from pathlib import Path
from collections import Counter
def orient(uv):
    u=uv[:,1]-uv[:,0];v=uv[:,2]-uv[:,0]
    return u[:,0]*v[:,1]-v[:,0]*u[:,1]
def overlap(uv):
    tris=shapely.polygons(uv);a,b=shapely.STRtree(tris).query(tris);i=a<b
    area=shapely.area(shapely.intersection(tris[a[i]],tris[b[i]]))
    return dict(pairs_gt_1e_minus_9=int((area>1e-9).sum()),max_area=float(area.max(initial=0)))
def audit(d,ref):
    with np.load(d) as m:uv=m['uv'].astype('f8')
    if not np.isfinite(uv).all():raise ValueError(str(d))
    half=uv.astype('f2').astype('f8')
    a=orient(uv);b=orient(half)
    if not np.isfinite(b).all():raise ValueError(str(d))
    if len(a)!=ref['triangles'] or int((b==0).sum())!=ref['uv_half_zero']:raise ValueError(str(d))
    row=dict(sha256=ref['sha'],faces=len(a),flips=int((a*b<0).sum()),zero=int((a==0).sum()),half_zero=int((b==0).sum()),tiny=int((abs(a)*.5<=1e-9).sum()),half_tiny=int((abs(b)*.5<=1e-9).sum()),min_area=float(abs(a).min()*.5),half_min_area=float(abs(b).min()*.5))
    if d.name.endswith(('_Win.fbx.npz','_Gls.fbx.npz')):
        row['uv']=overlap(uv);row['half']=overlap(half)
    return row
def main(index,cache,out):
    res={};totals=Counter()
    for k,package in json.loads(index.read_text()).items():
        fb=json.loads((cache/k/'reopen.json').read_text())
        if {f:r['sha'] for f,r in fb.items()}!={n:h for n,h in package['final'].items()if n.endswith('.fbx')}:raise ValueError(k)
        for f,r in fb.items():
            n=k+'/'+f
            z=res[n]=audit(cache/k/(f+'.npz'),r)
            if z['flips'] or z['zero'] or z['half_zero']:print(n,z['flips'],z['zero'],z['half_zero'],flush=True)
            totals.update({t:z[t] for t in ['faces','flips','zero','half_zero','tiny','half_tiny']})
    print(len(res),dict(totals),flush=True)
    with out.open('x') as f:json.dump(res,f,indent=1);f.write('\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
