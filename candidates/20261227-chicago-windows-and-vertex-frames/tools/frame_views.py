"""Per-asset matching cameras chosen by visibility of the edited material loops."""
from review import j,save
from pathlib import Path
import numpy as np,sys
from rays import Mesh
from ortho import project,raster,axes
from scipy.ndimage import uniform_filter
def find(old,new,k):
    a=j(new/'index.json')[k];base=a['base'];allp=[]
    notes=j(new/'fidelity'/(k+'.json'))['fbx']
    affected={n:r for n,r in notes.items()if r['edited'] or r.get('frames',{}).get('repaired_frames',0)}
    def level(n):
        return 2 if '_LOD2'in n else 1 if '_LOD1'in n else 0
    for n in notes:
        with np.load(new/'cache'/k/(n+'.npz'))as m:allp.append(m['p'].astype(float))
    whole=np.vstack(allp)
    n=max(affected.keys(),key=lambda f:affected[f]['edited']+affected[f].get('frames',{}).get('repaired_frames',0))
    l=level(n);ordered=[n]+[v for v in notes if level(v)==l and v!=n]
    src=Mesh.read(old/'cache'/k/(n+'.npz'))
    current=[Mesh.read(new/'cache'/k/(v+'.npz'))for v in ordered]
    dst=current[0];assert np.array_equal(src.tri,dst.tri)
    moved=np.any(src.uv!=dst.uv,axis=(1,2))
    if not moved.any():
        with np.load(old/'cache'/k/(n+'.npz'))as x,np.load(new/'cache'/k/(n+'.npz'))as y:
            moved=np.any(x['n']!=y['n'],axis=(1,2))
    raw=[(v.p,v.t)for v in current]
    N=420;best=-1;detail=None;peak=0.
    candidates=([32,56,69]if affected[n]['role']=='Gra'else [13,27])
    for az in range(18,360,36):
        for el in candidates:
            M=axes(az,el)
            screen,pitch,corner=project(raw,az,el,N)
            z,idx=raster(screen[0],src.t,N)
            for v,(_,t)in zip(screen[1:],raw[1:]):
                d,f=raster(v,t,N)
                idx[d>z+.0002]=-1
            live=(idx!=-1)&moved[idx]
            score=(live.sum()+.006*(idx>=0).sum())*pitch**1.31
            if score>best:
                best=score
                v=whole@M
                lo,hi=v.min(0),v.max(0)
                main=dict(center=(((lo+hi)*.5)@M.T).round(6).tolist(),eye=M[:,2].round(8).tolist(),
                    scale=round(max(hi[:2]-lo[:2])*1.12,5),size=682,frames=['old0','new0','old1','new1','old2','new2'])
            if live.any() and affected[n]['role']=='body':
                size=int(np.clip(11./pitch,33,87))
                density=uniform_filter(live.astype(float),size)
                if density.max()>peak:
                    peak=density.max()
                    y,x=np.unravel_index(density.argmax(),density.shape)
                    p=corner+np.array([x+.5,y+.5])*pitch
                    d0=np.median(z[live])
                    center=(np.r_[p,d0]@M.T).round(6)
                    pair=1 if l!=1 else 0
                    detail=dict(center=center.tolist(),eye=M[:,2].round(8).tolist(),scale=round(size*pitch*1.43,5),size=704,
                        frames=['old'+str(l),'new'+str(l),'old'+str(pair),'new'+str(pair)])
    info={'main':main}
    if detail:info['surface']=detail
    print(k,n,int(moved.sum()),len(info),flush=True)
    return info
if __name__=='__main__':
    old,new,out=map(Path,sys.argv[1:4])
    d={k:find(old,new,k)for k in sorted(j(new/'index.json'))}
    save(out,d)
