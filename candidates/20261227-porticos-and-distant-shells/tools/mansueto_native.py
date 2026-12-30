"""Retain the original glass UV projection and slab atlas in a sealed far mesh."""
from mansueto_finish import *
from rays import unit
from replace_mesh import rewrite,flat
from bake_far import matches
def run(root,folder,out):
    stem=j(root/'index.json')[K]['base']+'_LOD2';nm=stem+'.fbx'
    cfile=root/'cache'/K/(nm+'.npz')
    before=Mesh.read(cfile)
    c,r0,r1,z=profile(pieces((before.p,before.t))[0])
    v,t=mesh(folder/(K+'.npz'))
    new=Mesh(v,t)
    q=np.zeros((len(t),3,2));normals=flat(v[t])
    # Fit affine projection directly from the native high points.
    upper=before.tri[:,:,2].max(1)>4.
    sample=before.tri[upper].reshape(-1,3)
    X=np.c_[sample[:,:2],np.ones(len(sample))]
    old=before.uv[upper].reshape(-1,2)
    mat=np.linalg.lstsq(X,old,rcond=None)[0]
    err=float(np.max(abs(X@mat-old)))
    assert err<2.e-6
    dome=new.tri[:,:,2].min(1)>.6199
    x=new.tri[dome]
    q[dome]=x[:,:,:2]@mat[:2]+mat[2]
    r=2*(z-.62)*(x[:,:,:2]-c)/(r1*r1)
    normals[dome]=unit(np.dstack([r,np.ones(r.shape[:2])]))
    normals=normals.astype('f8')
    # Assign the same stone rectangle as the reference trim onto the return.
    # Deliberate repeats of a single native material region, no new texture slots.
    lip=~dome
    ids=np.flatnonzero(lip)
    a=before.uv[np.flatnonzero((before.tri[:,:,2].max(1)<.16)&(before.tri[:,:,2].min(1)<.002)&(before.tri[:,:,0].min(1)>37.3))]
    assert len(a)
    q[lip]=a[np.arange(len(ids))%len(a)]
    # Copy each bridge triangle including local normals and its UV correspondence.
    idx,turn=matches(v,t,before)
    keep=(idx>=0)&(np.arange(len(t))>=470)
    assert sum(keep)==30
    normal0=np.load(cfile)['n']
    for i in range(3):
        mask=keep&(turn==i)
        q[mask]=np.roll(before.uv[idx[mask]],i,axis=1)
        normals[mask]=np.roll(normal0[idx[mask]],i,axis=1)
    for data in (q,q.astype('f2').astype('f8')):
        assert abs(np.linalg.det(data[:,1:]-data[:,:1])).min()>1.e-9
    rep=rewrite(root/'staged'/K/nm,cfile,out/'edits'/K/nm,v,t,q,normals)
    save(out/'records'/(K+'.json'),dict(model=rep,bridge_triangles=int(keep.sum()),uv=mat.tolist(),source_fit=err,ring_center=c.tolist(),
        axes_outer=r0.tolist(),axes_inner=r1.tolist(),peak=float(z),analytic_normals=int((dome&~keep).sum())))
    print(rep)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
