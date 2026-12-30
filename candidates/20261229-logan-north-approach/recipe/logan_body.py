"""Re-seat the existing openings on their original opaque backs, including the west return of the tower."""
from logan_stone import *
from logan_light import windows
from surface import flat
from section_views import angular
def skin(lo,hi,u,v):
    t=extract(block(np.array(lo),np.array(hi)))
    uv=[]
    for tri,n in zip(t,normal(t)):
        ax=int(abs(n).argmax());dims=[(ax+1)%3,(ax+2)%3]
        r=((tri-lo)/(np.array(hi)-lo))[:,dims]
        if n[ax]<0:r[:,0]=1-r[:,0]
        uv.append(u+r*(v-u))
    assert len(t)==12 and not unsafe(np.array(uv)).any()
    return t,np.array(uv)
def supports(d,out):
    a0=asset(d,K,0)
    stone,charts,stats=paving(a0)
    from solid_masonry import walls
    for l in range(2):
        a=asset(d,K,l)
        w=windows(d,K,l)
        t=a.tri.copy();q=a.q.copy()
        removed=[];extra=[];remap=[];logs=[]
        def add(box,source,donor=a):
            r=donor.q[donor.group(source)]
            T,Q=skin(*box,r.min((0,1)),r.max((0,1)))
            extra.append(T);remap.append(Q)
        def omit(*i):
            for k in i:removed.extend(a.group(k))
        def modify(i,axis,f,x):
            g=a.group(i);tri=t[g]
            ind=np.abs(tri[:,:,axis]-f)<.00006
            assert ind.any(),i
            tri[:,:,axis][ind]=x;t[g]=tri
        anchor=[9248,1706][l]
        for j in range(0,24,2):
            W=w.tri[w.group(j)];n=normal(W)[0];ax=int(abs(n).argmax())
            g=a.group(0 if j<12 else [1407,303][l])
            raw=t[g]
            lo,hi=bounds(W)
            same=((raw>=lo-.00006)&(raw<=hi+.00006)).all(2)
            assert same.sum()==12
            back=a.tri[a.group(anchor+j)]
            assert np.max(abs(np.asarray(bounds(W-.018*n))-np.asarray(bounds(back))))<.00006
            raw[:,:,ax][same]=back[:,:,ax].mean()
            t[g]=raw
            logs.append(dict(panel=j,back=anchor+j,metres=.018))
        # The level under the nine north lights was 10 mm above the original eave.
        modify([2807,611][l],2,10.61,10.60)
        if l==0:
            modify(2807,2,10.67,10.66);modify(2807,2,10.73,10.72)
        # Remove only the part of the opaque roof slab beneath continuous sawtooth coverage.
        # Its one-metre strip past the ninth bay stays in place with the original interpolation.
        main=a.group(0)
        ix=main[(normal(t[main])[:,2]>.99999)&(np.max(abs(t[main,:,2]-10.6),1)<.00006)]
        assert len(ix)==16
        removed.extend(ix)
        outer=sh.box(-36.975,44.265,-5.975,45.265)
        count=0.
        for f in ix:
            xy=a.tri[f,:,:2].round(4)
            cells=triangulate(sh.Polygon(xy).intersection(outer).buffer(0))
            if not len(cells):continue
            count+=sh.area(sh.polygons(cells)).sum()
            mat=np.concatenate([cells,np.ones((*cells.shape[:2],1))],axis=2)@np.linalg.inv(np.c_[xy,np.ones(3)])
            extra.append(mat@a.tri[f]);remap.append(mat@a.q[f])
        assert abs(count-31.)<.00001
        # Two original balcony supports stop 25 mm short of the upper slab.
        for i in ([2735,2741],[539,545])[l]:modify(i,2,43.55,43.577)
        # Keep the original face of the equipment screen. Return it behind the metal enclosure.
        if l==0:omit(4596)
        add(([3.515,-41.745,12.7],[8.535,-41.733,13.6]),4596,a0)
        modify([4074,852][l],2,12.45,12.418)
        # Roof deck carries the secondary grass layer. Preserve its outer plane at 12.420.
        deck=[4031,809][l];omit(deck)
        add(([-6.475,-45.235,12.399],[36.525,-12.235,12.42]),deck)
        for i in ([4056,4062,4068],[834,840,846])[l]:modify(i,2,12.43,12.418)
        # Remove the opaque mate of the panel buried in the studio wing.
        # The 12.5 m high western end strip has no room behind it. Give the existing plate a 16 mm return.
        omit(anchor+24,anchor+26,[9276,1874][l])
        add(([-2.867,38.562,28.],[-2.851,39.315,40.5]),anchor+24)
        add(([-5.977,42.367,.05],[-.975,42.385,3.50]),[9276,1874][l])
        # Preserve the seventeen existing canopy ribs. The last one was fully detached,
        # 172.5 mm past the canopy. Use the existing edge for its centre, retaining half the width on the plate.
        end=-.975
        beam_ids=a0.group(*range(4200,4297,6))
        ribs=a0.tri[beam_ids].copy()
        xs=np.unique(np.round(ribs[:,:,0],4))
        assert len(xs)==34 and np.max(abs(xs[::2]+.0275-(-7.175+.4*np.arange(17))))<.00005
        assert abs(a.tri[a.group([2801,605][l]),:,0].max()-end)<.00003
        last=ribs[:,:,0]>-1.
        assert last.sum()==36
        ribs[:,:,0][last]-=.20
        if l==0:removed.extend(beam_ids)
        extra.append(ribs);remap.append(a0.q[beam_ids])
        # The original pulls are in front of the recessed door. Seat their rear faces 0.7 mm off the glass.
        for i in ([4164,4170],[1770,1776])[l]:
            g=a.group(i)
            t[g,:,1]+=(42.4007-np.min(t[g,:,1]))
        if not l:
            omit(4597,4611,4617)
        else:
            # These intermediate downward strips are completely enclosed in the existing canopy.
            # Only the above full-width profiles from the near file are kept.
            ids=a.group(*range(1788,1804))
            assert len(ids)==32
            canopy=a.tri[a.group(605)]
            lo,hi=bounds(canopy)
            assert np.all((a.tri[ids]>lo)&(a.tri[ids]<hi))
            assert (normal(a.tri[ids])[:,2]<-.999).all()
            removed.extend(ids)
        extra.append(stone);remap.append(charts)
        changed=np.flatnonzero((np.abs(t-a.tri)>.00000001).any((1,2)))
        assert not set(removed).intersection(changed)
        J=np.r_[removed,changed]
        T=np.vstack([t[changed],*extra]);Q=np.vstack([q[changed],*remap])
        assert len(set(J))==len(J) and not unsafe(Q).any()
        assert (normal(t[changed])*normal(a.tri[changed])).sum(1).min()>.9999
        internal={}
        J,T,Q=walls(a,J,T,Q,internal,[(2,0.),(0,.025),(2,12.4),(2,13.75),(2,12.418),(1,-45.735),
            (2,1.65),(0,-3.975),(0,34.025),(0,-33.975),(0,-8.975),(2,1.70),(2,12.49),(0,36.65),(0,-6.6),(1,42.565),(1,42.365)],protect=[(2,0.)])
        assert not unsafe(Q).any()
        section=np.unique(normal(T).round(5),axis=0,return_inverse=True)[1].ravel()
        result=a.write(out/'edits',J,T,Q,flat(T),sections=section,eps=1e-7)
        print(l,len(changed),result['after'],result['after_topology'],flush=True)
        savej(out/'records'/K/('body%d.json'%l),dict(internal=internal,backing=logs,paving=stats,changed=len(changed),removed=list(map(int,removed)),body=result))
if __name__=='__main__':supports(*map(P,sys.argv[1:3]))
