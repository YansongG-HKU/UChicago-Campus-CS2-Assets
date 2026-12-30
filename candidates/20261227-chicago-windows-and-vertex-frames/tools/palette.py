"""Preserve level-0 samples in unused aligned swatches in the existing textures."""
from pathlib import Path
import sys,numpy as np,io,struct,zlib
from PIL import Image

def chunks(data):
    assert data[:8]==b'\x89PNG\r\n\x1a\n'
    i=8
    while i<len(data):
        n=int.from_bytes(data[i:i+4],'big')
        c=data[i:i+12+n]
        assert zlib.crc32(c[4:-4])==int.from_bytes(c[-4:],'big')
        yield c
        i+=12+n
    assert i==len(data)

def idat(cs):
    return b''.join(c[8:-4] for c in cs if c[4:8]==b'IDAT')

def save_png(data,colors,coords,dim):
    # Keep original filter selection on each row. Recompute prediction only inside
    # the swatches and on their right and lower borders, always from the final RGB(A).
    parts=list(chunks(data))
    h=struct.unpack('>2I5B',parts[0][8:-4])
    size=h[0]
    assert h[:3]==(size,size,8) and h[3] in (2,6) and h[4:]==(0,0,0)
    pixels=np.array(Image.open(io.BytesIO(data)))
    channels=pixels.shape[2]
    todo=[]
    changed=0
    for col,(x,y) in zip(colors,coords):
        block=pixels[y:y+dim,x:x+dim]
        modified=int(np.any(block!=col,axis=2).sum())
        if modified:
            changed+=modified
            block[:]=col
            todo.append((x,y))
    if not todo:return data,0
    raw=zlib.decompress(idat(parts))
    rows=np.frombuffer(raw,dtype='u1').reshape(size,1+size*channels).copy()
    del raw
    r=dim+1
    for a,b in todo:
        assert 1<=a<size-r and 1<=b<size-r
        tile=pixels[b-1:b+r,a-1:a+r].astype('i2')
        left,above,diag=tile[1:,:-1],tile[:-1,1:],tile[:-1,:-1]
        pred=tile[1:,1:].copy()
        kinds=rows[b:b+r,0]
        for mode,vec in enumerate((left,above,(left+above)//2),1):
            mask=kinds==mode
            if mask.any():pred[mask]-=vec[mask]
        mask=kinds==4
        if mask.any():
            da=abs(above-diag)
            db=abs(left-diag)
            dc=abs(left+above-2*diag)
            p=np.where((da<=db)&(da<=dc),left,np.where(db<=dc,above,diag))
            pred[mask]-=p[mask]
        rows[b:b+r,1+a*channels:1+(a+r)*channels]=pred.reshape(r,-1).astype('u1')
    body=zlib.compress(rows.tobytes(),8)
    seg=b'IDAT'+body
    compressed=struct.pack('>I',len(body))+seg+struct.pack('>I',zlib.crc32(seg))
    dest=[data[:8]]
    for c in parts:
        if c[4:8]!=b'IDAT':dest.append(c)
        elif compressed:
            dest.append(compressed)
            compressed=None
    result=b''.join(dest)
    assert [c for c in chunks(result) if c[4:8]!=b'IDAT']==[c for c in parts if c[4:8]!=b'IDAT']
    assert np.array_equal(np.asarray(Image.open(io.BytesIO(result))),pixels)
    return result,changed

def srgb_decode(x):
    x=x/255.
    return np.where(x<=0.04045,x/12.92,((x+.055)/1.055)**2.4)
def srgb_encode(x):
    return np.where(x<=.0031308,12.92*x,1.055*np.maximum(x,0)**(1/2.4)-.055)*255
def sample(img,uv,role,linear_light=True):
    h,w,c=img.shape
    z=uv*[w,-h]+[-.5,h-.5]
    a,b=np.floor(z).astype(int).T
    u,v=(z-np.floor(z)).T
    p=np.stack([img[(b+j)%h,(a+i)%w] for i,j in [(0,0),(1,0),(0,1),(1,1)]],1).astype('f8')
    weights=np.stack([(1-u)*(1-v),u*(1-v),v*(1-u),u*v],1)
    if role=='BaseColor' and linear_light:p[:,:,:3]=srgb_decode(p[:,:,:3])
    colors=np.einsum('ni,nic->nc',weights,p)
    if role=='BaseColor' and linear_light:colors[:,:3]=srgb_encode(colors[:,:3])
    return colors

def encode(q):return np.rint(q).clip(0,255).astype('u1')

def rebake(img,role,chart,original,dim):
    # Inverse-map individual texel centres to the source triangle. Extend its
    # boundary samples across the gutter. Chart coordinates are Y up.
    y,x=np.mgrid[:dim,:dim]
    pts=np.stack([x+.5-dim/2,dim/2-.5-y],axis=2).reshape(-1,2)/(dim//4)
    ab=(pts-chart[0]) @ np.linalg.inv(chart[1:]-chart[:1])
    bary=np.column_stack([1-ab.sum(1),ab]).clip(0,1)
    bary/=bary.sum(1,keepdims=True)
    uv=bary@original
    return encode(sample(img,uv,role)).reshape(dim,dim,-1)
