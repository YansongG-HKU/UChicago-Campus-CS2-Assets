"""Measure opaque shell visibility. Depth conflicts, omitted lights and game culling are distinct tests."""
from ortho import project,raster,axes
from mesh_choice import mesh
from review import j,save
from pathlib import Path
import sys,numpy as np,re
from scipy.ndimage import binary_dilation,label
def probe(ms,N=512,els=(8,26,54),step=45,limit=.01):
    rows=[];zones=[];tally=[np.zeros(len(t)) for p,t in ms]
    for el in els:
        for az in range(0,360 if abs(el)<90 else 1,step):
            mat=axes(az,el)
            qs,res,o=project(ms,az,el,N)
            rec=[]
            for q,(p,t) in zip(qs,ms):
                a,_=raster(q,t,N,cull=1);b,ids=raster(q,t,N,cull=-1)
                flag=(b>a+.002)
                rec.append((a,b,ids,flag))
            old=rec[0];new=rec[-1]
            def area(x):return float(np.round(x.sum()*res**2,5))
            row=dict(az=az,el=el,pixel_m=float(res),rear_face_first_m2=[area(u[3])for u in rec],
              front_disappears_m2=[area(np.isfinite(old[0])&~np.isfinite(u[0]))for u in rec],
              common_front_retreat_over_1m_m2=[area(np.isfinite(old[0])&np.isfinite(u[0])&(old[0]>u[0]+1.))for u in rec])
            rows.append(row)
            for i,(_,b,ids,flag) in enumerate(rec):
                tally[i]+=np.bincount(ids[flag],minlength=len(tally[i]))*res**2
            b=new[1];ids=new[2];flag=new[3]
            if area(flag)<limit:continue
            tagged,num=label(binary_dilation(flag,iterations=1))
            iy,ix=np.where(flag);gid=tagged[iy,ix]
            counts=np.bincount(gid)
            for g in np.argsort(-counts)[:4]:
                size=counts[g]*res**2
                if size<limit:continue
                sel=np.where(gid==g)[0];x=ix[sel];y=iy[sel]
                v=np.c_[o+(np.c_[x,y]+.5)*res,b[y,x]]@mat.T
                faces=np.bincount(ids[y,x]);rank=np.argsort(-faces)[:5]
                zones.append(dict(az=az,el=el,area_m2=round(float(size),4),point_m=v.mean(0).round(4).tolist(),
                 over_ref_front_m2=area(np.isfinite(old[0][y,x])&~old[3][y,x]),ids=rank[faces[rank]>0].tolist()))
    def agg(t):
        a=np.array([r[t]for r in rows])
        return dict(mean=np.round(a.mean(0),5).tolist(),max=np.round(a.max(0),5).tolist())
    return dict(scope="Projected opaque body only. Tests the nearest back-facing hit more than 2 mm ahead of any front-facing hit. No opacity maps or game shader.",
      summaries={k:agg(k)for k in list(rows[0])[3:]},hotspots=sorted(zones,key=lambda g:-g['area_m2'])[:35],views=rows),tally
def main(root,dest,rx='.',size=512):
    for k,row in sorted(j(root/'index.json').items()):
        if not re.search(rx,k):continue
        f=dest/(k+'.json')
        if not f.exists():
            ms=[mesh(root/'cache'/k/(row['base']+s+'.fbx.npz'))for s in ('','_LOD1','_LOD2')]
            z,_=probe(ms,int(size));save(f,z)
        a=j(f)['summaries']
        print(k,*[x for r in a.values()for x in r['mean']],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*sys.argv[3:])
