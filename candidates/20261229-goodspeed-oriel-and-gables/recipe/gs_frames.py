from geo import *
from building_parts import soup
from visibility_street import exposure
from edge_class import impacts,edge_score
from components import components
K=key('GoodspeedHall')
def impacts_opaque(body,w):
    f,i,q=impacts(body,w);z=edge_score(w,i,q)
    a,b,p=impacts(w,body)
    return np.unique(np.r_[f[z>.001],b])
def candidates(a):
    # Four-sided outer jambs and upper moulding. Keep the window transoms separate.
    entries=[]
    for g,idx in a.groups.items():
        lo,hi=bounds(a.tri[idx])
        if len(idx) not in (12,36,48)or lo[2]<1 or hi[2]>13.:continue
        if lo[0]<-6.88 or hi[0]>-6.61 or hi[0]<-6.75 and len(idx)==12:continue
        if not(2.5<lo[1]<6. and 4.28<hi[1]<7.08):continue
        if hi[0]>-6.7 and len(idx)==12:continue
        entries.append(int(g))
    return entries
