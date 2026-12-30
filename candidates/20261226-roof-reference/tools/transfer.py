"""Sample selected native source UV rectangles into isolated gutters in LOD2, without new materials."""
from pathlib import Path
import json,io
import numpy as np
from PIL import Image
from uv_study import ROLES,footprint
from palette import sample,save_png,encode
from chart import area2

def reserve(uv,n,size,prefer,minimum=16):
    for dim in (256,128,64,32,16):
        if dim>prefer or dim<minimum:continue
        for margin in [dim,max(8,dim//2),max(8,dim//4)]:
            used=footprint(uv,size,dim,margin)
            used[[0,-1],:]=True
            used[:,[0,-1]]=True
            valid=np.argwhere(~used)
            if len(valid)>=n:
                return dim,margin,valid[:n,::-1]*dim
    raise ValueError(('No free atlas slots',size,n))

def transfer(source,dest,groups,out,prefer=128,minimum=16,removed=()):
    # Full per-group affine remapping retains relative coordinates and handedness.
    # Corners are at least 1/8 of a cell from the outer edge.
    target=dest.f.parent
    srcstem=source.base if source.level<2 else source.stem
    S=Image.open(target/(dest.stem+'_BaseColor.png')).size[0]
    block=np.ones(len(dest.q),bool)
    block[np.asarray(removed,int)]=False
    dim,margin,corners=reserve(dest.q[block],len(groups),S,prefer,minimum)
    dst=[];coords=[];sample_grid=[]
    yy,xx=np.mgrid[:dim,:dim]
    points=np.stack([xx+.5,dim-.5-yy],axis=-1).reshape(-1,2)
    for (x,y),q in zip(corners,groups):
        lo=q.min((0,1))
        hi=q.max((0,1))
        mid=(lo+hi)/2
        scale=(dim*.65)/max(hi-lo)
        uv=((q-mid)*scale+[x+dim/2,y+dim/2])/S
        assert (np.sign(area2(uv))==np.sign(area2(q))).all()
        assert (abs(area2(uv.astype('f2').astype('f8')))>2e-9).all(),('precision',dim)
        dst.append(uv)
        coords.append((x,S-y-dim))
        sample_grid.append(np.clip((points-dim/2)/scale+mid,lo,hi))
    record=dict(slot_size=dim,gutter_exclusion=margin,texture_size=S,slots=len(coords),roles={})
    source_folder=source.f.parent
    for role in ROLES:
        src=np.asarray(Image.open(source_folder/(srcstem+'_'+role+'.png')))
        name=dest.stem+'_'+role+'.png'
        data=(target/name).read_bytes()
        tiles=[encode(sample(src,grid,role)).reshape(dim,dim,-1) for grid in sample_grid]
        del src
        new,n=save_png(data,tiles,coords,dim)
        record['roles'][role]=dict(changed_pixels=n,delta_bytes=len(new)-len(data))
        if n:
            f=out/dest.k/name
            f.parent.mkdir(parents=True,exist_ok=True)
            f.write_bytes(new)
    return dst,record
