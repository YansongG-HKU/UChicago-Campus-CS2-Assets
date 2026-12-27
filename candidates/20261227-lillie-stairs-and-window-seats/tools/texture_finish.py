"""Correct demonstrated negative tangent-Z samples and reduce oversize LOD2 maps by role."""
from pathlib import Path
import sys,json,io,struct,zlib,hashlib
import numpy as np
from PIL import Image
from scipy.ndimage import maximum_filter
from palette import chunks,encode,srgb_decode,srgb_encode,idat
from map_scan import masks
from uv_study import ROLES

def hashbytes(b):return hashlib.sha256(b).hexdigest()
def chunk(k,b):
    d=k+b
    return struct.pack('>I',len(b))+d+struct.pack('>I',zlib.crc32(d))
def encode_png(original,pixels):
    f=io.BytesIO()
    im=Image.fromarray(pixels)
    im.save(f,format='PNG',compress_level=2)
    parts=list(chunks(f.getvalue()))
    inputs=list(chunks(original))
    assert inputs[0][16:-4]==parts[0][16:-4]
    stream=zlib.compress(zlib.decompress(idat(parts)),8)
    result=[original[:8]]
    sent=False
    for block in inputs:
        if block[4:8]==b'IDAT':
            if not sent:result.append(chunk(b'IDAT',stream))
            sent=True
        elif block[4:8]==b'IHDR':result.append(parts[0])
        else:result.append(block)
    raw=b''.join(result)
    assert np.array_equal(np.asarray(Image.open(io.BytesIO(raw))),pixels)
    return raw
def half(p,role):
    h,w,c=p.shape;assert h==w==2048
    q=p.astype('f4')
    if role=='BaseColor':q[:,:,:3]=srgb_decode(q[:,:,:3])
    if role=='Normal':
        q[:,:,:3]=(q[:,:,:3]-127.5)/127.5
        q[:,:,2]=abs(q[:,:,2])
    a=(q[::2,::2]+q[1::2,::2]+q[::2,1::2]+q[1::2,1::2])*.25
    if role=='Normal':
        n=a[:,:,:3]
        n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-6)
        a[:,:,:3]=127.5*(n+1)
    if role=='BaseColor':a[:,:,:3]=srgb_encode(a[:,:,:3])
    return encode(a)

def hemisphere(p,coverage):
    # Reflect the negative Z part of a tangent-space vector. XY encodes detail and
    # is unchanged, including on readers that reconstruct their own positive Z.
    dirty=p[:,:,2]<127
    region=maximum_filter(coverage,size=9,mode='constant',cval=0) if coverage is not None else np.ones_like(dirty)
    m=region&dirty
    z=p[:,:,2].copy()
    result=p.copy()
    result[:,:,2][m]=255-z[m]
    assert np.array_equal(p[:,:,:2],result[:,:,:2]) and np.array_equal(p[:,:,3:],result[:,:,3:])
    active=coverage if coverage is not None else region
    assert (result[:,:,2][active]>=127).all()
    return result,dict(negative_in_uv=int((dirty&active).sum()),negative_with_gutter=int(m.sum()),kept_outside=int((dirty&~region).sum()))

def work(src,cache,changes,record,rows,key):
    row=rows[key]
    stem=row['base']+'_LOD2'
    f=stem+'_Normal.png'
    modified=changes/key
    target=record/key
    size=Image.open(src/key/f).width
    data={}
    if size<=1024 and np.asarray(Image.open(src/key/f))[:,:,2].min()>=127:return data
    assembly=cache/key
    rec=json.loads((assembly/'reopen.json').read_text())
    uv=np.concatenate([np.load(assembly/(name+'.npz'))['uv'] for name,b in rec.items() if f in b['images'] or name==stem+'.fbx'])
    hit=masks(uv.astype('f8'),size)
    for role in ROLES:
        if size<=1024 and role!='Normal':continue
        name=stem+'_'+role+'.png'
        readfrom=modified/name if (modified/name).exists() else src/key/name
        original=readfrom.read_bytes();im=np.asarray(Image.open(io.BytesIO(original)))
        assert im.shape[:2]==(size,size)
        info=dict(before=hashbytes(original),before_size=len(original),original_dim=size)
        new=im
        if role=='Normal':
            new,counts=hemisphere(im,hit)
            info.update(counts)
            if not counts['negative_in_uv'] and size<=1024:continue
        if size>1024:new=half(new,role)
        if np.array_equal(im,new):continue
        raw=encode_png(original,new)
        target.mkdir(parents=True,exist_ok=True)
        (target/name).write_bytes(raw)
        info.update(after=hashbytes(raw),after_size=len(raw),new_dim=len(new))
        data[name]=info
    return data

def main(src,oldcache,index,edits,dest,evidence,cachelist):
    rows=json.loads(index.read_text())
    results={}
    for key in sorted(rows):
        cache=next((c for c in cachelist if (c/key/'reopen.json').is_file()),oldcache)
        new=work(src,cache,edits,dest,rows,key)
        if new:
            results[key]=new
            print(key,len(new),sum(v['after_size']-v['before_size'] for v in new.values()),flush=True)
    evidence.write_text(json.dumps(results,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:7]),list(map(Path,sys.argv[7:])))
