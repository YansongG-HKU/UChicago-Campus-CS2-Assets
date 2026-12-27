"""Classify per-unit Z discrepancies by region, with sample positions in each model's frame."""
import sys,re
from pathlib import Path
import numpy as np
from scipy.ndimage import label,binary_dilation
from outer import meshes
from ortho import project,raster
from review import save,j

def hotspots(frames,n=768):
    coords,res,o=project(frames,0,90,n)
    zs=[];minis=[];ind=[]
    for p,(_,t) in zip(coords,frames):
        z,f=raster(p,t,n)
        zs.append(z)
        low=-raster(p*np.array([1,1,-1]),t,n)[0]
        minis.append(low)
        ind.append(f)
    def regions(a,b,mask):
        data=[]
        if not mask.any():return data
        ids,count=label(binary_dilation(mask,iterations=2))
        rows,cols=np.where(mask)
        clusters=ids[rows,cols]
        ranks=np.argsort(-np.bincount(clusters))
        for r in ranks[:12]:
            if r==0:continue
            take=clusters==r
            if not take.any():continue
            y,x=rows[take],cols[take]
            lo=o+(np.array([x.min(),y.min()])+.5)*res
            hi=o+(np.array([x.max(),y.max()])+.5)*res
            values=[v[y,x] for v in (a,b)]
            def s(z):
                m=z[np.isfinite(z)]
                return np.percentile(m,[0,50,100]).round(3).tolist() if len(m) else []
            q=np.argsort(y*10+x)[len(x)//2]
            sample=[*(o+(np.array([x[q],y[q]])+.5)*res).round(4),*[None if not np.isfinite(z[q]) else round(float(z[q]),4) for z in values]]
            data.append(dict(plan_m2=round(float(len(x)*res*res),3),xy=[lo.round(3).tolist(),hi.round(3).tolist()],
                         mid_far_z=[s(z) for z in values],sample_xy_mid_far=sample))
        return data
    a,b=zs[1:]
    roof=(a>2.)&(b>2.)
    delta=np.zeros_like(a);delta[roof]=a[roof]-b[roof]
    lower,higher=delta>1.,delta< -1.
    overlay=(a>2.)&(b<=2.)
    missing=(b>2.)&(a<=2.)
    bottom=(np.isfinite(minis[1]))&np.isfinite(minis[2])
    floor=np.zeros_like(a);floor[bottom]=abs(minis[1][bottom]-minis[2][bottom])
    def report(u,v,m):
        return dict(projected_m2=round(float(m.sum()*res**2),3),zones=regions(u,v,m))
    return dict(pixel_m=round(float(res),6),floor_delta_gt_5cm=report(minis[1],minis[2],floor>.05),
               top_loss_gt_1m=report(a,b,lower),top_gain_gt_1m=report(a,b,higher),over_2m_only_mid=report(a,b,overlay),
               over_2m_only_far=report(a,b,missing))
def main(src,out,rx):
    for k,r in j(src/'index.json').items():
        if not re.search(rx,k):continue
        p=out/(k+'.json')
        if p.exists():continue
        h=hotspots(meshes(src/'cache',k,r))
        save(p,h)
        print(k,*[round(float(rec['projected_m2']),1) for sec,rec in h.items() if sec!='pixel_m'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),sys.argv[3])
