"""Reuse the original multi-channel charts at LOD2. Reproject only when the two atlases differ."""
from pathlib import Path
import sys, numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import maximum_filter
from guard8 import unsafe,ROLES
from palette import sample,encode,srgb_decode,srgb_encode
from texture_finish import encode_png
from chart import area2
from review import j,save
from surface import Asset,normal,flat
from support_scan import tags
def asset(root,k,l):
    return Asset(root/'staged',root/'cache',k,j(root/'index.json')[k]['base'],l)
def texture(a,role):
    return a.f.parent/((a.stem if a.level==2 else a.base)+'_'+role+'.png')
def stats(t):
    return np.r_[t.reshape(-1,3).min(0),t.reshape(-1,3).max(0)].round(6).tolist()
def weights(n=11):
    s=[(.37+i,.41+j,n-.78-i-j) for i in range(n)for j in range(n-i)]
    return np.array(s)/n
def samples(a,b,u,v,W=None):
    if W is None:W=weights()
    q,r=[np.einsum('ij,njk->nik',W,x).reshape(-1,2)for x in (u,v)]
    errors={}
    for role in ROLES:
        imgs=[np.array(Image.open(texture(w,role) if isinstance(w,Asset) else w[role]))for w in (a,b)]
        p,h=[sample(im,points,role)for im,points in zip(imgs,(q,r))]
        if p.shape[1]!=h.shape[1]:
            if role not in ('BaseColor','Emissive'):raise ValueError(role)
            for x in (p,h):
                if x.shape[1]==4:assert x[:,3].min()>254.9
            p,h=p[:,:3],h[:,:3]
        d=np.max(abs(p-h),1)
        errors[role]=dict(probes=len(d),maximum=round(d.max(),4),mean=round(d.mean(),4),
                     p95=round(np.percentile(d,95),4),gt8=int((d>8).sum()))
    return errors
def blocks(q):
    # Connected UV boxes with positive overlap must share a transform.
    a,b=q.min(1),q.max(1)
    rest=np.ones(len(q),bool)
    while rest.any():
        take=np.zeros(len(q),bool)
        take[np.flatnonzero(rest)[0]]=True
        while True:
            lo=a[take].min(0);hi=b[take].max(0)
            mask=((b>lo-1.e-8)&(a<hi+1.e-8)).all(1)&rest
            if (take==mask).all():break
            take=mask
        rest[take]=False
        yield np.flatnonzero(take),lo,hi
def slots(q,regions,S,cap):
    import shapely as sh
    current=np.r_[q.astype('f4').astype('f8'),q.astype('f2').astype('f8')]
    polys=sh.polygons(current*S);index=sh.STRtree(polys)
    bitmap=Image.new('1',(S,S))
    draw=ImageDraw.Draw(bitmap)
    for tri in np.floor(current*S).astype(int):
        draw.polygon(tri.flatten().tolist(),fill=1)
    for margin in (9,6,4):
        used=maximum_filter(np.asarray(bitmap),size=margin*2+3)
        used[:margin]=used[-margin:]=True
        used[:,:margin]=used[:,-margin:]=True
        chosen=[]
        for ids,lo,hi in regions:
            k=0
            total=np.pad(used.cumsum(0).cumsum(1),((1,0),(1,0)))
            for size in (192,160,128,112,96,80,64,56,48,40,32,28,24,20,16):
                if size>cap:continue
                avail=total[size:,size:]-total[:-size,size:]-total[size:,:-size]+total[:-size,:-size]
                yy,xx=np.where(avail[::2,::2]==0)
                for y,x in zip(yy*2,xx*2):
                    if index.query(sh.box(x-margin,y-margin,x+size+margin,y+size+margin),predicate='intersects').size:continue
                    chosen.append((int(x),int(y),size,margin))
                    used[y:y+size,x:x+size]=True
                    k=1
                    break
                if k:break
            if not k:break
        if len(chosen)==len(regions):return chosen
    raise ValueError(('no vacant chart',len(regions),len(chosen)))
