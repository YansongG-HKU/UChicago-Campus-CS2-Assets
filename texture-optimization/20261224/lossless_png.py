"""Lossless PNG IDAT recompression only: original non-IDAT chunks retained byte-for-byte."""
import argparse,struct,zlib,io,zipfile,hashlib,json,pathlib,concurrent.futures
from PIL import Image
S=b'\x89PNG\r\n\x1a\n';sha=lambda b:hashlib.sha256(b).hexdigest()
def chunks(b):
 assert b.startswith(S);i=8;out=[]
 while i<len(b):
  n=struct.unpack('>I',b[i:i+4])[0];k=b[i+4:i+8];data=b[i+8:i+8+n];crc=b[i+8+n:i+12+n];assert zlib.crc32(k+data).to_bytes(4,'big')==crc;out.append((k,data,b[i:i+12+n]));i+=12+n
 assert i==len(b) and out[-1][0]==b'IEND';return out
def encode(k,b):return struct.pack('>I',len(b))+k+b+struct.pack('>I',zlib.crc32(k+b))
def optimize(pair):
 n,b=pair;c=chunks(b);header=c[0][1];w,h,depth,color,compression,filter_,interlace=struct.unpack('>2I5B',header)
 if depth!=8 or color not in (2,6) or interlace or any(x[0] in (b'acTL',b'fcTL',b'fdAT') for x in c):return n,b,None
 # Keep standard basecolor/normal maps untouched in the first lossless batch if they are large; masks compress best.
 if (n.endswith('_BaseColor.png') or n.endswith('_Normal.png')) and len(b)>200000:return n,b,None
 a=Image.open(io.BytesIO(b));a.load();f=io.BytesIO();a.save(f,format='PNG',optimize=True);new=chunks(f.getvalue());assert new[0][1]==header
 stream=b''.join(x[1] for x in new if x[0]==b'IDAT');parts=[];done=False
 for k,d,raw in c:
  if k==b'IDAT':
   if not done:parts.append(encode(k,stream));done=True
  else:parts.append(raw)
 candidate=S+b''.join(parts)
 if len(candidate)>=len(b):return n,b,None
 v=Image.open(io.BytesIO(candidate));v.load();assert a.size==v.size and a.mode==v.mode and a.tobytes()==v.tobytes();assert [(k,d) for k,d,_ in c if k!=b'IDAT']==[(k,d) for k,d,_ in chunks(candidate) if k!=b'IDAT']
 return n,candidate,{'path':n,'original_bytes':len(b),'new_bytes':len(candidate),'old_sha256':sha(b),'new_sha256':sha(candidate),'decoded_pixel_sha256':sha(a.tobytes()),'dimensions':[w,h],'mode':a.mode,'ancillary_chunks_identical':True}
def run(src,out,receipt):
 with zipfile.ZipFile(src) as z:orig={n:z.read(n) for n in z.namelist() if not n.endswith('/')}
 images=[(n,b) for n,b in orig.items() if n.endswith('.png') and n.rsplit('_',1)[-1] in ('BaseColor.png','Normal.png','MaskMap.png','ControlMask.png','Emissive.png')];records=[];result=dict(orig)
 with concurrent.futures.ProcessPoolExecutor(max_workers=4) as ex:
  for n,b,r in ex.map(optimize,images):
   if r:result[n]=b;records.append(r)
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for n,b in sorted(result.items()):z.writestr(n,b)
 with zipfile.ZipFile(out) as z:
  assert z.testzip() is None
  for n,b in result.items():assert z.read(n)==b
 data={'source':str(src),'source_zip_sha256':sha(pathlib.Path(src).read_bytes()),'candidate':str(out),'candidate_zip_sha256':sha(pathlib.Path(out).read_bytes()),'png_examined':len(images),'png_changed':len(records),'png_saved_bytes':sum(r['original_bytes']-r['new_bytes'] for r in records),'source_fbx_png_bytes':sum(len(b) for n,b in orig.items() if n.endswith(('.fbx','.png'))),'candidate_fbx_png_bytes':sum(len(b) for n,b in result.items() if n.endswith(('.fbx','.png'))),'source_zip_bytes':pathlib.Path(src).stat().st_size,'candidate_zip_bytes':pathlib.Path(out).stat().st_size,'records':records,'scope':'IDAT-only compression; pixel equality, all non-IDAT metadata and every mesh exact; no CS2 editor/game verification'};pathlib.Path(receipt).write_text(json.dumps(data,indent=2));print(json.dumps({k:v for k,v in data.items() if k!='records'},indent=2),flush=True)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('src');a.add_argument('out');a.add_argument('receipt');p=a.parse_args();run(p.src,p.out,p.receipt)
