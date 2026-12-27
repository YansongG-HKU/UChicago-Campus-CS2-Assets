"""Seat the back edge of existing ornamental courses, leaving their fronts, ends and UVs alone."""
from surface import flat
from course_scan import inspect
from components import components
from rays import Mesh
import numpy as np
counts={'FosterHall':15,'GreenHall':30,'BeecherHall':18,'KellyHall':18}
def select(name,m):
    found=[r for r in inspect(m) if abs(r['width']-.220)<.00015 and r['hits_at_40mm']>=28 and r['length']>1.]
    assert len(found)==counts[name],(name,len(found))
    return found
def seat(name,m,shade):
    marks=select(name,m)
    groups={int(g.min()):g for g in components(m.p,m.t,.0001)}
    p=m.p.copy();n=shade.copy();proof=[]
    for r in marks:
        g=groups[r['start']];assert len(g)==12
        v=np.unique(m.t[g]);assert len(v)==8
        axis=np.array(r['direction']);axis=axis/np.linalg.norm(axis)
        depth=(p[v]-r['center'])@axis
        ridge=v[depth>.105]
        assert len(ridge)==2 and np.max(abs(depth[depth>.105]-.11))<.0002
        assert np.min(np.einsum('ijk,ik->ij',shade[g],m.n[g]))>.9999
        p[ridge]+=axis*.055
        n[g]=flat(p[m.t[g]])
        proof.append(dict(start=r['start'],center=r['center'],length_m=r['length'],direction=r['direction'],prior_hits=r['hits_at_40mm']))
    assert np.sum(np.linalg.norm(p-m.p,axis=1)>.0001)==2*len(marks)
    return Mesh(p,m.t,m.uv),n,proof
def verify(old,new,name):
    from scipy.spatial import cKDTree
    rows=select(name,old);report=[]
    searchable=cKDTree(new.tri.mean(1))
    groups={int(g.min()):g for g in components(old.p,old.t,.0001)}
    for r in rows:
        axis=np.array(r['direction']);axis=axis/np.linalg.norm(axis)
        u=np.array([axis[1],-axis[0],0.])
        pts=np.array(r['center'])+np.linspace(-.475,.475,33)[:,None]*r['length']*u
        center=pts+.141*axis
        # At 141 mm there used to be air between the 110 mm diamond
        # and the 150 mm wall. Test for a downward and an upward boundary.
        def check(model):
            sides=[]
            for sign in [-1.,1.]:
                d=np.tile([0.,0.,sign],(len(pts),1))
                I,H,_=model.cast(center,d)
                sides.append((I>=0)&(H<.021)&(model.n[I,2]*sign>.25))
            return int((sides[0]&sides[1]).sum())
        f0=check(old);f1=check(new)
        g=groups[r['start']]
        tri=old.tri[g].copy()
        mask=(tri-r['center'])@axis>.105
        tri[mask]+=.055*axis
        delta,near=searchable.query(tri.mean(1))
        assert np.max(delta)<.00015 and len(np.unique(near))==12
        assert np.max(abs(new.tri[near]-tri))<.00015
        isolated=Mesh(new.p,new.t[near])
        fi=check(isolated)
        assert fi==33
        p=pts-.23*axis;d=np.tile(axis,(len(p),1))
        h0=old.cast(p,d)[1];h1=new.cast(p,d)[1]
        valid=(abs(h0-.12)<.0005)
        report.append(dict(xyz_m=r['center'],direction=r['direction'],probes=33,wall_40mm_hits=r['hits_at_40mm'],
                        before=f0,after=f1,isolated=fi,front_testable=int(valid.sum()),front_changed=int(np.sum(valid&(abs(h0-h1)>.0002)))))
    return dict(courses=len(rows),interior_samples=33*len(rows),**{k:sum(q[k]for q in report)for k in ['before','after','isolated','front_testable','front_changed','wall_40mm_hits']},rows=report)
