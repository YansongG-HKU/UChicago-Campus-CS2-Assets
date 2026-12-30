"""Map LOD1/2 _Win samples into LOD0 in UV space. Verify normal-line ambiguity and physical offsets."""
import numpy as np,shapely
from pathlib import Path
from window_match import data,corr
from rays import points,samples4
from review import j,save
import sys,re

def compute(source,near):
    w=samples4()
    target,dist,err,mass=corr(source,near)
    P,N,_=points(source,w)
    uv=np.einsum('ij,kjl->kil',w,source.uv).reshape(-1,2)
    issue=(target<0)|(err>1.e-4)
    absent=target<0
    def area(m):return round(float(mass[m].sum()),5)
    def count(m):return int(np.sum(m))
    def stat(m):return dict(area_m2=area(m),count=count(m))
    # UV lookup handles multiple superimposed faces, reversed splits, and lateral movement.
    # All reported distances are diagnostic, not a model-to-survey transform.
    ids=np.flatnonzero(issue)
    duv=near.uv[:,1:]-near.uv[:,:1]
    good=abs(np.linalg.det(duv))>1e-13
    inv=np.zeros_like(duv,dtype=np.float64)
    inv[good]=np.linalg.inv(duv[good].astype('f8'))
    candidates=shapely.STRtree(shapely.polygons(near.uv))
    n=len(P)
    nearest=np.full(n,np.inf);local=np.full(n,np.inf);shift=np.full(n,np.inf);angle=np.zeros(n)
    take=np.full(n,-1,int)
    for i0 in range(0,len(ids),768):
        part=ids[i0:i0+768]
        q=uv[part]
        x,y=q.T
        i,b=candidates.query(shapely.box(x-.000002,y-.000002,x+.000002,y+.000002))
        a=part[i]
        ab=((uv[a]-near.uv[b,0])[:,None,:]@inv[b])[:,0]
        weights=np.column_stack((1.-ab.sum(1),ab))
        legal=(weights.min(1)>=-.0002)&good[b]
        a,b,weights=a[legal],b[legal],weights[legal]
        delta=np.einsum('ij,ijk->ik',weights,near.tri[b])-P[a]
        mag=np.linalg.norm(delta,axis=1)
        cos=np.sum(near.n[b]*N[a],axis=1)
        normal=(delta*N[a]).sum(1)
        tang=np.linalg.norm(delta-normal[:,None]*N[a],axis=1)
        cost=tang+np.abs(normal)*.005+np.maximum(0.,.98-cos)*2
        order=np.lexsort((cost,a))
        sel=order[np.r_[True,np.diff(a[order])!=0]] if len(order) else order
        chosen=a[sel]
        take[chosen]=b[sel]
        nearest[chosen]=mag[sel]
        shift[chosen]=normal[sel]
        local[chosen]=tang[sel]
        angle[chosen]=cos[sel]
    exists=take>=0
    same=exists&(angle>=.95)&(nearest<=2.1)&(local<.003)
    aligned=exists&(angle>=.9)&(nearest<=2.1)&(local<.05)
    translated=exists&(angle>=.8)&(nearest<=2.1)
    areas=[issue&~exists,issue&exists&~translated,issue&translated&~aligned,issue&aligned&~same,issue&same]
    return dict(total=stat(np.ones(n,bool)),first_miss=stat(absent),first_uv_mismatch=stat(issue&~absent),bins=[stat(m) for m in areas]),(P,N,uv,target,dist,err,mass,take,nearest,local,shift,angle,areas)
def main(root,dst,rx):
 for k,row in j(root/'index.json').items():
    if not re.search(rx,k) or row['base']+'_Win.fbx' not in row['final']:continue
    out=dst/(k+'.json')
    if out.exists():continue
    near=data(root/'cache',k,row['base'],0)[1]
    outdata={}
    for l in [1,2]:
        win=data(root/'cache',k,row['base'],l)[1]
        info,x=compute(win,near)
        outdata[str(l)]=info
        if sum(y['count'] for y in info['bins'])>0:
            print(k.split('/')[1],l,*[round(y['area_m2'],2) for y in info['bins']],flush=True)
    save(out,outdata)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),sys.argv[3])
