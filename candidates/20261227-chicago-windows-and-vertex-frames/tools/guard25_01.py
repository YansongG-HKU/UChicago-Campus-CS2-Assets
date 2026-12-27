"""Guard narrow primary UV triangles on dense campuses with non-overlapping
rectangles in vacant parts of existing atlases. Never touch _Win, _Gra or _Gls.
Test available space before writing. Treat both FP32 and FP16 as occupied.
"""
from guard8 import *
from scipy.ndimage import minimum_filter
def slots_for(q,u,S,ratio,pad,room):
    old=np.concatenate([q,q.astype('f2').astype('f8')])
    # Conservative enlarged UV AABBs. No write to any donor, even on the
    # current alignment if coordinates are quantized. Round up to cells of 4 px.
    used=footprint(old,S,4,room)
    used[:2]=used[-2:]=True;used[:,:2]=used[:,-2:]=True
    span=np.ptp(u,axis=1)*S
    limit=np.array([8,12,16,20,24,32,48,64,96,128,160,192,240,288,352,432,512,640,752])
    long_axis=span.max(1)
    # A diagonal sliver may traverse a long strip in both axes. Continue along
    # V by a shear when that coordinate is the key, leaving the U tangent intact.
    shear=(span.min(1)>6)&(np.abs(area2(u))*S*S<.35*np.prod(span,axis=1))&(span[:,1]>=span[:,0]*.35)
    span[shear,0]=4.
    span[shear,1]=long_axis[shear]
    live=limit[np.searchsorted(limit,np.minimum(span*ratio,limit[-1]))]
    boxes=(live+pad*2+3)//4
    # Larger rectangles go first. Find the top left of each available region
    # from an integral image. Recheck after every reservation in the batch.
    starts=np.full_like(boxes,-1)
    ys=sorted(set(map(tuple,boxes.tolist())),key=lambda b:(-max(b),-np.prod(b),b))
    if np.prod(boxes,axis=1).sum()>(~used).sum():return
    for W,H in ys:
        ids=np.flatnonzero((boxes[:,0]==W)&(boxes[:,1]==H))
        if max(W,H)>used.shape[0]:return
        sm=np.pad(np.cumsum(np.cumsum(used,axis=0),axis=1),((1,0),(1,0)))
        y0,x0=np.where((sm[H:,W:]-sm[:-H,W:]-sm[H:,:-W]+sm[:-H,:-W])==0)
        if len(y0)<len(ids):return
        n=0
        for y,x in zip(y0,x0):
            if used[y:y+H,x:x+W].any():continue
            starts[ids[n]]=[x*4,y*4];used[y:y+H,x:x+W]=True;n+=1
            if n==len(ids):break
        if n<len(ids):return
    assert (starts>=0).all()
    print('allocation',ratio,pad,room,len(u),round(float(used.mean()),4),flush=True)
    return np.column_stack([starts,boxes*4,np.full(len(u),pad),shear])
def layout(q,unique,S):
    for ratio,pad,room in [(1.75,6,9),(1.4,5,8),(1.2,4,8),(1.,4,6),(.88,4,5),(.6,4,4)]:
        s=slots_for(q,unique,S,ratio,pad,room)
        if s is not None:return s
    raise ValueError(('no free rectangles',len(unique),S))
def unfold(a,s,S):
    lo=a.min(1)[:,None,:];span=np.ptp(a,axis=1)[:,None,:];b=(a-lo)/span
    # Apply only a positive diagonal or triangular affine map. In the latter
    # case U is a shear of old U along V. Tangent derivatives stay parallel.
    shear=(s[:,5]>0)|(abs(area2(b))<.63)
    h=np.where(shear)[0];v=b[h,:,1]
    i=v.argmin(1);k=v.argmax(1);t=3-i-k
    b[h,:,0]=0.;b[h,t,0]=1.
    flip=area2(b)*area2(a)<0
    b[flip,:,0]=1.-b[flip,:,0]
    # Map old texel centres to new texel centres. Integer scale
    # makes a bilinear reconstruction exact within one quantization unit
    # along axis-aligned edges. Avoid clamping donor samples on the
    # half-texel needed for interpolation. Shears have a separate fallback.
    length=(s[:,None,2:4]-s[:,None,4:5]*2)
    start=s[:,None,:2]+s[:,None,4:5]
    factor=np.floor((length-.99)/(span*S))
    pix=(a*S-.5)*factor
    off=np.ceil(start-.5-pix.min(1,keepdims=True))
    target=pix+off+.5
    standard=start+.5+(length-1.)*b
    result=np.where((factor>0)&(~shear[:,None,None]),target,standard)/S
    invalid=unsafe(result)
    result[invalid]=standard[invalid]/S
    assert ((result*S>=start-.001)&(result*S<=start+length+.001)).all()
    assert not unsafe(result).any() and (area2(result)*area2(a)>0).all()
    return result
