"""Extend opaque face samples along sharp UV tips that escape a centre-only bake."""
from alpha_delta import locate
from free_tile import *
from scipy.spatial import cKDTree
from precision import overlap
from scipy.ndimage import map_coordinates
def region(q,alpha,r=6.1):
    H,W=alpha.shape
    base=q*np.array([W,-H])+[-.5,H-.5]
    closest=np.full_like(alpha,1.e9,dtype=float)
    owner=np.full(alpha.shape,-1,dtype='i4')
    for i,p in enumerate(base):
        lo=np.maximum(0,np.floor(p.min(0)-r).astype(int))
        hi=np.minimum([W,H],np.ceil(p.max(0)+r).astype(int)+1)
        u,v=lo;U,V=hi
        y,x=np.nonzero(alpha[v:V,u:U]==0)
        if not len(y):continue
        y+=v;x+=u
        for a,b in zip(p,np.roll(p,1,0)):
            h,j=b-a
            t=np.clip(((x-a[0])*h+(y-a[1])*j)/(h*h+j*j),0.,1.)
            s=(x-a[0]-t*h)**2+(y-a[1]-t*j)**2
            m=(s<closest[y,x])&(s<=r*r)
            closest[y[m],x[m]]=s[m]
            owner[y[m],x[m]]=i
    return owner,np.sqrt(closest)
def work(d,k,out,verbose=True):
    R=locate(d,k,2)
    if R is None:return
    a,A,I,y,x,f,p=R
    if len(f) or A[I>=0].min()!=255 or (A!=0).all():return
    # All original face interiors have opacity 255. No partially covered face or cutout card qualifies.
    owner,D=region(a.uv.astype('f8'),A)
    hits=(D<1.55)&(owner>=0)
    ids=np.unique(owner[hits])
    if not len(ids):return
    used=np.bincount(I[I>=0],minlength=len(a.t))
    if not np.min(used[ids]):print('UNSAMPLED',k,flush=True);return
    if not out:
        print(k,len(ids),int(hits.sum()),len(a.t),round(float(D.min()),3),int(np.sum(np.isin(owner,ids))),flush=True)
        return
    # Restrict padding to triangles with a real deficit at the edge of their chart.
    # Copy all channels from the same triangle to keep its tangent frame, masks and color together.
    assert len(f)==0
    territory=np.isin(owner,ids)
    # At the coarsest tested level a thin tip can straddle four boxes even
    # after its primary gutter is present. Restrict the second pass to
    # actual failures on FP32 or FP16, and to empty source texels.
    from tip_fit import stations,scale
    soft=A.copy();soft[territory]=255
    T=scale(soft,8).astype(float);H,W=T.shape
    tail=np.zeros_like(territory)
    for typ in ['f2','f4']:
        c=stations(A,a.uv.astype(typ).astype('f8'))
        U=np.c_[(1.-c[:,1])*H-.5,c[:,0]*W-.5]
        v=map_coordinates(T,U.T,order=1,mode='grid-wrap')
        for j0,i0 in np.unique(np.floor(U[v<=127.5]).astype(int),axis=0):
            for ji in (0,1):
                for ii in (0,1):
                    r=((j0+ji)%H)*8;s=((i0+ii)%W)*8
                    tail[r:r+8,s:s+8]=True
    new=tail&(soft==0)
    if new.any():
        # Use the closest valid source, including at a wrap boundary.
        yy,xx=np.where(new)
        y0,x0=np.where(I>=0)
        src=cKDTree(np.c_[y0,x0],boxsize=A.shape)
        gap,match=src.query(np.c_[yy,xx])
        assert max(gap)<24.
        owner[yy,xx]=I[y0[match],x0[match]]
        territory|=new;ids=np.unique(owner[territory])
    y,x=np.where(territory)
    assert (I[y,x]<0).all()and (A[y,x]==0).all()
    ry=y.copy();rx=x.copy();dist=[]
    for i in ids:
        Y,X=np.where(I==i);which=np.where(owner[y,x]==i)[0]
        h,n=cKDTree(np.c_[Y,X]).query(np.c_[y[which],x[which]])
        ry[which]=Y[n];rx[which]=X[n]
        extended=which[new[y[which],x[which]]]
        if len(extended):
            diff,ml=cKDTree(np.c_[Y,X],boxsize=A.shape).query(np.c_[y[extended],x[extended]])
            assert diff.max()<24.
            ry[extended]=Y[ml];rx[extended]=X[ml]
            h[new[y[which],x[which]]]=diff
        assert (I[ry[which],rx[which]]==i).all()
        dist.append(dict(face=int(i),sources=len(Y),pixels=len(which),max_distance_px=round(float(h.max()),4)))
    assert (A[ry,rx]==255).all()
    records={};b=asset(d,k,2)
    for name in ROLES:
        file=texture(b,name)
        if not file.exists():continue
        raw=file.read_bytes();im=np.array(Image.open(io.BytesIO(raw)));im0=im.copy()
        assert im.shape[:2]==A.shape
        im[y,x]=im0[ry,rx]
        assert np.array_equal(im[I>=0],im0[I>=0])
        assert np.array_equal(im[A!=0],im0[A!=0])
        blob=raw
        if not np.array_equal(im0,im):
            dst=out/'edits'/k/file.name;dst.parent.mkdir(exist_ok=True,parents=True)
            b0=encode_png(raw,im);cc=compact(b0,2);cc=cc[0]if isinstance(cc,tuple)else cc
            blob=min((cc,b0),key=len)
            assert np.array_equal(np.asarray(Image.open(io.BytesIO(blob))),im)
            with dst.open('xb')as q:q.write(blob)
        records[name]=dict(file=file.name,pixels=int((im!=im0).any(2).sum()),before=sha256(raw).hexdigest(),after=sha256(blob).hexdigest(),delta_bytes=len(blob)-len(raw))
    stats=dict(witnesses=dist,charts=len(ids),mip8_additional=int(new.sum()),touched=len(x),texels_under_body=int((I>=0).sum()),blank_centres_in_footprint=int(hits.sum()),
        min_distance_px=round(float(D.min()),5),textures=records)
    savej(out/'records'/k/'tip.json',stats)
    print(k,len(ids),len(x),sum(q['delta_bytes']for q in records.values()),flush=True)
if __name__=='__main__':
 d=P(sys.argv[1]);out=None if sys.argv[2]=='-'else P(sys.argv[2])
 for k in sys.argv[3:]or sorted(j(d/'index.json')):work(d,key(k),out)
