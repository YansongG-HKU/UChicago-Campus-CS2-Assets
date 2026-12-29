"""Match oriented triangles, independent of point IDs and face order. Re-test actual decoded FBX UVs."""
from geo import *
from scipy.spatial import cKDTree
from precision import overlap
from seat_report import check_sides,loose
from opaque_base import texture,Image
from planeaudit import test
from edge_class import classify
def equal(d,k,v):
    a=readmesh(d,k,2)
    w=readmesh(d,k,2,'_Win')
    S=check_sides(a,N=552,m=15,angles=(.7,5.,13.,29.,54.,81.))
    with Image.open(texture(d,k,2))as im:
        res=list(im.size);mode=im.mode
    return dict(count=len(a.t),bounds_m=np.round(bounds(a.tri),6).tolist(),loose=len(loose(a)[1]),fp32=overlap(a.uv.astype('f8')),
       fp16=overlap(a.uv.astype('f2').astype('f8')),planes=test(a)['same']['count'],sides=S,resolution=res,mode=mode,
       pane=classify(a,w)if w else None)
def correspondence(a,b):
    assert len(a.t)==len(b.t)
    delta,i=cKDTree(a.tri.reshape(-1,9)).query(b.tri.reshape(-1,9))
    assert len(np.unique(i))==len(a.t)
    assert delta.max()<.00004
    error=np.linalg.norm(b.tri-a.tri[i],axis=2)
    return dict(count=len(i),max_corner_micrometres=round(float(error.max()*1e6),6),
        max_z_micrometres=round(float(abs(b.tri[:,:,2]-a.tri[i,:,2]).max()*1e6),6),
        min_normal_dot=round(float(np.sum(b.n*a.n[i],axis=1).min()),9))
def verify(d,e,keys=None):
    result={}
    for k in sorted(keys or j(e/'index.json')):
        x,y=[equal(a,k,2)for a in [d,e]]
        assert y['resolution']==x['resolution'] and y['mode']==x['mode']
        check=correspondence(readmesh(d,k,2),readmesh(e,k,2))
        assert not y['fp32']['pairs_gt_1e_minus_9'] and not y['fp16']['pairs_gt_1e_minus_9']
        close={}
        for l in [0,1]:
            a,b=[readmesh(root,k,l)for root in [d,e]]
            assert np.array_equal(a.tri,b.tri)and np.array_equal(a.uv,b.uv)
            close[str(l)]=len(a.t)
        print(k,x['fp32']['pairs_gt_1e_minus_9'],y['planes'],y['loose'],x['sides']['backs'],y['sides']['backs'],check,flush=True)
        result[k]=dict(before=x,after=y,correspondence=check,near_mid_identical_triangles_and_uv=close)
    return result
if __name__=='__main__':
    d,e=map(P,sys.argv[1:3]);savej(sys.argv[3],verify(d,e,j(e/'subset.json')))
