"""Deterministic local patch codec. Only reads verified original files and writes to a new location."""
from pathlib import Path
import sys,json,struct,hashlib,zlib
import numpy as np
import zstandard as zstd

def require(v,detail):
    if not v:raise ValueError(detail)
def sha(data):return hashlib.sha256(data).hexdigest()
def safe(name):
    require(name and name not in ('.','..') and not set(name).intersection('/\\:\x00') and Path(name).name==name,name)
    return name
def readfile(p):
    b=p.read_bytes()
    require(b and not b.startswith(b'version https://git-lfs.github.com/'),p)
    return b
def members(d):
    return {safe(f.name):sha(readfile(f)) for f in sorted(d.iterdir())}
def xor(a,b):
    x=np.frombuffer(a,dtype='u1').copy()
    n=min(len(x),len(b))
    x[:n]^=np.frombuffer(b,dtype='u1',count=n)
    return x.tobytes()

def fb_arrays(b):
    require(b.startswith(b'Kaydara FBX Binary'), 'FBX signature')
    ver=struct.unpack_from('<I',b,23)[0]
    require(ver in (7400,7500),ver)
    head=struct.Struct('<IIIB' if ver==7400 else '<QQQB')
    sizes={ord(c):n for c,n in zip('YCBZIFDL',[2,1,1,1,4,4,8,8])}
    found=[]
    def scan(offset):
        end,count,length,name=head.unpack_from(b,offset)
        offset+=head.size
        if not end:return offset,True
        q=offset+name
        for _ in range(count):
            tag=b[q];q+=1
            if tag in sizes:q+=sizes[tag]
            elif tag in b'RS':
                q+=4+struct.unpack_from('<I',b,q)[0]
            elif tag in b'ifdlbc':
                n,encoded,r=struct.unpack_from('<3I',b,q)
                q+=12
                if encoded:
                    plain=zlib.decompress(b[q:q+r])
                    expected=n*{105:4,102:4,100:8,108:8,98:1,99:1}[tag]
                    require(len(plain)==expected,(expected,len(plain)))
                    found.append((q,q+r,plain))
                q+=r
            else:raise ValueError(('Unknown tag',tag,q))
        require(q==offset+name+length,(q,offset+name+length))
        while q<end:
            q,last=scan(q)
            if last:break
        require(q==end,(q,end))
        return end,False
    offset=27
    while True:
        offset,done=scan(offset)
        if done:break
    return found

def png_parts(b):
    require(b[:8]==b'\x89PNG\r\n\x1a\n','PNG signature')
    p=8;chunks=[]
    while p<len(b):
        n=struct.unpack_from('>I',b,p)[0]
        block=b[p:p+n+12]
        require(zlib.crc32(block[4:-4])==int.from_bytes(block[-4:],'big'),'PNG CRC')
        if block[4:8]==b'IDAT':chunks.append((p,p+n+12,block[8:-4]))
        p+=n+12
    require(p==len(b) and chunks,'PNG data')
    return chunks[0][0],chunks[-1][1],zlib.decompress(b''.join(c for i,j,c in chunks))

def png_replace(b,start,end,raw):
    stream=zlib.compress(raw,8)
    rec=b'IDAT'+stream
    return b[:start]+struct.pack('>I',len(stream))+rec+struct.pack('>I',zlib.crc32(rec))+b[end:]

def encode(old,new,name):
    # Keep the target FBX skeleton and losslessly difference decompressed arrays.
    # No mesh parser, Blender or profile choices are required for application.
    if not old:patch=b'R'+new
    elif name.endswith('.png'):
        i,j,a=png_parts(old)
        b=png_parts(new)[2]
        patch=b'P'+xor(a,b) if len(a)==len(b) and png_replace(old,i,j,b)==new else b'R'+new
    elif name.endswith('.fbx'):
        # Cutting returns or changing polygon order misaligns bytewise XOR.
        # Compare Zstandard frames using each verified old array as its dictionary.
        src=fb_arrays(old);out=fb_arrays(new)
        pieces=[b'F',struct.pack('<I',len(out))];p=0
        alt=[b'D',pieces[1]]
        for idx,(s,e,b) in enumerate(out):
            require(zlib.compress(b,9)==new[s:e],(name,idx))
            a=src[idx][2] if idx<len(src) else b''
            pieces.extend([struct.pack('<II',s-p,len(b)),new[p:s],xor(b,a)])
            base=zstd.ZstdCompressionDict(a,dict_type=zstd.DICT_TYPE_RAWCONTENT) if a else None
            frame=zstd.ZstdCompressor(level=9,dict_data=base,write_checksum=True).compress(b)
            alt.extend([struct.pack('<III',s-p,len(b),len(frame)),new[p:s],frame])
            p=e
        alt.append(new[p:])
        pieces.append(new[p:])
        patch=b''.join(pieces)
    else:patch=b'R'+new
    codec=zstd.ZstdCompressor(level=9,write_checksum=True)
    encoded=codec.compress(patch)
    if patch[:1]==b'F':
        other=codec.compress(b''.join(alt))
        if len(other)<len(encoded):return other
    if patch[:1]==b'P':
        # A complete re-layout of UV charts can make the residual much
        # larger than the new image data. Keep the source PNG framing and
        # metadata, replace only the filtered scanlines when that wins.
        standalone=codec.compress(b'I'+b)
        if len(standalone)<len(encoded):return standalone
    return encoded

