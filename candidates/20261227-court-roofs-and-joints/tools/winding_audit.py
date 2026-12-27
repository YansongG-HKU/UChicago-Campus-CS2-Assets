"""Screen consistently wound islands where a complete perimeter is reversed relative to adjoining faces."""
from components import weld
from pathlib import Path
from rays import Mesh,points,samples4
from review import j,save
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import numpy as np,sys,re
def incidence(p,t,eps=.00001):
    _,f=weld(p,t,eps)
    a=f.ravel().astype('i8');b=np.roll(f,-1,1).ravel()
    u=np.minimum(a,b)*(int(f.max())+1)+np.maximum(a,b)
    k,ix,c=np.unique(u,return_index=True,return_counts=True)
    ix=np.argsort(u,kind='stable');idx=np.cumsum(c)[c==2]
    pairs=np.c_[ix[idx-2],ix[idx-1]]
    mask=(a[pairs[:,0]]<b[pairs[:,0]])==(a[pairs[:,1]]<b[pairs[:,1]])
    return pairs[mask]//3,pairs[~mask]//3
def split(p,t):
    bad,ok=incidence(p,t)
    if not len(bad):return {},bad
    graph=coo_matrix((np.ones(len(ok)),tuple(ok.T)),shape=(len(t),len(t)))
    _,g=connected_components(graph,directed=False)
    n=np.bincount(g)
    orderbad=g[bad]
    x,y=orderbad.T
    ux=np.unique(orderbad.ravel())
    small=ux[np.argsort(n[ux])]
    out={}
    for k in small:
        payload=(x==k)|(y==k)
        if np.sum(payload)<2:continue
        opposite=np.unique(orderbad[payload]);opposite=opposite[opposite!=k]
        if len(opposite)==0 or n[k]>=np.min(n[opposite]):continue
        if np.any((x==k)&(y==k)):continue
        ids=np.flatnonzero(g==k)
        out[int(ids[0])]=(ids,int(payload.sum()))
    return out,bad
def orientation(src,dst,ix,tol=.00025):
    w=samples4();p,n,r=points(Mesh(src.p,src.t[ix]),w)
    signs=[]
    for s in (1.,-1.):
        i,d,_=dst.cast(p+s*n*tol,-s*n)
        dot=(dst.n[i]*n).sum(1)
        signs.append(np.where((i>=0)&(abs(d-tol)<.00015)&(abs(dot)>.995),np.sign(dot),0.))
    A,B=signs;flip=((A<0)|(B<0))&(A<=0)&(B<=0)
    same=((A>0)|(B>0))&(A>=0)&(B>=0)
    return flip.reshape(-1,len(w)).sum(1),same.reshape(-1,len(w)).sum(1)
def candidates(near,m):
    cases,bad=split(m.p,m.t);marks=[]
    if cases:
        ids=np.concatenate([t[0]for t in cases.values()])
        F,S=orientation(m,near,ids)
        i=0
        for g,num in cases.values():
            j0=i+len(g)
            z=m.tri[g]
            marks.append(dict(first=int(g.min()),count=len(g),borders=num,area_m2=round(float(m.area[g].sum()),6),
                rev=int(F[i:j0].sum()),same=int(S[i:j0].sum()),fully_reversed=int((F[i:j0]==4).sum()),
                bounds_m=[z.min((0,1)).round(4).tolist(),z.max((0,1)).round(4).tolist()]))
            i=j0
    return dict(bad_pairs=len(bad),marks=marks)
def audit(src,out,rx='.'):
    for k,r in sorted(j(src/'index.json').items()):
        if not re.search(rx,k):continue
        f=out/(k+'.json')
        if not f.exists():
            a,b,c=[Mesh.read(src/'cache'/k/(r['base']+s+'.fbx.npz'))for s in ('','_LOD1','_LOD2')]
            q=dict(near_bad=len(incidence(a.p,a.t)[0]),middle=candidates(a,b),far=candidates(a,c))
            save(f,q)
        q=j(f)
        def digest(row):
            return (row['bad_pairs'],len(row['marks']),sum(x['count'] for x in row['marks']if x['rev']==4*x['count']))
        fields=[q['near_bad'],*digest(q['middle']),*digest(q['far'])]
        if any(fields):print(k,*fields,flush=True)
if __name__=='__main__':audit(*map(Path,sys.argv[1:3]),*sys.argv[3:])
