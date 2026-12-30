"""Close the four millimetre break between real window returns and their room liner.
Move only frame points matching backing corners in the same opening. No window vertices move.
"""
from club_lintel import K
from geo import *
from surface import write,replace,digest
from scipy.spatial import cKDTree
def station(m):
    t=m.tri
    b=np.where((np.abs(t[:,:,0]+20.516)<.00001).all(1))[0]
    p=np.where(abs(m.p[:,0]+20.520)<.00001)[0]
    v=t[b].reshape(-1,3)
    dis,j=cKDTree(v[:,1:]).query(m.p[p,1:])
    keep=dis<.000025
    pp=p[keep];ids=np.flatnonzero(np.isin(m.t,pp).any(1))
    return b,pp,ids,v[j[keep]]
def extend(d,out):
    for l in range(3):
        a=asset(d,K,l)
        b,pp,ids,ends=station(a)
        assert len(b)==(16 if l<2 else 8) and len(pp)==32 and len(ids)==4*len(b)
        q=a.p.copy()
        assert abs(ends-a.p[pp]-[.004,0.,0.]).max()<.00002
        # Endpoints now share the exact coordinates read from the independent lining.
        q[pp]=ends
        assert np.max(np.abs(normal(q[a.t[ids]])-normal(a.tri[ids])))<.000025
        p=a.raw.copy();p[pp]=q[pp]@a.inv
        replace(a.g,'Vertices',p)
        f=out/'edits'/K/a.name
        f.parent.mkdir(parents=True,exist_ok=True)
        write(a.root,a.version,f)
        savej(out/'records'/K/('jamb%d.json'%l),dict(source=digest(a.f),target=digest(f),level=l,
            moved=pp.tolist(),triangles=ids.tolist(),backing=b.tolist(),shift_mm=(1000.*(ends-a.p[pp])).round(5).tolist()))
        print(l,len(b),len(pp),len(ids),flush=True)
if __name__=='__main__':extend(*map(P,sys.argv[1:3]))
