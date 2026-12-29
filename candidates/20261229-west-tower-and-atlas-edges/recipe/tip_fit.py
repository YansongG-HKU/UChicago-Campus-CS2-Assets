"""Same image-space positions in every pass, with explicit FP16, FP32 and box-mip checks."""
from geo import *
from layer_sweep import sweep,TAGS
from masked_views import texture_a,scale
from scipy.ndimage import map_coordinates
from planeaudit import test
from precision import overlap
from edge_class import classify
from reveal_study import loose
from alpha_delta import locate
from scipy.spatial import cKDTree
def stations(A,q):
    # Include every corner and edge, especially the tapered ends omitted by centre-only coverage.
    # 1/4-texture-pixel spacing at full resolution.
    a=q.reshape(-1,2);b=np.roll(q,1,1).reshape(-1,2)
    counts=np.ceil(np.linalg.norm(a-b,axis=1)*len(A)*4).astype(int)
    assert counts.min()>=1
    J=np.repeat(np.arange(len(a)),counts)
    phase=(np.arange(len(J))-np.repeat(np.cumsum(counts)-counts,counts))/counts[J]
    uv=a[J]+(b-a)[J]*phase[:,None]
    return uv
def inspect(A,u):
    ret={}
    for f in [1,2,4,8]:
        T=scale(A,f);H,W=T.shape
        v=map_coordinates(T.astype(float),[(1.-u[:,1])*H-.5,u[:,0]*W-.5],order=1,mode='grid-wrap')
        ret[str(f)]=dict(samples=len(v),cut=int((v<=127.5).sum()),low=int((v<223.).sum()),minimum=round(float(v.min()),4))
    return ret
def verify(d,e,keys=None):
    cert={}
    for k in sorted(keys or j(e/'index.json')):
        a,A,i,y,x,f,p=locate(d,k,2)
        b,B,I,Y,X,F,P0=locate(e,k,2)
        assert not len(Y)
        assert np.array_equal(A[A>0],B[A>0]) and not np.any(B<A)
        tri={}
        for l in range(3):
            for tag in TAGS:
                m,t=[readmesh(r,k,l,tag)for r in [d,e]]
                if m is None:assert t is None;continue
                assert np.array_equal(m.tri,t.tri) and np.array_equal(m.uv,t.uv)
                tri[str(l)+tag]=len(m.t)
        u=j(d/'index.json')[k]
        T=np.array_equal(a.uv,b.uv) and np.array_equal(i,I)
        assert T
        screen={}
        for dtype in ['f4','f2']:
            v=stations(B,b.uv.astype(dtype).astype('f8'))
            screen[dtype]=[inspect(t,v)for t in [A,B]]
        rev=[sweep(d,k),sweep(e,k)]
        rev=json.loads(json.dumps(rev))
        FGH=[q['summary']for q in rev]
        assert FGH[0]['through']>=FGH[1]['through']
        assert FGH[0]['visible']>=FGH[1]['visible']
        print(k,len(y),len(Y),[q['visible']for q in FGH],[q['through']for q in FGH],
            [[s['1']['cut'],s['4']['cut']]for s in screen['f2']],flush=True)
        win=readmesh(e,k,2,'_Win')
        cert[k]=dict(units='m',unchanged_triangles_uv=tri,alpha_holes=[len(y),len(Y)],uv_edges=screen,
                     alpha_screen=rev,far_planes=test(b)['same']['count'],far_loose=len(loose(b)[1]),windows=classify(b,win)if win else None)
    return cert
if __name__=='__main__':
    d,e=map(P,sys.argv[1:3]);savej(sys.argv[3],verify(d,e,j(e/'subset.json')))
