from geo import *
import shapely as sh
def ground(a,threshold=.005):
 t=a.tri;n=normal(t)
 mask=(np.abs(t[:,:,2]).max(1)<=threshold)&(n[:,2]<-.90)
 polys=sh.polygons(t[mask,:,:2])
 return np.flatnonzero(mask),sh.set_precision(sh.union_all(polys,grid_size=.0001),.0001).simplify(.00012)
def parts2(poly):
 return sorted((g for g in sh.get_parts(poly) if isinstance(g,sh.Polygon)and g.area>1.e-7),key=lambda g:-g.area)
def clip(a,b):return sh.difference(a,b,grid_size=.0001).simplify(.00015)
def meshes(d,k):return [readmesh(d,k,t)for t in range(3)]
def bands2(d,k,full=False):
 ms=meshes(d,k);g=[ground(m)for m in ms]
 ng,mg,fg=[r[1]for r in g]
 add=clip(mg,fg)
 print(k,[(len(f),round(s.area,2),len(parts2(s)))for f,s in g],'diff NM',round(sh.symmetric_difference(ng,mg).area,3),'remaining',500-len(ms[2].t))
 for tag,part in [('add',add),('remove',clip(fg,mg))]:
    shapes=parts2(part)
    print(tag,len(shapes),round(part.area,3),sum(len(sh.get_parts(sh.constrained_delaunay_triangles(p)))for p in shapes),[(round(q.area,3),len(q.exterior.coords)-1,len(q.interiors)) for q in shapes[:10]])
    if full:
        for q in shapes[:7]:
            print(q.area,sh.to_wkt(q.simplify(.01),rounding_precision=4)[:570])
if __name__=='__main__':
 d=P(sys.argv[1])
 for k in sys.argv[2:]:bands2(d,key(k),len(sys.argv)<=3)
