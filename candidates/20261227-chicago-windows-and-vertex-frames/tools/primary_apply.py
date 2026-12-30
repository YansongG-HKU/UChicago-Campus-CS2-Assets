"""Apply validated local shifts and allocate new padded charts only to the residual pieces."""
from guard25_01 import *
import traceback
def repair(root,k,ind,S,out,package):
    meshes,full,mask=levels(root,k,ind)
    paths=out/'edits'/k;paths.mkdir(parents=True,exist_ok=True)
    stem=j(root/'index.json')[k]['base']+['','_LOD1','_LOD2'][ind[0]]
    assert min(ind) in (0,2)
    if not mask.any():return None
    old,inv=np.unique(full[mask],axis=0,return_inverse=True)
    inv=inv.ravel()
    assert abs(area2(old)).min()>1.e-15
    slots=package['slots']
    allocate=package['risk']
    assert np.array_equal(old,package['old'])
    new=package['new']
    book=dict(total=len(full),touched=int(mask.sum()),unique=len(old),slots=dict(Counter(str(w)+'x'+str(h)for w,h in slots[:,2:4])),padding=int(slots[0,4]),levels={},colors={})
    book.update(local=int((~allocate).sum()),extra=int(allocate.sum()),
      local_px_max=round(float(np.linalg.norm((old-new)*S,axis=2)[~allocate].max()),7))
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
        y=redo(b,old[allocate],new[allocate],slots,role)
        (paths/f.name).write_bytes(encode_png(f.read_bytes(),y))
        weights=np.asarray([[i,j,6-i-j]for i in range(7) for j in range(7-i)],float)/6
        dv=abs(sample(b,(weights@old).reshape(-1,2),role)-sample(y,(weights@new).reshape(-1,2),role))
        change=dv.max(1).reshape(len(old),-1)
        book['colors'][role]=dict(p95=round(float(np.percentile(dv,95)),4),max=round(float(dv.max()),4),
             affected=int((change.max(1)>3).sum()),max_mean=round(float(change.mean(1).max()),4),
             worst_donor_px=round(float(np.ptp(old[change.max(1).argmax()],axis=0).max()*S),3),delta_bytes=(paths/f.name).stat().st_size-f.stat().st_size)
        np.save(out/(k.split('/')[1]+'-'+role+'.npy'),change)
        print(k,role,book['colors'][role],flush=True)
    return book

if __name__=='__main__':
    root,plans,dst=map(Path,sys.argv[1:4])
    for f in sorted(plans.glob('*.npz')):
        if len(sys.argv)>4 and f.stem not in sys.argv[4:]:continue
        k='Columbia/'+f.stem
        try:
            package=np.load(f)
            v=repair(root,k,[0,1],int(package['S']),dst,package)
            save(dst/'records'/(k+'-0.json'),v)
        except Exception as e:
            print('FAILED',k,repr(e),flush=True);traceback.print_exc()