def decode(old,delta):
    patch=zstd.ZstdDecompressor().decompress(delta,max_output_size=200_000_000)
    if patch[:1] in (b'P',b'I'):
        i,j,a=png_parts(old)
        require(len(a)==len(patch)-1,'PNG length')
        return png_replace(old,i,j,xor(a,patch[1:]) if patch[:1]==b'P' else patch[1:])
    if patch[:1]==b'R':return patch[1:]
    require(patch[:1] in (b'F',b'D'),'patch type')
    src=fb_arrays(old)
    n=struct.unpack_from('<I',patch,1)[0]
    pieces=[];p=5
    for i in range(n):
        ns,na=struct.unpack_from('<II',patch,p);p+=8
        length=na
        if patch[0]==68:
            length=struct.unpack_from('<I',patch,p)[0];p+=4
        require(ns+length<=len(patch)-p and na<=200_000_000,'FBX span')
        pieces.append(patch[p:p+ns]);p+=ns
        a=src[i][2] if i<len(src) else b''
        payload=patch[p:p+length];p+=length
        if patch[0]==68:
            base=zstd.ZstdCompressionDict(a,dict_type=zstd.DICT_TYPE_RAWCONTENT) if a else None
            require(zstd.frame_content_size(payload)==na,'FBX frame')
            body=zstd.ZstdDecompressor(dict_data=base).decompress(payload,max_output_size=na)
            require(len(body)==na,'FBX array')
        else:body=xor(payload,a)
        pieces.append(zlib.compress(body,9))
    pieces.append(patch[p:])
    return b''.join(pieces)

def create(src,new,index,out):
    rows=json.loads(index.read_text());dest={}
    out.mkdir(parents=True,exist_ok=False)
    for k,row in sorted(rows.items()):
        d=new/k
        if not d.exists():continue
        orig=members(src/k)
        require(row['final']==orig,k)
        final=members(d)
        removed=sorted(set(orig)-set(final))
        require(all(n.endswith('_LOD2_Win.fbx') for n in removed),k)
        patches={}
        for name,h in final.items():
            if h==orig.get(name):continue
            a=readfile(src/k/name) if name in orig else b'';b=readfile(d/name)
            delta=encode(a,b,name)
            require(decode(a,delta)==b,k+'/'+name)
            target=out/k/(name+'.zst')
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(delta)
            patches[name]=dict(delta_sha256=sha(delta),delta_bytes=len(delta),bytes=len(b))
        dest[k]=dict(base=row['base'],original=orig,final=final,patches=patches,removed=removed)
        print(k,len(patches),sum(v['delta_bytes'] for v in patches.values()),flush=True)
    (out/'manifest.json').write_text(json.dumps(dict(zlib=zlib.ZLIB_RUNTIME_VERSION,assets=dest),indent=1)+'\n')

def apply(src,out,root):
    d=json.loads((root/'manifest.json').read_text())
    out.mkdir(parents=True,exist_ok=False)
    for k,row in d['assets'].items():
        school,name=k.split('/')
        key=Path(safe(school))/safe(name)
        require(members(src/key)==row['original'],k)
        require(set(row['original'])-set(row['final'])==set(row['removed']),k)
        require(all(n.endswith('_LOD2_Win.fbx') for n in row['removed']),k)
        require(set(row['patches'])=={n for n,h in row['final'].items() if row['original'].get(n)!=h},k)
        dest=out/key
        dest.mkdir(parents=True,exist_ok=False)
        for n,h in row['final'].items():
            safe(n)
            b=readfile(src/key/n) if n in row['original'] else b''
            if n in row['patches']:
                rec=row['patches'][n]
                delta=readfile(root/key/(n+'.zst'))
                require(sha(delta)==rec['delta_sha256'],n)
                b=decode(b,delta)
                require(len(b)==rec['bytes'],(n,'Expected zlib '+d['zlib']+', found '+zlib.ZLIB_RUNTIME_VERSION))
            require(sha(b)==h and not b.startswith(b'version https://git-lfs.github.com/'),(n,h))
            (dest/n).write_bytes(b)
        require(members(dest)==row['final'],k)
        print('OK',k,flush=True)
if __name__=='__main__':
    if sys.argv[1]=='build':create(*map(Path,sys.argv[2:]))
    elif sys.argv[1]=='apply':apply(*map(Path,sys.argv[2:]))
    else:raise SystemExit('build SRC CANDIDATE BASE_INDEX PATCHES | apply SRC NEW_FOLDER PATCHES')
