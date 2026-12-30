"""Carry the two existing types of stone arched openings into unused LOD2 texture space."""
from ortho import raster
from window_match import data
from scipy.ndimage import binary_dilation
from palette import sample,encode,srgb_decode,srgb_encode
from texture_finish import encode_png
from PIL import Image
import numpy as np
def groups(m):
    v=m.tri;N=m.n
    sel=(abs(N[:,2])<.065)&(v[:,:,2].min(1)>15.9)&(np.ptp(v[:,:,2],1)>2.45)&(np.ptp(v[:,:,:2],axis=1).max(1)>2.5)
    parts={}
    for i in np.flatnonzero(sel):
        f=v[i];axis=int(np.argmax(abs(N[i,:2])));sign=np.sign(N[i,axis]);Y=1-axis
        y=.5*(f[:,Y].min()+f[:,Y].max())
        z=f[:,2].max();m0=f[f[:,2].argmin(),axis]
        if abs(f[f[:,2].argmax(),axis]-m0)<.007:continue
        key=round(float(z),2)
        parts.setdefault(key,[]).append((int(i),f,axis,sign,m0,y,z))
    return [parts[k]for k in sorted(parts,reverse=True)]
def openings(root,k,out,m,uv,old):
    name=k.split('/')[-1];stem=name+'_LOD2_'
    mid=data(root/'cache',k,name,1)[0]
    groups0=groups(m)
    assert len(groups0)==2 and sum(map(len,groups0))==(7 if name=='FosterHall'else 6)
    coords=np.r_[old.uv,uv].reshape(-1,2)
    occ=raster(np.c_[coords*512,np.ones(len(coords))],np.arange(len(coords)).reshape(-1,3),512)[1]>=0
    guard=binary_dilation(occ,iterations=5)
    src=root/'staged'/k;dst=out/'edits'/k;dst.mkdir(exist_ok=True,parents=True)
    samples=[]
    for part,(x0,wid) in zip(groups0,[(143,126),(295,75)]):
        i,face,ax,sg,A,C,Z=part[0]
        z0=face[:,2].min();dy=np.ptp(face[:,1-ax])
        zlo=274;ht=216
        for j,f,axis,s,x,y,z in part:
            assert abs(dy-np.ptp(f[:,1-axis]))<.02
            uv[j,:,0]=(x0+(.5+(f[:,1-axis]-y)/dy)*wid)/512
            uv[j,:,1]=(zlo+ht*(f[:,2]-z0)/(Z-z0))/512
        V,U=np.mgrid[zlo-6:zlo+ht+6,x0-6:x0+wid+6]
        V=V.ravel();U=U.ravel()
        assert not guard[V,U].any()
        charts=[]
        for a,b in ((.25,.25),(.25,.75),(.75,.25),(.75,.75)):
            p=(U+a-x0)/wid;q=(V+b-zlo)/ht
            pos=np.zeros((len(p),3));pos[:,ax]=A+.32*sg
            pos[:,1-ax]=C+dy*(p-.5);pos[:,2]=z0+(Z-z0)*q
            idx,d,bc=mid.cast(pos,np.broadcast_to(-sg*np.eye(3)[ax],pos.shape))
            # The original dark lancet and its surrounds. All other
            # texels use stone from the existing wall tile. Reject any
            # hit from another roof, dormer, light box or neighbouring face.
            pick=(idx>=0)&(d<.351)&(d>.004)&(abs(pos[:,1-ax]-C)<.424)&(pos[:,2]>Z-3.06)&(pos[:,2]<Z-1.29)
            assert pick.sum()>32
            tile=.016+.464*np.stack([p.clip(0,1),q.clip(0,1)],1)
            charts.append((pick,tile,mid.sample(idx[pick],bc[pick])))
        samples.append((V,U,charts))
    rec={}
    for role in ('BaseColor','MaskMap','Normal'):
        file=stem+role+'.png'
        f=src/file
        raw=np.array(Image.open(f));a=raw.copy();assert a.shape[:2]==(512,512)
        hi=np.asarray(Image.open(src/(name+'_'+role+'.png')))
        for V,U,charts in samples:
            colors=[]
            for pick,q,maps in charts:
                v=sample(raw,q,role)
                if role=='Normal':v[pick]=[128.,128.,255.]
                else:v[pick]=sample(hi,maps,role)
                if role=='BaseColor':v[:,:3]=srgb_decode(v[:,:3])
                colors.append(v)
            z=np.mean(colors,0)
            if role=='BaseColor':z[:,:3]=srgb_encode(z[:,:3])
            elif role=='Normal':
                n=z[:,:3]-127.5;z[:,:3]=127.5+127.5*n/np.linalg.norm(n,axis=1)[:,None]
            a[511-V,U]=encode(z)
        changed=np.any(a!=raw,2);assert not (changed[::-1]&guard).any()
        if role=='BaseColor':assert (a[:,:,3]==raw[:,:,3]).all()
        if changed.any():(dst/file).write_bytes(encode_png(f.read_bytes(),a))
        rec[role]=dict(changed=int(changed.sum()),old_footprint_touched=0,protected_border_pixels=5,
           aperture_faces=[len(g) for g in groups0],old_size=int(f.stat().st_size),new_size=int((dst/file).stat().st_size))
    return rec
