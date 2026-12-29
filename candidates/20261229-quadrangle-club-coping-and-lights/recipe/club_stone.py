"""Sample the actual entrance mouldings and south arcade onto the original two facade charts."""
from free_tile import *
from club_lintel import K
from building_parts import soup
def face(a,m,y,sign):
    n=np.array([0.,sign,0.])
    idx=np.flatnonzero((abs(a.tri[:,:,1]-y).max(1)<.00003)&(normal(a.tri)@n>.99))
    assert len(idx)==2
    uv=a.q[idx].reshape(-1,2)*1024.
    pos=a.tri[idx].reshape(-1,3)
    X=np.c_[uv,np.ones(6)]
    B=np.linalg.lstsq(X,pos,rcond=None)[0]
    assert abs(X@B-pos).max()<.00001
    x,v=np.floor(uv.min(0)+.5).astype(int)-1
    r,h=np.ceil(uv.max(0)-.5).astype(int)+1
    # Avoid touching any other chart or any neighbouring bilinear samples at either precision.
    other=np.delete(a.q,idx,axis=0)
    for typ in ('f4','f2'):
        pts=other.astype(typ).astype('f8')*1024.
        assert not sh.intersects(sh.polygons(pts),sh.box(x-1,v-1,r+2,h+2)).any()
    V,U=np.mgrid[v:h+1,x:r+1]
    block=np.c_[U.ravel(),V.ravel()]+.5
    R=4;offset=(np.arange(R)+.5)/R-.5
    off=np.stack(np.meshgrid(offset,offset),axis=-1).reshape(-1,2)
    st=np.clip((block[:,None]+off).reshape(-1,2),uv.min(0)+.020,uv.max(0)-.020)
    pts=np.c_[st,np.ones(len(st))]@B
    origin=pts+.395*n
    # The door stops 0.48 m inside; the outer projecting frame is 0.38 m in front.
    f,d,b=soup(m.tri).cast(origin,np.broadcast_to(-n,pts.shape))
    faces=normal(m.tri)
    accepted=(f>=0)&(d<1.06)&(faces[f]@n>.01)
    id=np.arange(len(pts))
    # Switch back to original colours for rays that miss the real wall, including empty
    # window openings and lighting sheets drawn separately by the importer.
    take=accepted.reshape(-1,len(off)).all(1)
    tx,ty=tangent_basis(a.tri[idx],a.q[idx],flat(a.tri[idx]))
    M=np.stack([tx[0,0],ty[0,0],n])
    sel=np.repeat(take,len(off));pixels=material(m,f[sel],b[sel],M)
    data={}
    for role,q in pixels.items():
        c=q.astype('f8')
        if role=='BaseColor':c[:,:3]=srgb_decode(c[:,:3])
        if role=='Normal':c[:,:3]=c[:,:3]/127.5-1.
        c=c.reshape(-1,len(off),q.shape[1]).mean(1)
        if role=='BaseColor':c[:,:3]=srgb_encode(c[:,:3])
        if role=='Normal':c[:,:3]=127.5*(1.+c[:,:3]/np.linalg.norm(c[:,:3],axis=1)[:,None])
        data[role]=encode(c)
    report=dict(at_y=y,faces=idx.tolist(),texels=int(take.sum()),tested=len(take),rays=len(pts),rejected=int((~accepted).sum()),
       source_span_m=(.395-np.array([d[sel].max(),d[sel].min()])).round(6).tolist(),azimuth_n=n.tolist())
    print(report,flush=True)
    assert take.mean()>.81
    return (1023-V.ravel()[take],U.ravel()[take]),data,report
def coat(d,out):
    m=asset(d,K,0);a=asset(d,K,2)
    parts=[face(a,m,y,s)for y,s in [(14.1,1),(-3.7,-1)]]
    maps={}
    for role in ROLES:
        f=texture(a,role);raw=f.read_bytes()
        before=np.array(Image.open(io.BytesIO(raw)))
        after=before.copy()
        for ix,data,rep in parts:
            # Never introduce a cutout nor change material-channel lock bits.
            v=data[role]
            if role=='BaseColor':
                after[ix[0],ix[1],:3]=v[:,:3]
            else:after[ix]=v[:,:after.shape[2]]
        n=int(np.any(before!=after,axis=2).sum())
        if n:
            blob=encode_png(raw,after);q=compact(blob,2)
            if isinstance(q,tuple):q=q[0]
            blob=min((blob,q),key=len)
            assert np.array_equal(np.asarray(Image.open(io.BytesIO(blob))),after)
            target=out/'edits'/K/f.name;target.parent.mkdir(parents=True,exist_ok=True)
            with target.open('xb')as h:h.write(blob)
            maps[role]=dict(changed=n,delta_bytes=len(blob)-len(raw),sha256=sha256(blob).hexdigest())
    savej(out/'records'/K/'masonry.json',dict(walls=[e for x,y,e in parts],updated=maps))
if __name__=='__main__':coat(*map(P,sys.argv[1:3]))
