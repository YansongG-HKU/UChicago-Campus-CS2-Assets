from geo import *
from building_parts import soup
from support_scan import tags
from collections import defaultdict
def loose(a):
 t=a.tri
 L=tags(t,(.001,))[0]
 aff=set(L[t[:,:,2].min(1)<.011])
 mask=np.isin(L,list(aff))
 S=np.argsort(L,kind='stable')
 c=np.r_[0,np.flatnonzero(np.diff(L[S]))+1,len(S)]
 return mask,[S[i:x] for i,x in zip(c,c[1:]) if not mask[S[i]]]
def axis(tri):
 m=tri.reshape(-1,3)[:,:2]
 x=m.mean(0)
 D=np.linalg.eigh((m-x).T@(m-x))[1]
 return D[:,0]
def rail(d,k,l):
 a=asset(d,k,l);built,free=loose(a)
 G=group(a);W=readmesh(d,k,l,'_Win');h=group(W)if W else None
 H=Counter();S=Counter();examples={}
 for ix in free:
    t=a.tri[ix];lo,hi=bounds(t)
    n=axis(t);d1=t.reshape(-1,3)[:,:2]@n
    sign=np.sign((t.mean((0,1))[:2])@n)
    groups=np.unique(G[ix])
    cells=tuple(sorted([len(a.groups[i])for i in groups]))
    tag=(len(ix),cells[:12])
    H[tag]+=1;S[tag]+=1
    if tag not in examples:
        members=[(int(i),len(a.groups[i]),desc(a.tri[a.groups[i]]))for i in groups[:6]]
        examples[tag]=(lo.round(3),hi.round(3),np.round(n,5).tolist(),members)
 print(k,l,'loose',len(free),'shapes',len(H))
 for key,count in H.most_common(8):
    lo,hi,n,mem=examples[key]
    print(count,key,lo,hi,n)
    print('   ',mem[:4])
if __name__=='__main__':
 for k in sys.argv[2:]:
    for l in [1,0]:rail(P(sys.argv[1]),key(k),l)