def filtered(img,lo,hi,d,pad,role):
    # Analytically integrate each target pixel footprint. Even a subpixel line
    # contributes in proportion to its coverage instead of alternating on/off.
    def interval(a,b,N):
        a*=N;b*=N
        v=np.linspace(a,b,d-2*pad)
        v=np.pad(v,(pad,pad),mode='edge')
        half=(b-a)/(2*(d-2*pad-1))
        lower=np.maximum(a,v-half)
        upper=np.minimum(b,v+half)
        i=int(np.floor(a));j=int(np.ceil(b))
        edge=np.arange(i,j)
        mat=np.maximum(0,np.minimum(upper[:,None],edge+1)-np.maximum(lower[:,None],edge))
        return i,j,mat/mat.sum(1,keepdims=True)
    x,u,A=interval(lo[0],hi[0],img.shape[1])
    y,v,B=interval(lo[1],hi[1],img.shape[0])
    block=img[::-1][y:v,x:u].astype('f4')
    if role=='BaseColor':block[:,:,:3]=srgb_decode(block[:,:,:3])
    c=np.stack([B@plane@A.T for plane in block.transpose(2,0,1)],2)
    if role=='BaseColor':c[:,:,:3]=srgb_encode(c[:,:,:3])
    if role=='Normal':
        V=c[:,:,:3]-127.5
        c[:,:,:3]=127.5+127.5*V/np.maximum(np.linalg.norm(V,axis=2,keepdims=True),.01)
    return encode(c.reshape(-1,c.shape[-1]))
def repack(a,b,u,dest,cap=96,force=False,kept=None):
    assert not unsafe(u).any()
    probe=samples(a,b,u,u)
    if not force and max(x['maximum']for x in probe.values())<5 and max(x['p95']for x in probe.values())<3:
        return u,dict(direct=True,measurements=probe)
    f=texture(b,'Normal');S=Image.open(f).width
    q=b.q if kept is None else kept
    regions=sorted(blocks(u),key=lambda x:-np.prod(x[2]-x[1]))
    free=slots(q,regions,S,cap)
    v=u.copy();pieces=[]
    for (ix,lo,hi),(x,y,size,m) in zip(regions,free):
        border=min(9,max(4,size//6))
        r=size-2*border-1
        v[ix]=((u[ix]-lo)*r/(hi-lo)+[x+border+.5,y+border+.5])/S
        pieces.append(dict(x=x,y=y,side=size,guard=m,padding=border,lo=lo.tolist(),hi=hi.tolist(),ids=ix.tolist()))
    assert not unsafe(v).any() and (area2(u)*area2(v)>0).all()
    paths={};logs={}
    for role in ROLES:
        src=texture(a,role);f=texture(b,role)
        im=np.array(Image.open(src));out=np.array(Image.open(f));raw=out.copy()
        assert out.shape[:2]==(S,S)
        for tile in pieces:
            x,y,size,pad,lo,hi=[tile[k]for k in ('x','y','side','padding','lo','hi')]
            col=filtered(im,lo,hi,size,pad,role)
            if col.shape[-1]!=out.shape[-1]:
                assert role in ('Emissive','BaseColor')
                if col.shape[-1]==3:col=np.c_[col,np.full(len(col),255,dtype='u1')]
                else:assert col[:,3].min()==255;col=col[:,:3]
            out[S-y-size:S-y,x:x+size]=col.reshape(size,size,-1)[::-1]
        n=int((out!=raw).any(2).sum());paths[role]=f
        if n:
            p=dest/b.k/f.name;p.parent.mkdir(exist_ok=True,parents=True)
            p.write_bytes(encode_png(f.read_bytes(),out));paths[role]=p
        logs[role]=dict(pixels=n,bytes_delta=paths[role].stat().st_size-f.stat().st_size)
    res=samples(a,paths,u,v)
    return v,dict(direct=False,tiles=pieces,measurements=res,prior_same_coordinates=probe,texture_delta=logs)
