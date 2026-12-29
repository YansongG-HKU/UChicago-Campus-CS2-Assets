from geo import *
def isolated(m):
 ids=tags(m.tri,(.001,))[0]
 best=Counter();sample={}
 for i in np.unique(ids):
    ix=np.flatnonzero(ids==i);p=m.tri[ix];lo,hi=bounds(p)
    if lo[2]<.015:continue
    k=(len(ix),*np.round(sorted(hi[:2]-lo[:2]),3),round(float(hi[2]-lo[2]),3))
    best[k]+=1;sample.setdefault(k,[]).append((i,np.round(lo,4),np.round(hi,4)))
 for k,n in best.most_common():
    g,lo,hi=sample[k][0]
    print(n,'x',k[0],'e.g.',g,*lo,*hi)
if __name__=='__main__':isolated(readmesh(P(sys.argv[1]),key(sys.argv[2]),int(sys.argv[3])))
