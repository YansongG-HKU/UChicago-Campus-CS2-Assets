from base_footprint import *
from rek_belts import bodies,candidates
from support_scan import clusters
from visibility import Wgrid
from surface import *
from planeaudit import test
from scipy.spatial.distance import cdist
def splitoff(a):
    b,seq=bodies(a)
    know={v:i for i,f in a.groups.items()for v in f}
    sub={}
    for first,ix in seq.items():
        c,ds,n,lo,hi,*rest=candidates(a.tri,ix,b)
        t=a.tri[ix]
        if not c:
            x,y=bounds(t)
            # Horizontal direction for a narrow vertical handle at entrance
            # and for jamb ribs in front of the main south gable.
            assert max(y[1],x[1])<-38.48 and len(ix)==12,(first,x,y)
            n=np.array([0.,-1.,0.])
        for g in {know[int(i)]for i in ix}:
            s=a.groups[g];assert np.isin(s,ix).all()
            sub[g]=first,n
    return b,sub
def show(d,l):
    a=asset(d,B,l);b,sub=splitoff(a);freq=defaultdict(list)
    for j,(first,n)in sub.items():
        s=a.groups[j];v=a.tri[s].reshape(-1,3)
        dep=np.unique((v@n).round(5))
        q=tuple((dep-dep[0]).round(3))
        freq[(len(s),q)].append(j)
    print('parts',l,len(sub),len(freq),flush=True)
    for (n,dp),items in sorted(freq.items(),key=lambda m:-len(m[1])):
        g=items[0]
        print(len(items),n,g,len(dp),[float(x) for x in dp[:6]],desc(a.tri[a.groups[g]]),flush=True)
if __name__=='__main__':
 for l in (1,0):show(P(sys.argv[1]),l)
