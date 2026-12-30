"""Measure coincident wall backs at source precision and isolate true coverage."""
from st_arch import *
import shapely as sh
from plane_clip import triangulate
from opaque_trim import regions
def back(m):
    n=normal(m.tri);g=np.empty(len(n),int)
    for i,v in m.groups.items():g[v]=i
    detail=defaultdict(list);R=[];rec=[]
    lo,hi=m.tri.min(1),m.tri.max(1)
    for a,edge,direction in ((0,11.405,-1),(0,-10.295,1),(1,-23.515,1),(1,29.825,-1),(0,-10.245,1)):
        mask=np.flatnonzero((abs(lo[:,a]-edge)<.00002)&(abs(hi[:,a]-edge)<.00002))
        ts=np.roll(m.tri[mask],2-a,axis=2)[:,:,:2]
        poly=sh.polygons(ts)
        base=sh.union_all(poly[(g[mask]==0)&(n[mask,a]*direction<-.99)],grid_size=.00001)
        for i in np.unique(g[mask]):
            if i==0:continue
            z=m.groups[i]
            if not (len(z) in (28,60,72)or edge==-10.245):continue
            if edge==-10.245 and len(z)!=12:continue
            L=mask[(g[mask]==i)&(n[mask,a]*direction>.999)]
            if not len(L):continue
            for ix in L:
                P=sh.Polygon(np.roll(m.tri[ix],2-a,axis=1)[:,:2])
                diff=sh.difference(P,base,grid_size=.00001)
                note='step' if edge==-10.245 else 'outer' if diff.area>.0002 else 'covered'
                if note=='outer'and diff.area<P.area-.0001:note='partial'
                if note=="covered":
                    R.append(int(ix));rec.append(dict(face=int(ix),part=int(i),reason=note,m2=float(P.area),unmatched=float(diff.area)))
                detail[(i,len(z),edge)].append((note,diff.area,P.area,ix))
    return R,rec,detail
