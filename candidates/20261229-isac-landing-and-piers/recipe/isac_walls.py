"""Clip the opaque same-plane masonry joins. Reuse each face's own linear interpolation for the remaining area."""
from geo import *
from roof_atlas import Image,texture
from institute_stitch import resolve
from guard8 import unsafe
import shapely as sh
def triangles(region):
    parts=sh.get_parts(sh.constrained_delaunay_triangles(region))
    if not len(parts):return np.zeros((0,3,2))
    return sh.get_coordinates(sh.orient_polygons(parts)).reshape(-1,4,2)[:,:3]
def walls(a,drop,t,q,rec):
    if a.level==2:return drop,t,q
    assert Image.open(texture(a,'BaseColor')).mode=='RGB'
    from types import SimpleNamespace
    origin=a
    old=np.delete(np.arange(len(a.tri)),drop)
    deviation=np.linalg.norm(flat(a.tri[old])-a.n[old],axis=2).max()
    assert deviation<.0006
    rec['original_max_normal_error']=float(deviation)
    a=SimpleNamespace(tri=np.vstack([a.tri[old],t]),q=np.vstack([a.q[old],q]),level=a.level)
    excluded=set()
    T=a.tri.round(4);n=normal(a.tri)
    # Restrict work to known masonry and roof stations. Exclude the landing replacement.
    records=[];omit=[];arr=[];uv=[]
    for ax,z in [(2,0.),(2,13.2),(2,14.5),(2,14.2),(1,-6.4),(1,-18.4),(1,16.8),(1,28.8),(1,26.95),(1,28.85),(1,16.50),(1,29.90),(0,-31.10),(0,31.10),(0,27.85),(0,-27.85),(2,.50)]:
        face=np.flatnonzero((T[:,:,ax]==z).all(1)&(abs(n[:,ax])>.999999))
        face=[int(f)for f in face if f not in excluded]
        tri=np.delete(T,ax,2)
        f={i:sh.Polygon(tri[i])for i in face}
        sides={s:sorted([i for i in face if s*n[i,ax]>0],key=lambda i:(f[i].area,i)) for s in (-1,1)}
        union={s:sh.union_all([f[i]for i in v],grid_size=1e-7)for s,v in sides.items()}
        cut=sh.intersection(union[-1],union[1],grid_size=1e-7).buffer(0).simplify(.000001)
        pair=dict(axis=ax,station=z,removed_both_m2=round(cut.area,6),one_side_m2=0.,surviving={},adjusted=[])
        for s,seq in sides.items():
            seen=sh.Polygon();kept=0.
            for i in seq:
                p=f[i]
                x=sh.difference(sh.difference(p,seen,grid_size=1.e-7),cut,grid_size=1.e-7)
                seen=sh.union(seen,p,grid_size=1.e-7)
                if p.area-x.area<.0000002:
                    kept+=p.area;continue
                x=x.simplify(.0000002)
                cells=triangles(x)
                kept+=x.area
                assert abs(sh.area(sh.polygons(cells)).sum()-x.area)<.000002
                omit.append(i)
                if not len(cells):continue
                R=np.c_[tri[i],np.ones(3)];L=np.concatenate([cells,np.ones((*cells.shape[:2],1))],2)@np.linalg.inv(R)
                if np.linalg.det(R)<0:L=L[:,::-1]
                g=L@a.tri[i];charts=L@a.q[i]
                if unsafe(charts).any():
                    print('unsafe',a.level,ax,z,i,sh.area(sh.polygons(cells))[unsafe(charts)],charts[unsafe(charts)][:1])
                assert (normal(g)@n[i]).min()>.99999
                arr.extend(g);uv.extend(charts)
            err=abs(kept+cut.area-union[s].area)
            assert err<.00005,(ax,z,s,err)
            pair["one_side_m2"]+=round(sum(f[i].area for i in seq)-union[s].area,7)
            pair["surviving"][str(s)]=round(kept,6)
        records.append(pair)
    rec['stations']=records
    keep=np.delete(np.arange(len(a.tri)),omit)
    t,q,rec["stitch"]=resolve(np.vstack([a.tri[keep],arr]),np.vstack([a.q[keep],uv]))
    print(rec['stitch'])
    order=np.lexsort(tuple(q.mean(1).T)+tuple(normal(t).round(4).T))
    t=t[order];q=q[order]
    return np.arange(len(origin.tri)),t,q
if __name__=='__main__':
    from isac_steps import apply
    apply(*map(P,sys.argv[1:3]),extra=walls)
