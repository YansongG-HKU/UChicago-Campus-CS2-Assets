"""Stabilize unsafe half-precision UVs without changing body geometry or any special mesh.
Preserve U tangent direction with a positive triangular affine map. Sample only from the prior five maps.
"""
from anchor_faces import *
from chart import area2,tangent_data
from uv_study import footprint,ROLES
from palette import sample,encode
from rays import bary
from texture_finish import encode_png
from collections import Counter
from PIL import Image
import sys,math
def unsafe(q):
    area=area2(q.astype('f4').astype('f8'))
    half=area2(q.astype('f2').astype('f8'))
    return (half*np.sign(area)<=1.e-10)|(abs(area)<1.e-10)
def layout(q,unique,S,margin=8,precise=False):
    coords0=np.concatenate([q,q.astype('f2').astype('f8')])
    if not precise:used=footprint(coords0,S,4,margin)
    else:
        # The conservative face AABBs may exhaust even a uniform atlas.
        # Locate a gap by raster, then verify every candidate tile by
        # exact polygon intersection with both FP32 and FP16 UVs below.
        from PIL import ImageDraw
        from scipy.ndimage import maximum_filter
        import shapely as sh
        raster=Image.new('1',(S//4,S//4))
        draw=ImageDraw.Draw(raster)
        for poly in np.unique(np.floor(coords0*S/4).astype('i4').reshape(-1,6),axis=0):
            draw.polygon(poly.tolist(),fill=1)
        used=maximum_filter(np.asarray(raster),size=2*(margin//4+1)+1)
    used[:2]=used[-2:]=True;used[:,:2]=used[:,-2:]=True
    length=np.ptp(unique,axis=1).max(1)*S
    # Allocation size follows the maximum donor span. Keep space for mip gutters.
    slot=np.full((len(unique),3),-1,int)
    for d in (144,128,112,96,80,64,48,40,32,28,24,20,16):
        if d>S*.16:continue
        target=(length*2.55+18)
        ids=np.where((slot[:,0]<0)&((target>=d) if d>28 else True))[0]
        if not len(ids):continue
        ids=ids[np.argsort(-length[ids],kind='stable')]
        h=d//4
        sm=np.pad(np.cumsum(np.cumsum(used,axis=0),axis=1),((1,0),(1,0)))
        coords=np.column_stack(np.where((sm[h:,h:]-sm[h:,:-h]-sm[:-h,h:]+sm[:-h,:-h])==0))
        k=0
        for y,x in coords:
            if used[y:y+h,x:x+h].any():continue
            used[y:y+h,x:x+h]=True
            slot[ids[k]]=[x*4,y*4,d]
            k+=1
            if k==len(ids):break
    if (slot[:,0]<0).any() and not precise:return layout(q,unique,S,margin,True)
    if precise:
        assert len(slot)<400
        shapes=sh.polygons(coords0*S)
        index=sh.STRtree(shapes)
        for x,y,d in slot:
            region=sh.box(x-margin,y-margin,x+d+margin,y+d+margin)
            assert not index.query(region,predicate='intersects').size
    assert (slot[:,0]>=0).all(),('no slots',len(slot),int((slot[:,0]<0).sum()))
    return slot
def unfold(original,slots,S):
    q=np.zeros_like(original)
    sizes=slots[:,2]
    pad=np.minimum(7,sizes//4)
    right=sizes-pad
    # V is affine in old V. Positive determinant keeps the tangent and normal basis.
    lo=original[:,:,1].argmin(1);hi=original[:,:,1].argmax(1);other=3-lo-hi
    F=np.arange(len(original));V=original[:,:,1]
    assert (V.max(1)>V.min(1)).all()
    q[:,:,1]=(V-V.min(1)[:,None])/np.ptp(V,axis=1)[:,None]
    q[F,other,0]=1
    flip=area2(q)*area2(original)<0
    q[flip,:,0]=1.-q[flip,:,0]
    q=(q*(right-pad)[:,None,None]+(slots[:,:2]+pad[:,None])[:,None,:])/S
    assert not unsafe(q).any() and (area2(q)*area2(original)>0).all()
    return q
def redo(img,old,new,slots,role):
    S=img.shape[0];b=img.copy()
    for d in np.unique(slots[:,2]):
        ids=np.where(slots[:,2]==d)[0]
        gy,gx=np.mgrid[:d,:d];p=np.c_[gx.ravel()+.5,gy.ravel()+.5]
        for i in range(0,len(ids),50):
            sub=ids[i:i+50];xy=slots[sub,:2]
            query=xy[:,None]+p[None,:,:]
            f=np.repeat(sub,d*d)
            w=bary(new[f],query.reshape(-1,2)/S)
            # Continue the donor across the border along its narrow axis.
            # Clamp outside long extents to avoid bringing in unrelated surfaces.
            uv=np.einsum('ij,ijk->ik',w,old[f])
            uv=np.maximum(uv,old[f].min(1))
            uv=np.minimum(uv,old[f].max(1))
            Y,X=query.reshape(-1,2).astype(int)[:,::-1].T
            b[S-1-Y,X]=encode(sample(img,uv,role))
    return b
def levels(root,k,ind):
    meshes={};used=[]
    for l in ind:
        f,m=fbx(root,k,l)
        tree,version=parse_fbx.parse(str(f));g=node(tree,'Objects/Geometry')
        q=map_uv(g);assert np.max(abs(q-m.uv))<1.e-6
        mask=unsafe(q)
        meshes[l]=(f,tree,version,g,q,mask)
        used.append(q)
    full=np.concatenate(used);mask=unsafe(full)
    return meshes,full,mask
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
    book=dict(total=len(full),touched=int(mask.sum()),unique=len(old),slots=dict(Counter(map(int,slots[:,2]))),levels={},colors={})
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
