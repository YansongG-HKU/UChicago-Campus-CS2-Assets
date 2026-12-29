"""Inspect cable ends against all OTHER non-cable faces, at both ends."""
from geo import *
from building_parts import soup
from edge_class import impacts
def endpoints(m):
    tags=group(m);legs={};tri=m.tri
    for g,s in m.groups.items():
        t=tri[s];lo,hi=bounds(t)
        if hi[2]<18.0 or hi[0]-lo[0]<8. or len(s)>50:continue
        q=np.unique(t.reshape(-1,3),axis=0)
        if len(s)==24 and lo[0]>12.:
            pick=[q[q[:,0]<14.],q[q[:,0]>29.]]
        else:pick=[q[q[:,2]<lo[2]+.35]]
        pick.append(q[q[:,2]>hi[2]-.4])
        legs[g]=[q.mean(0)for q in pick]
    if not legs:return []
    inwire=np.isin(tags,list(legs))
    parts=soup(tri[inwire]);fixed=soup(tri[~inwire]);ids=tags[inwire]
    a,b,x=impacts(parts,fixed,.00001)
    c,d,y=impacts(fixed,parts,.00001)
    lines=np.r_[ids[a],ids[d]];pt=np.r_[x,y]
    out=[]
    for g,points in legs.items():
        u=pt[lines==g]
        for j,q in enumerate(points):
            dist=np.linalg.norm(u-q,axis=1).min(initial=999.)
            lower=j<len(points)-1
            if lower and q[0]<-24. and q[1]>-31.5:
                # Inside the existing full-height opaque service wing. Require
                # intersection with the opaque envelope on the way to the mast.
                typ='wing'
                ok=dist<11.
            elif lower and q[2]<.001:
                typ='grade';ok=abs(q[2])<.00005
            else:
                typ='end' if lower else 'mast'
                ok=dist<.41
            out.append(dict(first=int(g),at=typ,m=q.round(5).tolist(),nearest_edge_intersection_m=round(float(dist),6),seated=bool(ok)))
    return out
if __name__=='__main__':
 k=key('RatnerAthletics')
 for d in sys.argv[1:]:
    for l in range(3):
        r=endpoints(readmesh(d,k,l));kinds=Counter((x['at'],x['seated'])for x in r)
        print(d,l,len(r),dict(kinds))
        for typ in ['end','mast','wing']:
            print(typ,[(x['first'],x['m'],x['nearest_edge_intersection_m'])for x in r if x['at']==typ and not x['seated']][:3])
