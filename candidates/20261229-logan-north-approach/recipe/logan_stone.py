"""Trim the north approach against itself and the existing wing. Preserve original texture projections."""
from logan_compact import *
from plane_clip import triangulate
from guard8 import unsafe
import shapely as sh
def paving(a):
    ix=a.group(4597,4611,4617)
    g=a.tri[ix].round(4);uv=a.q[ix]
    # Keep only the boundary of the union. The wing already has a sole at z = 0.
    shell=unite([steps(a),measured(a,0)])
    x=extract(shell).round(4)
    n=normal(x).round(5)
    pieces=[];charts=[];moves=[];taken={}
    for i,r in enumerate(g):
        vec=normal(r[None])[0].round(5)
        ax=int(abs(vec).argmax());coord=r[0,ax];s=int(vec[ax])
        mask=((x[:,:,ax]==coord).all(1))&(n[:,ax]==s)
        tri=np.delete(r,ax,1)
        face=sh.Polygon(tri)
        if not mask.any():continue
        shape=sh.union_all(sh.polygons(np.delete(x[mask],ax,2)),grid_size=.0000001).simplify(.0000001)
        if ax==2 and coord==0:shape=shape.difference(sh.box(-36.975,-45.735,-5.975,45.265))
        index=ax,s,float(coord)
        p=face.intersection(shape).difference(taken.get(index,sh.Polygon())).buffer(0)
        if p.is_empty or p.area<.0000001:continue
        taken[index]=sh.union(p,taken.get(index,sh.Polygon()),grid_size=.0000001)
        t=triangulate(p.simplify(.000001))
        c=np.c_[tri,np.ones(3)]
        L=np.concatenate([t,np.ones((*t.shape[:2],1))],2)@np.linalg.inv(c)
        if np.linalg.det(c)<0:L=L[:,::-1]
        new=L@r;qs=L@uv[i]
        assert (normal(new)@vec>.99999).all() and not unsafe(qs).any(),(ix[i],new,qs)
        pieces.extend(new);charts.extend(qs);moves.append([int(ix[i]),len(new)])
    T=np.array(pieces);Q=np.array(charts)
    assert len(T)>30 and len(T)<150
    assert not any(z['count']for z in test(soup(T)).values())
    return T,Q,dict(original_faces=len(ix),retained=len(T),sources=moves)
if __name__=='__main__':print(paving(asset(P('v199'),K,0))[2]['retained'])
