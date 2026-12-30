from base_footprint import *
from rock_ribs import gather,join_ends
from surface import topology
def pieces(a):
 groups={}
 errors=Counter()
 for g,s in sorted(a.groups.items()):
    h=np.ptp(a.tri[s],axis=(0,1))
    if len(s)not in (12,36,48,60,144,180):continue
    n=len(s)
    if n==12:continue
    try:u=gather(a,g)
    except (AssertionError,ValueError,KeyError,IndexError)as e:
        errors[(n,repr(e)[:46])]+=1;continue
    if u:groups[g]=u
 print(len(groups),Counter(len(a.groups[g])for g in groups),errors.most_common(9),flush=True)
 return groups
