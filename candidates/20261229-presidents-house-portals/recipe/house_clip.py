"""Crop the common occluded stripe only after all three reimported belts have been checked."""
from house_hull import K
from plane_clip import *
from section_views import angular
from layer_sweep import texture_a
def clip(d,out):
    charts=[];refs=[]
    for l in range(3):
        m=limits(readmesh(d,K,l))
        w=readmesh(d,K,l,'_Win')
        group(w)
        cuts,curved=crossings(m,w)
        assert not curved and set(cuts)=={26},cuts
        a=windows(d,K,l)
        ix=w.groups[26]
        t,q=a.tri[ix],a.q[ix];n=w.n[26]
        p,h,hide,data=project(m,t,q,n,limit=.245,grid=.00001)
        print(l,len(p),data,flush=True)
        assert abs(data['trim']-.696)<.00009 and len(p)==4 and sign_ok(h)and not unsafe(h).any()
        anchor=validate(m,t,hide,n,limit=.245)
        audit=angular(m,hide,n,texture_a(d,K,l),density=26,num=48)
        assert anchor['valid'] and not audit['escaped'],(anchor,audit)
        check=np.vstack([np.delete(a.q,ix,axis=0),h])
        for tp in ('f2','f4'):
            r=measure(check.astype(tp).astype('f8'))
            assert not (r['small']or r['intersections'])
        print(l,anchor,audit,flush=True)
        charts.append((a,ix,p,h))
        refs.append(dict(projected=data,normal=anchor,angles=audit))
    for i,(a,ix,p,h)in enumerate(charts):
        # The source tiers retain their own depths, but the UV support must be the same.
        def ordered(q):return np.unique(q.reshape(-1,2).round(5),axis=0)
        assert np.max(abs(ordered(h)-ordered(charts[0][3])))<.00002
        refs[i]['output']=a.write(out/'edits',ix,p,h,flat(p),eps=1.e-7)
    savej(out/'records'/K/'belt.json',refs)
if __name__=='__main__':clip(*map(P,sys.argv[1:3]))
