"""Match the two outer arrises of the near roof trim in the same local frame.
Keep all window charts, the projected ground and the complete shared wall unchanged."""
from bk_joinery import *
from surface import write,field,replace,tangent_basis,tangent_data,indexed,update_edges,ids_array,normals,topology,map_uv,digest
def edge(a,b):
    # Find the common end of the long face and the short return by the source
    # flashing edge. The scene-specific corner is remote from the paired wall.
    x=b.tri
    def station(x,x0,y0):
        xy=x.reshape(-1,3)
        dist=np.linalg.norm(xy[:,:2]-[x0,y0],axis=1)
        q=xy[dist<.00025]
        assert len(q) and np.ptp(q,axis=0).max()<.000005
        return q[0].copy()
    # Measured near arrises on two different sloping runs, in local metres.
    east=station(a.tri,39.74799,29.33890)
    north=station(a.tri,39.52655,29.63844)
    s=station(b.tri,39.74864,29.63844)
    z=station(b.tri,23.16323,29.63844)
    horiz=np.flatnonzero((x[:,:,0]>21.5).all(1)&(x[:,:,1]>29.38).all(1)&(x[:,:,2]>8.).all(1))
    assert len(horiz)==8
    ridge=x[horiz[-4],1].copy()
    end=x[horiz[-4],0].copy()
    assert np.linalg.norm(ridge[:2]-[39.52,29.4])<.002
    return east,north,s,z,ridge,end,horiz
def fit(a,b,paired):
    x=b.tri
    east,north,s,z,ridge,end,ids=edge(a,b)
    out=x.copy()
    def relocate_all(orig,new):
        f=np.linalg.norm(x-orig,axis=2)<.00001
        assert f.any()
        out[f]=new
    def inner(from_,to_):
        for dz in [np.zeros(3),np.array([0.,0.,.220])]:
            relocate_all(from_-dz,to_-dz)
    # The old fourth panel used an averaged end, leaving a taper down the
    # last nine metres. Reuse a station on the straight north run for the turn.
    relocate_all(s,east)
    relocate_all(z,north)
    P=east.copy();P[2]=ridge[2]
    # Project inner bend into the existing roof by its old lateral setback.
    # Wait to compute it in the frame of the side face, so both ends seat inside.
    n=normal(a.tri[np.abs(a.tri[:,:,0].max(1)-east[0])<.00003])
    normal2=n[np.argmax(n[:,0])]
    normal2[2]=0.;normal2/=np.linalg.norm(normal2)
    Q=north.copy();Q[2]=end[2];Q[1]=end[1]
    rr=.06
    Q[0]=ridge[0]-rr
    P[1]=ridge[1]-rr
    P[0]=ridge[0]-rr*abs(normal2[1]/normal2[0])
    inner(ridge,P);inner(end,Q)
    # Keep the crest within the existing roof. Re-use 40 percent of the
    # difference, limiting displacements at the kink to under two centimetres.
    for p in [x[ids[0],0],x[ids[1],2]]:
        top=p[1]<29.5
        nxt=ridge if top else north
        q=p.copy();q[2]=p[2]+(nxt[2]-p[2])*.4
        if top:inner(p,q)
        else:relocate_all(p,q)
    # Keep the existing long atlas triangles on the long north run.
    old=out[ids].copy();out[ids[:4]]=old[4:];out[ids[4:]]=old[:4]
    return out
def lower(a,b,paired,opt=1.):
    out=fit(a,b,paired)
    mask=np.zeros(len(out),bool)
    roof=next(g for g in b.groups.values()if len(g) in (92,96))
    mask[roof]=True
    # Diamond cross sections have coincident x,y on the ridge and underside.
    # Use only pairs from the actual near flashing. Do not infer a world height.
    arr=[]
    for i,g in sorted(a.groups.items()):
        t=a.tri[g]
        if len(g)<12 or t[:,:,2].min()<5. or t[:,:,2].max()<5.75 or np.ptp(t[:,:,:2],(0,1)).max()<.8:continue
        xy=t.reshape(-1,3)
        xyz=np.unique(xy,axis=0)
        positions=np.unique(xyz[:,:2].round(5),axis=0)
        for v in positions:
            zz=xyz[np.linalg.norm(xyz[:,:2]-v,axis=1)<.00002,2]
            if zz.max()-zz.min()<.268:continue
            arr.append([*v,zz.min(),zz.max()])
    arr=np.array(arr)
    def match(x):
        distances=np.linalg.norm(arr[:,:2]-x[:2],axis=1)
        score=distances+abs(arr[:,3]-x[2])
        j=np.argmin(score)
        if score[j]>.39:return
        return arr[j]
    after=out.copy();f=np.sort(roof)
    assert (np.diff(f)==1).all()
    rec=[]
    for i in f[::4]:
        for v in out[i,:2]:
            bottom=v-[0,0,.22]
            sel=(np.linalg.norm(out-bottom,axis=-1)<.00001)&mask[:,None]
            assert sel.any()
            row=match(v)
            if row is None:continue
            x,y,lo,hi=row
            # Minimize underside drift within the existing bounds. Keep the top profile.
            low=bottom[2]+opt*(lo-bottom[2])
            after[sel,2]=low
            upper=(np.linalg.norm(out-v,axis=-1)<.00001)&mask[:,None]
            # Hold the ends of the rising return below the main roof inside face.
            if not (18.<v[0]<23. and v[1]>28.) and v[0]>-33.7:
                after[upper,2]=v[2]+min(max(hi-v[2],0.),.016)
            rec.append([*v,x,y,lo,hi,low])
    return after,np.unique(np.round(rec,6),axis=0).tolist()
