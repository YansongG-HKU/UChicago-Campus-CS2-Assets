"""Bake the shared openings into unused texels of the actual 1024 px atlas. Preserve all old maps outside four gutters."""
from ida_join import *
from mesh_choice import mesh
from bake_far import matches,rewrite,encode_png
from native_palette import match_patch
from uv_study import ROLES
from palette import sample,encode
from PIL import Image
from surface import flat
from chart import area2
from scipy.ndimage import distance_transform_edt
from ortho import raster
def coords(axis,sill):
    return (822+104*axis,12+96*sill,77,82)
def prep(m,d,body):
    records={}
    for key in d['profiles']:
        tag=(key['axis'],int(key['sill_m']>0))
        if tag in records:continue
        ax,low=tag
        x,y,w,h=coords(*tag)
        C,D=key['C'],key['D']
        l,r=key['a']-.275,key['b']+.275
        # Half-pier gutters extend laterally into the return at the four ends.
        yy,xx=np.mgrid[y-5:y+h+5,x-12:x+w+12]
        X=xx.ravel();Y=yy.ravel()
        a=(X+.5-x)/w
        b=(Y+.5-y)/h
        points=np.zeros((len(X),3))
        points[:,ax]=l+(r-l)*a.clip(.006,.994)
        points[:,1-ax]=C-.4
        points[:,2]=key['h']*b.clip(.003,.984)
        eye=np.zeros_like(points);eye[:,1-ax]=1.
        f,depth,bary=m.cast(points,eye)
        solid=(f>=0)&(depth<D-C+.42)
        # Use the arch field, including actual stone mullions and reveals.
        # A ray may hit a neighbouring run just at a corner. Use the flat
        # stone bleed instead of introducing a false void in the half pier.
        uv=np.zeros((len(f),2))
        uv[solid]=m.sample(f[solid],bary[solid])
        near=distance_transform_edt(~solid.reshape(xx.shape),return_distances=False,return_indices=True)
        uv=uv.reshape(*xx.shape,2)[tuple(near)].reshape(-1,2)
        masks=(points[:,2]>.001)&(a<1)&(a>0)
        assert not np.any(~solid&((a<.02)|(a>.98)))
        records[tag]=(Y,X,uv,solid)
    return records
def transfer4(root,geo,out):
    row=j(root/'index.json')[K];stem=row['base']
    mid,_,=[*data(root/'cache',K,stem,1)];old,win=data(root/'cache',K,stem,2)
    v,t=mesh(geo/(K+'.npz'));q0=j(geo/(K+'.json'));body=Mesh(v,t)
    idx,rot=matches(v,t,old)
    q=np.zeros((len(t),3,2));f=stem+'_LOD2.fbx'
    cache=root/'cache'/K/(f+'.npz')
    shade=flat(body.tri);norm=np.load(cache)['n'].astype('f8')
    for i in range(3):
        sel=(idx>=0)&(rot==i)
        q[sel]=np.roll(old.uv[idx[sel]],i,axis=1)
        shade[sel]=np.roll(norm[idx[sel]],i,axis=1)
    panels=q0['panels'];start=len(t)-2*len(panels)
    swatch=old.uv.mean(1)
    stone=(swatch[:,0]<.25)&(swatch[:,1]>.5)&(swatch[:,1]<.75)
    roof=(swatch[:,0]>.25)&(swatch[:,0]<.5)&(swatch[:,1]>.5)&(swatch[:,1]<.75)
    for i in np.flatnonzero(idx[:start]<0):
        g=body.tri[i]
        if .1<body.n[i,2]<.999 and g[:,:,].mean(0)[2]>6.:
            q[i]=match_patch(old,g,body.n[i],roof)[0]
        else:
            # Select authored cut stone, never an image of a neighbouring
            # window. New short returns share a consistent world-space scale.
            az=np.abs(body.n[i]).argmax()
            coords2=np.delete(g,az,axis=1)
            rate=min(.009,.21/np.ptp(coords2,axis=0).max())
            q[i]=[.122,.619]+(coords2-(coords2.max(0)+coords2.min(0))*.5)*rate
    for i,(axis,sill,l,r,H) in enumerate(panels):
        x,y,w,h=coords(axis,sill)
        pos=body.tri[start+i*2:start+i*2+2]
        q[start+i*2:start+i*2+2]=np.stack([x+w*(pos[:,:,axis]-l)/(r-l),y+h*pos[:,:,2]/H],2)/1024
    q=q.astype('f4').astype('f8')
    assert q.min()>0 and q.max()<1,q.max()
    assert np.min(abs(area2(q.astype('f2').astype('f8'))))>1.e-10
    rec=prep(mid,q0,body)
    tex=np.vstack([old.uv,q[:start],win.uv]).reshape(-1,2)
    seen=raster(np.c_[tex*1024,np.ones(len(tex))],np.arange(len(tex)).reshape(-1,3),1024)[1]>=0
    dst=out/'edits'/K;dst.mkdir(exist_ok=True,parents=True)
    maps={}
    for role in ROLES:
        name=stem+'_LOD2_'+role+'.png';original=root/'staged'/K/name
        color=np.array(Image.open(original));src=np.asarray(Image.open(original.with_name(stem+'_'+role+'.png')))
        prev=color.copy()
        for tag,(Y,X,uv,solid)in rec.items():
            assert not np.any(seen[Y,X])
            val=encode(sample(src,uv,role))
            if val.shape[1]<color.shape[2]:val=np.c_[val,prev[1023-Y,X,val.shape[1]:]]
            if role=='BaseColor':val[:,3]=255*solid.astype(np.uint8)
            if role=='Normal':
                # A single repeated chart is viewed from opposite sides.
                # Use the neutral tangent-space swatch on this narrow strip.
                val[:]=prev[1023-Y,X]
            color[1023-Y,X]=val
        changes=(color!=prev).any(2)
        report=dict(changed_texels=int(changes.sum()),old_texels_covered=int(np.sum(seen&changes[::-1])),original_bytes=original.stat().st_size)
        if changes.any():
            raw=encode_png(original.read_bytes(),color)
            (dst/name).write_bytes(raw);report['new_bytes']=len(raw)
        maps[role]=report
    report=dict(charts=len(rec),dimensions=1024,records=maps,unchanged_faces=int((idx>=0).sum()),panels=len(panels),profile_faces=int(len(panels)*2))
    report['rewrite']=rewrite(root/'staged'/K/f,cache,dst/f,v,t,q,shade)
    save(out/'records'/(K+'.json'),report);print(maps)
if __name__=='__main__':transfer4(*map(Path,sys.argv[1:]))
