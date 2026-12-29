"""Remove paired, opaque interfaces at the court seam and the roof springing, preserving chart gradients."""
from geo import *
from guard8 import unsafe
import shapely as sh
from roof_atlas import texture, Image, weights, sample
def carve(a):
    out=[];charts=[];drop=[];log=[]
    for ax,level in ((1,-6.4),(2,13.2)):
        n=normal(a.tri)
        face=(abs(a.tri[:,:,ax]-level).max(1)<.00005)&(abs(n[:,ax])>.9999)
        groups=([[13,114],[30,127]] if ax==1 else
            [[23,122],[33,130],[86,173],[5,108],[15,116],[24,123],[34,131],[35,132],[91,176]])
        ids=np.r_[tuple(groups)];assert np.all(face[ids])
        alpha=np.asarray(Image.open(texture(a,'BaseColor')))[:,:,3:]
        val=sample(alpha,(weights(29)@a.q[ids]).reshape(-1,2),'Normal')
        assert val.min()>254.99
        polys=[];maps=[];sides=[]
        for pair in groups:
            uv=a.q[pair].reshape(-1,2)
            tri=a.tri[pair].round(4)
            xy=np.delete(tri,ax,2)
            p=sh.union_all(sh.polygons(xy))
            mat=np.c_[xy.reshape(-1,2),np.ones(6)]
            m=np.linalg.lstsq(mat,uv,rcond=None)[0]
            assert abs(mat@m-uv).max()<.0000002
            polys.append(p);maps.append(m);sides.append(np.sign(n[pair[0],ax]))
        sides=np.array(sides)
        inv={s:sh.union_all([p for p,c in zip(polys,sides)if c==-s])for s in (-1,1)}
        common=inv[-1].intersection(inv[1])
        assert abs(common.area-(272.58 if ax==1 else 1198.2))<.00001
        for pair,p,m,s in zip(groups,polys,maps,sides):
            rem=p.difference(inv[s]).simplify(.00001,preserve_topology=True)
            drop.extend(pair)
            if rem.is_empty:continue
            z=sh.constrained_delaunay_triangles(rem)
            assert abs(z.area-rem.area)<.00001
            for g in z.geoms:
                t=np.array(g.exterior.coords)[:3]
                rr=np.insert(t,ax,level,axis=1)
                q=np.c_[t,np.ones(len(t))]@m
                if normal(rr[None])[0,ax]*s<0:rr=rr[::-1];q=q[::-1]
                out.append(rr);charts.append(q)
        log.append(dict(axis=ax,level=level,pairs=groups,overlap_m2=round(common.area,6),alpha_rays=len(val)))
    return np.array(drop),np.array(out),np.array(charts),log