from edge_joint_final import trim
def final(a,b,ref,paired):
    return trim(lower(a,b,paired)[0],ref,paired)[0]
def produce(d,out,ref,paired=False):
    a=raw(d,K,0);b=raw(d,K,2)
    tri,matches=lower(a,b,paired,1.)
    tri,sills,caps=trim(tri,ref,paired)
    n=flat(tri)
    moved=np.max(abs(b.tri-tri),axis=(1,2))>.000001
    groups=sorted((int(i),g)for i,g in b.groups.items())
    roof=next(g for i,g in groups if len(g)in (92,96))
    patch=np.r_[roof,np.concatenate([r["faces"]for r in sills])]
    assert set(np.flatnonzero(moved))<=set(patch)
    t=b.t.copy()
    ids=edge(a,b)[-1];t[ids]=t[np.roll(ids,4)]
    p=np.vstack([b.p,tri[caps].reshape(-1,3)])
    t[caps]=len(b.p)+np.arange(6).reshape(2,3)
    p[t[patch].ravel()]=tri[patch].reshape(-1,3)
    assert np.max(abs(p[t]-tri))<1.e-8
    # Retain native point splits away from the flashing. The top and soffit
    # now meet at a sharp crease on the outer edge. Give each side its own normal.
    g=b.g
    active=roof[np.argsort(roof)].reshape(-1,4)[:,2:].ravel()
    # Keep opposing normals on separate control points at each closed sill.
    added=np.concatenate([r['seats'][2:4] for r in sills if r['bay']!=6])
    active=np.r_[active,added,caps-2,caps-1]
    used=np.unique(t[active])
    keep=np.unique(np.delete(t,active,axis=0))
    separate=np.intersect1d(used,keep)
    rawpoints=p@b.inv
    stable=np.flatnonzero((b.p==p[:len(b.p)]).all(1));rawpoints[stable]=b.raw[stable]
    for i,v in enumerate(separate):
        t[active]=np.where(t[active]==v,len(p)+i,t[active])
    rawpoints=np.vstack((rawpoints,rawpoints[separate]))
    assert np.max(abs(rawpoints[t]@b.R-tri))<1.e-8
    replace(g,'Vertices',rawpoints)
    it=t.copy();it[:,2]=~it[:,2];replace(g,'PolygonVertexIndex',it)
    update_edges(g,t)
    nn=normals(g).copy();nn[patch]=n[patch]@b.inv
    indexed(g,'LayerElementNormal/Normals','LayerElementNormal/NormalsIndex',nn)
    tang=tangent_data(g)
    if tang:
        for (name,old),new in zip(tang,tangent_basis(tri[patch],b.q[patch],n[patch])):
            old[patch]=new@b.inv;replace(g,name,old)
    assert np.array_equal(t,ids_array(g))and np.array_equal(b.q,map_uv(g))
    dest=out/'edits'/K/b.name
    dest.parent.mkdir(parents=True,exist_ok=True)
    assert not dest.exists()
    write(b.root,b.version,dest)
    rec=dict(paired=paired,sills=sills,caps=caps.tolist(),adjusted=np.flatnonzero(moved).tolist(),lower_matches=matches,split=separate.tolist(),
             delta_bytes=dest.stat().st_size-b.f.stat().st_size,original=digest(b.f),after=digest(dest),
             before=topology(b.p,b.t,1.e-5),current=topology(rawpoints@b.R,t,1.e-5))
    savej(out/'records'/K/'edge.json',rec)
    print(d,paired,len(matches),moved.sum(),np.round(np.min((n*b.n).sum(2)),5),rec['delta_bytes'],flush=True)
if __name__=='__main__':produce(P(sys.argv[1]),P(sys.argv[2]),P(sys.argv[3]),bool(int(sys.argv[4])))
