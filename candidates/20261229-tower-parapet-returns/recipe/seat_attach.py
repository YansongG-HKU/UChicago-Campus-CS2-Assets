"""Extend stone surrounds rearwards in their own basis. Retain window layer, exterior plane and opening."""
from seat_fit import *
from surface import flat
def apply_depth(a,yes):
    # Transfer the original rear station to the measured plane. At ribs and bends use
    # the deepest observed backing with a 0.30 mm blind allowance.
    p=a.p.copy();cut=set();log=[];touched=set()
    for (j,gid,tag,i,M,lo,hi),(high,low,cosine,blind,rev),pos in yes:
        ix=a.groups[i];t=a.t[ix];v=np.unique(t)
        assert not (touched&set(v))
        touched.update(v)
        q=a.p[v]@M
        hinge=hi[1]-lo[1]
        factor=(q[:,1]-lo[1])/hinge
        factor[np.abs(factor)<.00035]=0.
        factor[factor>1.-.00035]=1.
        delta=round(float(high),5)+(.00030 if high-low>.00002 else 0.)
        p[v]+=delta*factor[:,None]*M[:,1]
        rear=ix[np.isin(t,pos).all(1)]
        if len(rear):assert np.min(normal(a.tri[rear])@M[:,1])>.99999
        cut.update(map(int,rear))
        log.append(dict(unit=int(j),sill=int(gid),element=tag,source=int(i),vertices=len(pos),rear_caps=len(rear),
                        gap_mm=[round(float(x)*1000.,3)for x in [low,high]],return_mm=round(delta*1000.,4),
                        direction=M[:,1].round(7).tolist(),width_ratio=round(1.+delta/hinge,5)))
    return p,cut,log
def revise(a,p):
    old=a.tri
    m=p[a.t];mask=np.any(p!=a.p,axis=1)[a.t].any(1)
    if not mask.any():return
    proj=(normal(m[mask])*normal(old[mask])).sum(1)
    assert proj.min()>.99999999,proj.min()
    shifted=np.any(p!=a.p,axis=1)
    a.raw[shifted]=p[shifted]@a.inv
    a.p=p;a.tri=m
    replace(a.g,'Vertices',a.raw)
    # Only rectilinear wall returns, same basis directions. No changes to UV or split normals.
    assert (np.linalg.norm(np.cross(m[mask,1]-m[mask,0],m[mask,2]-m[mask,0]),axis=1)>1.e-9).all()
def fit(a):
    link,free,empty,miss,yes,no=choose(a)
    assert not no and not miss,(a.k,a.level,len(no),no[:2],len(miss))
    p,cut,info=apply_depth(a,yes)
    oblique=set(group(a)[np.sum(normal(a.tri)*normal(p[a.t]),axis=1)<.99999999])
    if oblique:
        # Decimated bevels carry smooth split normals. Retain those members and
        # seat the assembly through the flat sill and head only.
        assert {x[0][2]for x in yes if x[0][3]in oblique}=={'jambs'}
        yes=[x for x in yes if x[0][3]not in oblique]
        p,cut,info=apply_depth(a,yes)
    if not yes:return set(),dict(log=[],clusters=0)
    revise(a,p)
    return cut,dict(clusters=len(free)-len(empty),loose_in=len(free),log=info,
        elements=dict(Counter(x['element']for x in info)),gaps=[min(e['gap_mm'][0]for e in info),max(e['gap_mm'][1]for e in info)],
        held_bevels=sorted(map(int,oblique)),occluded_rear_faces=len(cut))
def trial(d,k,l,out):
    a=asset(d,k,l)
    cut,meta=fit(a)
    if cut:
        assert not (out/'edits'/k/a.name).exists()
        meta['output']=a.write(out/'edits',sorted(cut),[],[],n=[])
        savej(out/'records'/k/(str(l)+'.json'),meta)
        print(k,l,meta['clusters'],len(cut),meta['gaps'],meta['output']['delta_bytes'],flush=True)
if __name__=='__main__':
    for k in sys.argv[3:]or queries[:-1]:
        for l in [1,0]:trial(P(sys.argv[1]),k,l,P(sys.argv[2]))
