"""Exact triangle intersection in one projected plane, separating contact pairs from same-facing overlap."""
from pathlib import Path
from review import j,save
from rays import Mesh
import numpy as np,shapely,sys,re
def check(m,eps=1.e-4):
    n=m.n
    axis=abs(n).argmax(1);s=np.sign(n[np.arange(len(n)),axis])
    q=n*s[:,None]
    d=(m.tri[:,0]*q).sum(1)
    groups=np.rint(np.c_[q*1.e5,d/eps]).astype('i8')
    _,seq,c=np.unique(groups,axis=0,return_inverse=True,return_counts=True)
    seq=seq.ravel()
    same=[];opp=[]
    for key in np.flatnonzero(c>1):
        ii=np.flatnonzero(seq==key)
        ax=axis[ii[0]]
        p=shapely.polygons(np.delete(m.tri[ii],ax,axis=2))
        a,b=shapely.STRtree(p).query(p)
        use=a<b
        if not use.any():continue
        a=a[use];b=b[use]
        ar=shapely.area(shapely.intersection(p[a],p[b]))/q[ii[0],ax]
        for g in np.flatnonzero(ar>1.e-6):
            i=int(ii[a[g]]);j0=int(ii[b[g]])
            (same if s[i]==s[j0] else opp).append((round(float(ar[g]),7),i,j0))
    def z(p):
        return dict(count=len(p),pairwise_m2=round(sum(t[0]for t in p),6),largest=sorted(p,reverse=True)[:12])
    return dict(same=z(same),opposed=z(opp))
def main(root,out,rx='.'):
    for k,row in j(root/'index.json').items():
        if not re.search(rx,k):continue
        f=out/(k+'.json')
        if not f.exists():save(f,check(Mesh.read(root/'cache'/k/(row['base']+'_LOD2.fbx.npz'))))
        d=j(f)
        print(k,d['same']['count'],d['same']['pairwise_m2'],d['opposed']['count'],d['opposed']['pairwise_m2'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*sys.argv[3:])
