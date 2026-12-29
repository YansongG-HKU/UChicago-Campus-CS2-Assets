"""Inpaint only the demonstrable blank texels of Wieboldt's west tower using its own source mesh."""
from alpha_delta import locate,depth,texture_a
from free_tile import *
from scipy.ndimage import distance_transform_edt
from precision import overlap
K='Chicago/WieboldtHall'
def build(d,out):
    a,A,I,y,x,f,p=locate(d,K,2)
    assert set(f)=={48,99}and len(f)==828 and np.all(A[y,x]==0)
    assert np.max(abs(p[:,0]+21.6))<.00008
    assert np.max(abs(a.n[f]-[-1.,0.,0.]))<.00004
    assert not any(overlap(a.uv.astype(t).astype('f8'))['pairs_gt_1e_minus_9']for t in ('f4','f2'))
    m=asset(d,K,1);b=asset(d,K,2)
    N,M=[readmesh(d,K,l)for l in [0,1]]
    n=a.n[f]
    near,mid=[depth(v,p,n)for v in [N,M]]
    assert np.isfinite(near).all() and np.isfinite(mid).all()
    assert max(abs(near).max(),abs(mid).max())<.34 and sum(abs(near-mid)>.00004)==3
    disagreement=np.flatnonzero(abs(near-mid)>.00004)
    assert min(near[disagreement])>.09 and min(mid[disagreement])>.14
    assert texture_a(d,K,0)is None and texture_a(d,K,1)is None
    assert np.max(abs(a.uv[f]-b.q[f]))<.000004
    ix,h,bary=M.cast(p+.35*n,-n)
    assert np.max(abs(h-.35-mid))<.00003
    tx,ty=tangent_basis(b.tri[f],b.q[f],flat(b.tri[f]))
    frame=np.stack((tx[:,0],ty[:,0],normal(b.tri[f])),axis=1)
    assert np.max(abs(frame-frame[0]))<.00003
    data=material(m,ix,bary,frame[0])
    mask=np.zeros_like(A,dtype=bool)
    mask[y,x]=True
    block=np.isin(I,[48,99]);assert mask.sum()==np.sum(block&(A==0))
    guard,nearest=distance_transform_edt(~block,return_indices=True)
    other=distance_transform_edt((I<0)|block)
    # Replicate the restored edge only into unused padding. Opaque samples stay byte-identical.
    margin=(guard<=6.)&(guard<other)&(A==0)&(I<0)
    records={}
    for name in ROLES:
        file=texture(b,name);raw=file.read_bytes();im=np.array(Image.open(io.BytesIO(raw)));im0=im.copy()
        v=data[name]
        if im.shape[-1]==4 and v.shape[-1]==3:v=np.c_[v,np.full(len(v),255,'u1')]
        if im.shape[-1]==3 and v.shape[-1]==4:assert v[:,3].min()==255;v=v[:,:3]
        if name=='BaseColor':
            assert im[y,x,:3].max()==0 and v[:,3].min()==255
        im[y,x]=v
        im[margin]=im[nearest[0,margin],nearest[1,margin]]
        same=(A>0)|((I>=0)&(~mask))
        assert np.array_equal(im[same],im0[same])
        if name=='BaseColor':assert (im[:,:,3][I>=0]==255).all()
        blob=raw
        if not np.array_equal(im0,im):
            dst=out/'edits'/K/file.name;dst.parent.mkdir(exist_ok=True,parents=True)
            b0=encode_png(raw,im);cc=compact(b0,2);cc=cc[0]if isinstance(cc,tuple)else cc
            blob=min((cc,b0),key=len)
            assert np.array_equal(np.asarray(Image.open(io.BytesIO(blob))),im)
            with dst.open('xb')as q:q.write(blob)
        records[name]=dict(file=file.name,pixels=int((im!=im0).any(2).sum()),before=sha256(raw).hexdigest(),after=sha256(blob).hexdigest(),delta_bytes=len(blob)-len(raw))
    stats=dict(wall=sorted(set(map(int,f))),bounds=rounded(bounds(p)),pixel_centres=len(x),edge_padding=int(margin.sum()),
       near_on_plane=int((abs(near)<.0001).sum()),middle_on_plane=int((abs(mid)<.0001).sum()),
       depth_range_m=np.round([mid.min(),mid.max()],6).tolist(),max_depth_diff_um=round(float(max(abs(near-mid))*1.e6),6),
       details_unequal_depth=np.c_[p[disagreement],near[disagreement],mid[disagreement]].round(6).tolist(),source_triangles=sorted(set(map(int,ix))),textures=records)
    savej(out/'records'/K/'west.json',stats)
    print(K,len(f),stats['edge_padding'],stats['max_depth_diff_um'],sum(q['delta_bytes']for q in records.values()),flush=True)
if __name__=='__main__':build(P(sys.argv[1]),P(sys.argv[2]))
