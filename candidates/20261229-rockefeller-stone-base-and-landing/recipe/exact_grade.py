"""Horizontal contact from imported geometry. Compare only existing downward covers and wall bases."""
from geo import *
import shapely as sh
def shape(m):
    down=m.n[:,2]<-.99;up=m.n[:,2]>.99
    at=np.abs(m.tri[:,:,2]).max(1)<.00006
    mask=down&at
    if not mask.any():return sh.Polygon()
    return sh.union_all(sh.polygons(m.tri[mask,:,:2].round(4)),grid_size=.0001).simplify(.00015)
def contact(d,k):
    ms=[readmesh(d,k,l)for l in range(3)]
    A,B,C=(shape(m)for m in ms)
    for l,(m,a)in enumerate(zip(ms,(A,B,C))):
        u=sh.get_parts(a)
        print(k,l,len(m.t),round(a.area,3),a.is_valid,(len(u)if len(u)else 0),sh.get_num_coordinates(a),tuple(round(x,4)for x in a.bounds),f'miss +extra {(A-a).area:.4f} {(a-A).area:.4f}',flush=True)
        if l==1:continue
        for p in sorted(u,key=lambda x:-x.area)[:3]:
            print('  region',round(p.area,3),len(p.interiors),len(p.exterior.coords),*np.round(p.bounds,4))
        z=m.tri[:,:,2].round(3)
        print('  base z',Counter(z[z.min(1)==0].max(1).tolist()).most_common(6),'horizontal',Counter(z[np.ptp(z,axis=1)==0][:,0].tolist()).most_common(6),flush=True)
    return ms,A,B,C
if __name__=='__main__':
 for k in sys.argv[2:]:contact(P(sys.argv[1]),key(k))
