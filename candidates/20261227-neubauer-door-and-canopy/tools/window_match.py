"""Project source _Win maps onto coincident panels in metres and inspect wall clearance."""
import json,sys,re
from pathlib import Path
import numpy as np
from rays import Mesh,points,samples4
from ortho import raster,project,iou
def corr(src,dst,cut=2.1):
    W=samples4()
    p,n,mass=points(src,W)
    uv=np.einsum('ij,kjl->kil',W,src.uv).reshape(-1,2)
    target,d,w=dst.closest(p,n,cutoff=cut,angle=.97)
    diff=np.abs(uv-dst.sample(target,w)).max(1)
    return target,d,diff,mass

def measures(src,dst):
    idx,d,delta,a=corr(src,dst)
    ok=idx>=0
    def measure(mask):return round(float(a[mask].sum()),4)
    return dict(samples=len(idx),area_m2=measure(slice(None)),no_match_m2=measure(~ok),
        different_uv_m2=measure(ok&(delta>1.e-4)),small_uv_difference_m2=measure(ok&(delta>1e-5)&(delta<=1e-4)),
        uv_error_p95=round(float(np.percentile(delta[ok],95)),7) if ok.any() else None,
        offset_m_p95=round(float(np.percentile(abs(d[ok]),95)),5) if ok.any() else None)

def support(win,body):
    p,n,mass=points(win,samples4())
    i,d,w=body.closest(p,n,cutoff=2.,angle=.7)
    def area(mask):return round(float(mass[mask].sum()),4)
    ok=i>=0
    return dict(samples=len(p),total_m2=area(slice(None)),no_match_m2=area(~ok),deeper_than_20cm_m2=area(ok&(d<-.2)),
            coplanar_within_1mm_m2=area(ok&(abs(d)<.001)),behind_by_1cm_m2=area(ok&(d>.01)),
            near_backing_within_5cm_m2=area(ok&(d<=-.001)&(d>=-.05)))
def views(items,size=448):
    visible=[];total=[]
    for elev in (0,27):
        for az in range(0,360,45):
            meshes=[(m.p,m.t) for mb,mw in items for m in (mb,mw)]
            ps,step,o=project(meshes,az,elev,size)
            depth=[raster(x,t,size,cull=int(j%2))[0] for j,(x,(_,t)) in enumerate(zip(ps,meshes))]
            masks=[np.isfinite(w)&(w>b+.0007) for b,w in zip(depth[::2],depth[1::2])]
            visible.append([int(m.sum()) for m in masks])
            total.append([int((a&b).sum()) for a,b in zip(masks,masks[1:])])
    visible=np.array(visible);total=np.array(total)
    result=[]
    for i in range(len(items)-1):
        a,b=visible[:,i:i+2].T;common=total[:,i]
        union=a+b-common
        den=max(1,int(union.sum()))
        result.append(dict(iou=round(float(common.sum()/den),6),pixels=[int(a.sum()),int(b.sum())],
                 lost=round(float((a-common).sum()/max(1,a.sum())),6),gained=round(float((b-common).sum()/max(1,b.sum())),6),
                 matched_views=int((union>0).sum())))
    return result
def data(cache,k,base,level):
    name=base+('','_LOD1','_LOD2')[level]
    return [Mesh.read(cache/k/(name+s+'.fbx.npz')) for s in ('','_Win')]
def check(items):
    return dict(to_main=[measures(w,items[0][1]) for b,w in items[1:]],
        from_main=[measures(items[0][1],w) for b,w in items[1:]],support=[support(w,b) for b,w in items],
        visible=views(items))
def main(cache,index,dst,regex):
    for k,row in sorted(json.loads(index.read_text()).items()):
        if not re.search(regex,k) or row['base']+'_Win.fbx' not in row['final']:continue
        dest=dst/(k+'.json')
        if dest.is_file():continue
        result=check([data(cache,k,row['base'],i) for i in range(3)])
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(json.dumps(result,indent=1)+'\n')
        r=result['to_main'][1];s=result['support'][2]
        print(k,r['area_m2'],r['no_match_m2'],r['different_uv_m2'],s['no_match_m2'],s['behind_by_1cm_m2'],s['deeper_than_20cm_m2'],result['visible'][1]['iou'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),sys.argv[4])
