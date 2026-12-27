"""Bake real upper lattice widths from the intermediate structure into existing tinted LOD2 glass."""
from mansueto_native import *
from bake_far import encode_png
from palette import sample,encode,srgb_decode,srgb_encode
from PIL import Image
import shutil
def run(root,geo,dest):
    src=root/'staged'/K;out=dest/'edits'/K
    base=j(root/'index.json')[K]['base']
    meta=j(geo/'records'/(K+'.json'));u=np.array(meta['uv'])
    c=np.array(meta['ring_center']);axes=np.array(meta['axes_inner'])
    upper=Mesh.read(root/'cache'/K/(base+'_LOD1.fbx.npz'))
    # Exclude the rim, underground slab and connector by using the actual rib elevation.
    q=upper.tri
    keep=(q[:,:,2].min(1)>.621)&(q[:,:,1].max(1)<9.60)&(q[:,:,2].max(1)>.63)
    assert keep.any()
    v,t=subset(upper.p,upper.t,keep);m=Mesh(v,t,upper.uv[keep])
    S=1024;y,x=np.mgrid[:S,:S]
    uv=np.column_stack([x.ravel()+.5,S-y.ravel()-.5])/S
    pos=(uv-u[2])@np.linalg.inv(u[:2])
    rr=np.linalg.norm((pos-c)/axes,axis=1)
    covers=np.flatnonzero(rr<1.001)
    take=[];samples=[]
    for dx in (-1/3,0.,1/3):
        for dy in (-1/3,0.,1/3):
            p=pos[covers]+np.array([dx,dy])/S@np.linalg.inv(u[:2])
            x=np.column_stack([p,np.full(len(p),15.)])
            i,d,w=m.cast(x,np.broadcast_to([0.,0.,-1.],x.shape))
            valid=i>=0
            height=15.-d
            expect=.62+(meta['peak']-.62)*(1.-np.sum(((p-c)/axes)**2,1))
            valid&=(abs(height-expect)<.18)
            take.append(covers[valid]);samples.append(m.sample(i[valid],w[valid]))
    i=np.concatenate(take);q=np.concatenate(samples)
    t,count=np.unique(i,return_counts=True)
    assert 0<count.max()<=9
    out.mkdir(exist_ok=True,parents=True)
    shutil.copy2(geo/'edits'/K/(base+'_LOD2.fbx'),out/(base+'_LOD2.fbx'))
    files={}
    for role in ('BaseColor','MaskMap','ControlMask','Emissive','Normal'):
        file=base+'_LOD2_'+role+'.png'
        old=np.asarray(Image.open(src/file));mid=np.asarray(Image.open(src/(base+'_'+role+'.png')))
        values=sample(mid,q,role)
        col=old.reshape(S*S,-1).copy()
        if role=='Normal':
            assert np.all(old==[128,128,255]) and np.max(abs(values-[128,128,255]))<1.
            continue
        mix=col[t].astype('f8')
        if role=='BaseColor':
            mix[:,:3]=srgb_decode(mix[:,:3]);values[:,:3]=srgb_decode(values[:,:3])
        for a in range(mix.shape[1]):
            weighted=np.bincount(i,weights=values[:,a],minlength=S*S)
            mix[:,a]=(mix[:,a]*(9-count)+weighted[t])/9.
        if role=='BaseColor':mix[:,:3]=srgb_encode(mix[:,:3])
        col[t]=encode(mix)
        if np.array_equal(col.reshape(old.shape),old):continue
        raw=encode_png((src/file).read_bytes(),col.reshape(old.shape));(out/file).write_bytes(raw)
        files[role]=dict(delta=len(raw)-(src/file).stat().st_size,changed_texels=int(np.any(old!=col.reshape(old.shape),axis=-1).sum()))
    meta.update(grid=dict(opaque_mid_faces=int(keep.sum()),coverage_hits=len(i),nine_rays_per_texel=len(covers),maps=files))
    save(dest/'records'/(K+'.json'),meta)
    print(meta['grid'])
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
