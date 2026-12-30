"""Remove the rear caps of eight belfry supports after verifying full contact with the measured wall."""
from rock_backs import *
from surface import flat
def remove(before,d,l,out):
    a=asset(before,B,l);p=a.p.copy();g=asset(d,B,l)
    n,e,b=low(a,B);p[n,2]=0.
    points,report=backs(a,p,l)
    tower=p[a.t[a.groups[(19603,11791)[l]]]]
    retire=[]
    for item in report:
        face=np.asarray(item['towards']);group=item['original'];bounds0=(tower@face).max();ax=abs(face).argmax()
        t=p[a.t[a.groups[group]]]
        r=t[(abs(t@face-bounds0)<.00001).all(1)]
        q=tower[(abs(tower@face-bounds0)<.00001).all(1)]
        assert len(r)==12 and (normal(r)@face<-.9999999).all()and(normal(q)@face>.9999999).all()
        rt=sh.union_all(sh.polygons(np.delete(r,ax,axis=2)))
        qt=sh.union_all(sh.polygons(np.delete(q,ax,axis=2)))
        assert (rt-qt).area<1e-9
        # Previous same-facing clips may have split a contact plane or
        # replaced a fragment. Remove only triangles inside the measured union.
        ids=np.flatnonzero((np.abs(g.tri@face-bounds0)<.00001).all(1)&(normal(g.tri)@face<-.9999999))
        tri=sh.polygons(np.delete(g.tri[ids],ax,axis=2))
        cover=sh.covered_by(tri,sh.buffer(rt,1.e-6))
        drop=ids[cover];pairs=sh.union_all(tri[cover])
        assert rt.symmetric_difference(pairs).area<1.e-6, (group,len(drop),rt.area,pairs.area)
        rest=sh.union_all(sh.polygons(np.delete(g.tri[(abs(g.tri@face-bounds0)<.00001).all(1)&(normal(g.tri)@face>.9999999)],ax,axis=2)))
        assert (pairs-rest).area<1.e-6
        item.update(covered_m2=float(pairs.area),outside_m2=float((pairs-rest).area),removed_indices=drop.tolist())
        retire.extend(drop)
    assert len(retire)==len(set(retire))
    stats=g.write(out/'edits',retire,[],[],[],eps=1.e-8)
    print(l,stats,flush=True)
    savej(out/'records'/('rock-contact'+str(l)+'.json'),dict(sites=report,edit=stats))
if __name__=='__main__':
 for l in (1,0):remove(P(sys.argv[1]),P(sys.argv[2]),l,P(sys.argv[3]))
