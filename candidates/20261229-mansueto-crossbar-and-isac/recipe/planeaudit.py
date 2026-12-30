"""Fast plane-binned comparison for verification of actual imported opaque triangles."""
from geo import *
import shapely as sh
def test(m,eps=.0001):
 n=m.n;axis=abs(n).argmax(1);s=np.sign(n[np.arange(len(n)),axis]);q=n*s[:,None]
 d=(m.tri[:,0]*q).sum(1)
 groups=np.rint(np.c_[q*1.e5,d/eps]).astype('i8')
 _,seq,c=np.unique(groups,axis=0,return_inverse=True,return_counts=True)
 a=[];o=[]
 order=np.argsort(seq,kind='stable');j=0
 for size in c:
    if size>1:
        ii=order[j:j+size];ax=axis[ii[0]]
        p=sh.polygons(np.delete(m.tri[ii],ax,axis=2))
        l,h=sh.STRtree(p).query(p);use=l<h
        if use.any():
            l=l[use];h=h[use];ar=sh.area(sh.intersection(p[l],p[h]))/q[ii[0],ax]
            use=ar>1e-7
            for z,x,y in zip(ar[use],ii[l[use]],ii[h[use]]):
                (a if s[x]==s[y] else o).append((float(z),int(x),int(y)))
    j+=size
 return {k:dict(count=len(ov),pairwise_m2=sum(z[0]for z in ov),pairs=sorted(ov,reverse=True))for k,ov in [('same',a),('opposed',o)]}
if __name__=='__main__':
 for folder in sys.argv[2:]:
    for l in range(3):
        p=P(folder)/'planes'/(key(sys.argv[1])+str(l)+'.json')
        if p.exists():continue
        result=test(readmesh(folder,sys.argv[1],l));savej(p,result)
        print(folder,l,*[(r['count'],round(r['pairwise_m2'],4),r['pairs'][:1])for r in result.values()],flush=True)