def redo(img,a,b,s,role):
    S=len(img);pixels=img.copy()
    for W,H in sorted(set(map(tuple,s[:,2:4].tolist()))):
        ids=np.flatnonzero((s[:,2]==W)&(s[:,3]==H))
        gy,gx=np.mgrid[:H,:W];p=np.c_[gx.ravel()+.5,gy.ravel()+.5]
        chunk=max(1,70000//(W*H))
        for j in range(0,len(ids),chunk):
            sub=ids[j:j+chunk]
            query=s[sub,None,:2]+p
            v=query.reshape(-1,2)
            w=bary(np.repeat(b[sub],len(p),axis=0),v/S)
            uv=np.einsum('ij,ijk->ik',w,np.repeat(a[sub],len(p),axis=0))
            uv=np.clip(uv,np.repeat(a[sub].min(1),len(p),axis=0)-.999/S,np.repeat(a[sub].max(1),len(p),axis=0)+.999/S)
            X,Y=v.astype(int).T
            pixels[S-1-Y,X]=encode(sample(img,uv,role))
    return pixels
def repair(root,k,ind,S,out):
    meshes,full,mask=levels(root,k,ind)
    paths=out/'edits'/k;paths.mkdir(parents=True,exist_ok=True)
    stem=j(root/'index.json')[k]['base']+['','_LOD1','_LOD2'][ind[0]]
    assert min(ind) in (0,2)
    if not mask.any():return None
    old,inv=np.unique(full[mask],axis=0,return_inverse=True)
    inv=inv.ravel()
    assert abs(area2(old)).min()>1.e-15
    slots=layout(full,old,S)
    new=unfold(old,slots,S)
    book=dict(total=len(full),touched=int(mask.sum()),unique=len(old),slots=dict(Counter(str(w)+'x'+str(h)for w,h in slots[:,2:4])),padding=int(slots[0,4]),levels={},colors={})
    offset=0
    for l,(f,tree,v,g,q,dead)in meshes.items():
        update=q.copy();update[dead]=new[inv[offset:offset+dead.sum()]]
        offset+=dead.sum()
        assert not unsafe(update).any()
        assert (area2(q)*area2(update)>0).all()
        # Exact affine orientation keeps the old tangent. Numerically verify first.
        err=0
        if tangent_data(g) and dead.any():
            raw=field(g,'Vertices',3)[ids_array(g)][dead]
            n=normals(g)[dead]
            t0,b0=tangent_basis(raw,q[dead],n)
            t1,b1=tangent_basis(raw,update[dead],n)
            err=float(max(abs(t1-t0).max(),abs(b1-b0).max()))
            assert err<.00002,err
        indexed(g,'LayerElementUV/UV','LayerElementUV/UVIndex',update)
        assert np.array_equal(map_uv(g),update)
        write(tree,v,paths/f.name)
        info=dict(adjusted=int(dead.sum()),tangent_max_abs=err,after=digest(paths/f.name),before=digest(f))
        book['levels'][l]=info
    assert offset==len(inv)
    for role in ROLES:
        f=root/'staged'/k/(stem+'_'+role+'.png')
        b=np.asarray(Image.open(f))
        assert b.shape[:2]==(S,S)
        y=redo(b,old,new,slots,role)
        (paths/f.name).write_bytes(encode_png(f.read_bytes(),y))
        weights=np.asarray([[i,j,6-i-j]for i in range(7) for j in range(7-i)],float)/6
        dv=abs(sample(b,(weights@old).reshape(-1,2),role)-sample(y,(weights@new).reshape(-1,2),role))
        change=dv.max(1).reshape(len(old),-1)
        book['colors'][role]=dict(p95=round(float(np.percentile(dv,95)),4),max=round(float(dv.max()),4),
             affected=int((change.max(1)>3).sum()),max_mean=round(float(change.mean(1).max()),4),
             worst_donor_px=round(float(np.ptp(old[change.max(1).argmax()],axis=0).max()*S),3),delta_bytes=(paths/f.name).stat().st_size-f.stat().st_size)
        print(k,role,book['colors'][role],flush=True)
    return book
if __name__=='__main__':
    src,dest,key=sys.argv[1:4]
    report=repair(Path(src),key,[0,1],int(sys.argv[4]),Path(dest))
    save(Path(dest)/'records'/(key+'.json'),report)
