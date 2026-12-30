"""Locate coincident same-facing plates; test centroid access from above grade before considering a repair."""
from pathlib import Path
from rays import Mesh,unit
from review import j,save
import numpy as np,shapely as s,re,sys
def pairs(m,eps=.0001,small=1.e-6):
    normal=m.n
    main=abs(normal).argmax(1)
    off=np.einsum('ij,ij->i',m.tri[:,0],normal)
    u=np.rint(np.c_[normal*1.e5,off/eps]).astype('i8')
    _,seq,count=np.unique(u,axis=0,return_inverse=True,return_counts=True)
    order=np.argsort(seq.ravel(),kind='stable');borders=np.r_[0,np.cumsum(count)]
    a=[];b=[];size=[];points=[]
    for r in np.where(count>1)[0]:
        ids=order[borders[r]:borders[r+1]];ax=main[ids[0]]
        p=s.polygons(np.delete(m.tri[ids],ax,axis=2))
        table=s.STRtree(p)
        for start in range(0,len(ids),512):
            i,k=table.query(p[start:start+512]);i+=start
            valid=i<k
            if not valid.any():continue
            i,k=i[valid],k[valid]
            q=s.intersection(p[i],p[k]);area=s.area(q)/abs(normal[ids[0],ax])
            ok=area>small
            if not ok.any():continue
            L=ids[i[ok]];c=s.get_coordinates(s.centroid(q[ok]))
            z=(off[L]-np.sum(np.delete(normal[L],ax,axis=1)*c,axis=1))/normal[L,ax]
            points.append(np.insert(c,ax,z,axis=1))
            a.append(L);b.append(ids[k[ok]]);size.append(area[ok])
    if not a:return np.empty((0,3)),np.zeros(0,int),np.zeros(0,int),np.zeros(0)
    return np.vstack(points),np.concatenate(a),np.concatenate(b),np.concatenate(size)
def inspect(m):
    p,i,k,A=pairs(m)
    n=m.n[i]
    x=unit(np.cross(n,np.eye(3)[np.argmin(abs(n),axis=1)]));y=np.cross(n,x)
    hits=np.zeros(len(p),int);front=np.zeros(len(p),bool)
    if len(p):
        for u,v in [(0,0),(.78,0),(-.78,0),(0,.78),(0,-.78),(1.4,1.4),(-1.4,1.4),(-1.4,-1.4),(1.4,-1.4)]:
            ray=unit(n+u*x+v*y)
            t,d,_=m.cast(p+.00075*n,ray)
            clear=(t<0)&(ray[:,2]>=-.0002)&(p[:,2]>=-.05)
            hits+=clear
            if u==v==0:front=clear
    v=hits>0;by_area=np.argsort(-A*v)
    record=dict(incidences=len(i),pairwise_m2=round(float(A.sum()),6),centers_exposed=int(v.sum()),area_of_exposed_pairs_m2=round(float(A[v].sum()),6),
             normal_exposed=int(front.sum()),area_normal_m2=round(float(A[front].sum()),6),largest=[])
    for j0 in by_area[:min(v.sum(),35)]:
        record['largest'].append([round(float(A[j0]),6),int(i[j0]),int(k[j0]),p[j0].round(5).tolist(),int(hits[j0])])
    return record,(p,i,k,A,hits)
def run(root,out,rx='.'):
    for k,r in sorted(j(root/'index.json').items()):
        if not re.search(rx,k):continue
        f=out/(k+'.json')
        if f.is_file():rec=j(f)
        else:
            rec=[]
            for suffix in ('','_LOD1','_LOD2'):
                m=Mesh.read(root/'cache'/k/(r['base']+suffix+'.fbx.npz'))
                rec.append(inspect(m)[0]);del m
            save(f,rec)
        print(k,*[r['centers_exposed']for r in rec],*[r['area_of_exposed_pairs_m2']for r in rec],flush=True)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:])
