from geo import *
from vertex_move import relocate
from vertex_move import pierce
from building_parts import soup
from edge_class import impacts
from surface import Asset
def room(d,k,l):
    a=asset(d,k,l)
    g=Asset(d/'staged',d/'cache',k,j(d/'index.json')[k]['base'],l,'_Gls')
    ids=tags(np.vstack((a.tri,g.tri)),(.001,))[0][len(a.t):]
    b=soup(a.tri);t=g.tri.copy()
    known=[]
    for u,ix in sorted(g.groups.items()):
        if not ids[u]:continue
        tri=g.tri[ix]
        lo,hi=bounds(tri)
        assert len(ix)==12
        if hi[2]>6:
            assert l==1 and lo[2]>8.5
            axis=2;sel=np.ones(tri.shape[:2],bool)
            sign=1;start=.020
            reason='grid'
        else:
            assert abs(hi[2]-2.875)<.001 and abs(lo[2]-.325)<.001
            axis=int(np.argmax(hi[:2]-lo[:2]))
            sign=1
            sel=abs(tri[:,:,axis]-hi[axis])<.00001
            start=.033
            reason='room'
        # Compute first physical contact including edge-edge and corner-to-face
        # cases. Re-run on the native export; avoid changing any opaque coordinates.
        def offset(v):
            p=tri.copy();p[sel,axis]+=v*sign
            return p
        region=(a.tri.min(1)<hi+.07).all(1)&(a.tri.max(1)>lo-.07).all(1)
        nearby=soup(a.tri[region])
        def hits(v):
            m=soup(offset(v))
            return len(impacts(m,nearby,1.e-6)[0])+len(impacts(nearby,m,1.e-6)[0])
        assert hits(0.)==0,(u,hits(0.))
        assert hits(start)>0,(u,reason)
        p=0.;q=start
        for j0 in range(14):
            y=(p+q)/2
            if hits(y):q=y
            else:p=y
        # Quantize down to 0.01 mm. Keep a clearance of at least 0.15 mm.
        move=np.floor((p-.00015)*100000)/100000
        assert .0005<move<start and hits(move)==0
        t[ix]=offset(move)
        known.append(dict(group=int(u),kind=reason,ax=axis,start_m=start,first_contact_m=round(q,6),advance_m=round(move,6)))
    print(l,'seated',Counter(r['kind']for r in known),max(r['advance_m']for r in known),flush=True)
    assert len(known)==(11 if l==0 else 27)
    return g,t,known

def seat(d,out,k):
 for l in [1,0]:
    a=asset(d,k,l)
    g,t,m=room(d,k,l)
    p=g.p.copy()
    p[g.t.ravel()]=t.reshape(-1,3)
    assert np.array_equal(p[g.t],t)
    before=pierce(a.tri,soup(g.tri))
    after=pierce(a.tri,soup(t))
    assert before==after
    assert len(np.unique(tags(np.vstack([a.tri,t]),(.001,))[0]))==1
    info=relocate(g,p,out/'edits')
    savej(out/'records'/('glass-bearing-'+str(l)+'.json'),dict(placements=m,before=before,after=after,fbx=info))
if __name__=='__main__':seat(P(sys.argv[1]),P(sys.argv[2]),key('MansuetoLibrary'))
