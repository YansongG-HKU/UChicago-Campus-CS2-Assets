"""Correct only missing corner frames. Preserve polygons, UVs, weights and valid corners."""
from raw_channels import *
from surface import normal,flat,corners
def length(x):return np.linalg.norm(x,axis=2)
def repair_channels(f,dest):
    tree,ver=parse_fbx.parse(str(f))
    g=node(tree,'Objects/Geometry')
    v=corners(g);n=normals(g);q=map_uv(g)
    assert np.isfinite(v).all() and np.isfinite(q).all()
    pair=tangent_data(g)
    if not pair:return
    assert len(pair)==2
    broken=length(n)<1.e-8
    undefined=broken.copy()
    broken|=abs((n*flat(v)).sum(2))<.0001
    bad=broken.copy()
    for name,x in pair:bad|=(length(x)<1.e-8)
    if not bad.any():return
    mask=bad.any(1)
    r=n.copy()
    if broken.any():
        use=broken.any(1)
        r[broken]=flat(v[use])[broken[use]]
        assert np.array_equal(r[~broken],n[~broken])
        indexed(g,'LayerElementNormal/Normals','LayerElementNormal/NormalsIndex',r)
        assert np.array_equal(normals(g),r)
    # Orthonormalize in the FBX coordinate frame. The sign along V is
    # taken from the source chart, including reflected UV coordinates.
    t,b=tangent_basis(v[mask],q[mask],r[mask])
    N=norm(r[bad])
    T=t[bad[mask]];B=b[bad[mask]]
    err=float(max(abs((T*N).sum(-1)).max(),abs((B*N).sum(-1)).max(),abs((B*T).sum(-1)).max()))
    assert err<1.e-6
    for (key,old),values in zip(pair,[T,B]):
        new=old.copy()
        new[bad]=values
        replace(g,key,new)
        assert np.array_equal(new[~bad],old[~bad]) and length(new).min()>.98
    dest.mkdir(exist_ok=True,parents=True);p=dest/f.name
    assert not p.exists()
    write(tree,ver,p)
    before=inspect_raw(f);after=inspect_raw(p)
    for tag in ['Normals','Tangents','Binormals']:assert not after[0][tag][0]
    return dict(before=before,after=after,corners=int(bad.sum()),faces=int(mask.sum()),
        flat_fallback=int(broken.sum()),null_normals=int(undefined.sum()),orthogonal_error=err,
        new_normal_min_cos=float((N*flat(v[mask])[bad[mask]]).sum(1).min()),source=digest(f),sha256=digest(p))
def run(root,dest,inventory,rx):
    import re,traceback
    rows={}
    for file,data in j(inventory).items():
        if not re.search(rx,file):continue
        if not any(n.get(t,[0])[0] for n in data for t in ['Normals','Tangents','Binormals']):continue
        k=file.rsplit('/',1)[0]
        f=root/'staged'/file
        try:
            a=repair_channels(f,dest/'edits'/k)
            rows[file]=a
            print('OK',file,a['corners'],a['flat_fallback'],a['new_normal_min_cos'],flush=True)
        except Exception as e:
            print('FAILED',file,repr(e),flush=True)
            traceback.print_exc()
    save(dest/'changes.json',rows)
if __name__=='__main__':run(*map(Path,sys.argv[1:4]),sys.argv[4]if len(sys.argv)>4 else '.')
