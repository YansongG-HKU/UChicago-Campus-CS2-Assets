"""Compare opaque body LODs in identical world coordinates at a fixed angular sampling."""
from pathlib import Path
import numpy as np, json,sys,re
from ortho import project,raster,iou

def read(path):
    with np.load(path) as d:
        return d['p'],d['t']
def q90(a):
    return float(np.percentile(a,90)) if a.size else None
def analyze(meshes,N=512):
    bounds=[[p.min(0).astype('f8').round(5).tolist(),p.max(0).astype('f8').round(5).tolist()] for p,t in meshes]
    views=[]
    for el in (0,32,90):
        for az in range(0,360 if el!=90 else 1,45):
            ps,m,o=project(meshes,az,el,N)
            zs=[raster(p,t,N)[0] for p,(_,t) in zip(ps,meshes)]
            masks=[np.isfinite(z) for z in zs]
            row={'az':az,'el':el,'step_m':round(float(m),6)}
            row['iou']=[iou(a,b) for a,b in zip(masks,masks[1:])]
            row['depth_p90_m']=[]
            for i in range(2):
                common=masks[i]&masks[i+1]
                ds=abs(zs[i][common]-zs[i+1][common])
                row['depth_p90_m'].append(round(q90(ds),4) if ds.size else None)
            views.append(row)
    # Plan rays include full roof skin and lower envelope. Z=0 is the local datum.
    ps,m,o=project(meshes,0,90,768)
    roofs=[];base=[];ground=[]
    for p,(_,t) in zip(ps,meshes):
        roof,ids=raster(p,t,768)
        low=-raster(p*[1.,1.,-1.],t,768)[0]
        mask=np.isfinite(roof)
        roofs.append(roof);base.append(low)
        ground.append(dict(bottom_m=round(float(low[mask].min()),5),top_m=round(float(roof[mask].max()),5),
            roof_above_2m_m2=round(float((roof>2).sum()*m*m),3),
            observed_bottom_at_or_below_5cm_m2=round(float((low<=0.05).sum()*m*m),3),
            observed_bottom_below_minus_5cm_m2=round(float((low<-.05).sum()*m*m),3)))
    metrics=[]
    for i,j in [(0,1),(1,2),(0,2)]:
        a,b=roofs[i],roofs[j]
        common=(a>2)&(b>2)
        dz=b[common]-a[common]
        metrics.append(dict(pair=str(i)+str(j),common_m2=round(float(common.sum()*m*m),2),
            roof_iou_above_2m=iou(a>2,b>2),roof_abs_p90_m=round(q90(abs(dz)),4) if dz.size else None,
            delta_gt_1m_m2=round(float((abs(dz)>1).sum()*m*m),2),only_first_m2=round(float(((a>2)&(b<=2)).sum()*m*m),2),
            only_second_m2=round(float(((b>2)&(a<=2)).sum()*m*m),2)))
    return dict(bounds_m=bounds,views=views,plan_step_m=round(float(m),6),ground=ground,roof=metrics)
def main(root,index,out,regex):
    d=json.loads(index.read_text())
    for k,row in sorted(d.items()):
        if not re.search(regex,k):continue
        dest=out/(k+'.json')
        if dest.exists():continue
        paths=[root/k/(row['base']+s+'.fbx.npz') for s in ('','_LOD1','_LOD2')]
        a=analyze([read(p) for p in paths])
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(json.dumps(a,indent=1)+'\n')
        print(k,[min(v['iou'][i] for v in a['views']) for i in (0,1)],a['roof'][1]['delta_gt_1m_m2'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),sys.argv[4])
