"""Independent relocated source/candidate equivalence: path/role/tier resolution; no CS2 runtime claims."""
import argparse, pathlib, zipfile, tempfile, hashlib, json, re, struct, io, posixpath, collections
from PIL import Image
R=re.compile(r'^(?P<stem>.+?)(?P<tier>_LOD[12])?_(?P<role>BaseColor|Normal|MaskMap|ControlMask|Emissive)\.png$');P=pathlib.PurePosixPath
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe_extract(z,root):
 with zipfile.ZipFile(z) as f:
  files=[i.filename for i in f.infolist() if not i.is_dir()];assert len(files)==len(set(files));assert len({n.casefold() for n in files})==len(files), 'case collision'
  for n in files:
   assert not P(n).is_absolute() and '..' not in P(n).parts and '\\' not in n;target=root/n;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(f.read(n))
 return set(files)
def png_chunks(b):
 i=8;out=[]
 while i<len(b):
  n=struct.unpack('>I',b[i:i+4])[0];k=b[i+4:i+8];v=b[i+8:i+8+n];i+=12+n
  if k!=b'IDAT':out.append((k,v))
 return out
def run(src,cand,report):
 with tempfile.TemporaryDirectory(prefix='relocated-pack-audit-') as t:
  # use project-local /tmp isolated layout; both roots independent of build directories
  root=pathlib.Path(t);s=root/'original-reference';c=root/'completely-relocated-candidate';s.mkdir();c.mkdir();ss=safe_extract(src,s);cc=safe_extract(cand,c)
  sc={str(P(n).parent):json.loads((s/n).read_text()) for n in ss if P(n).name=='settings.json'};cs={str(P(n).parent):json.loads((c/n).read_text()) for n in cc if P(n).name=='settings.json'}
  def resolve(paths,settings,folder,name):
   a=settings.get(folder,{}).get('sharedAssets',{});literal=posixpath.normpath(posixpath.join(folder,name));target=a.get(name)
   if target is None:return literal if literal in paths else None
   assert not P(target.replace('\\','/')).is_absolute();r=posixpath.normpath(posixpath.join(folder,target.replace('\\','/')));assert r in paths and not r.startswith('../') and not P(r).is_absolute() and r.endswith('.png'),(folder,name,target,r)
   return r
  digest={};pix={};checks=0;different_bytes=0;roles=collections.Counter();cross=0;original_conflicts=[];warnings=[]
  def gethash(root,n):
   k=(str(root),n)
   if k not in digest:digest[k]=sha((root/n).read_bytes())
   return digest[k]
  def pixels(root,n):
   h=gethash(root,n)
   if h not in pix:
    b=(root/n).read_bytes();im=Image.open(io.BytesIO(b));im.load();pix[h]=(im.mode,im.size,sha(im.tobytes()),sha(repr(png_chunks(b)).encode()))
   return pix[h]
  def equal(a,b,role=None):
   nonlocal checks,different_bytes,cross
   assert a in ss and b in cc,(a,b)
   if gethash(s,a)!=gethash(c,b):
    assert pixels(s,a)==pixels(c,b),(a,b,'pixel/non-IDAT mismatch');different_bytes+=1
   checks+=1
   if role:roles[role]+=1
   if P(a).parent!=P(b).parent:cross+=1
  # Verify source FBX bytes unchanged, every old texture available after relocation, settings metadata preserved.
  fbx=[n for n in ss if n.endswith('.fbx')];assert all(n in cc and gethash(s,n)==gethash(c,n) for n in fbx)
  for n in sorted(ss):
   m=R.fullmatch(P(n).name)
   if not m:continue
   folder=str(P(n).parent);b=resolve(cc,cs,folder,P(n).name);assert b is not None,(n,'missing candidate map')
   old=resolve(ss,sc,folder,P(n).name)
   if old and old!=n and gethash(s,old)!=gethash(s,n):original_conflicts.append([n,old])
   equal(n,b,m['role'])
  for folder,conf in sc.items():
   assert {k:v for k,v in conf.items() if k!='sharedAssets'}=={k:v for k,v in cs.get(folder,{}).items() if k!='sharedAssets'},(folder,'changed nontexture settings')
   for alias in conf.get('sharedAssets',{}):
    a=resolve(ss,sc,folder,alias);b=resolve(cc,cs,folder,alias);assert a and b;equal(a,b,R.fullmatch(alias)['role'] if R.fullmatch(alias) else None)
  for folder,conf in cs.items():
   for alias in conf.get('sharedAssets',{}):
    b=resolve(cc,cs,folder,alias);assert b;an=R.fullmatch(alias);bn=R.fullmatch(P(b).name);assert an and bn and an['role']==bn['role'],(folder,alias,b,'role mismatch')
    a=resolve(ss,sc,folder,alias)
    if a is None and an['tier']=='_LOD1':a=resolve(ss,sc,folder,an['stem']+'_'+an['role']+'.png')
    if a is None:raise ValueError((folder,alias,'new alias has no source equivalent'))
    # Tier differences only if original alias already did so or source exact map explicitly main-vs-LOD1.
    same_tier=an['tier']==bn['tier'];existing=alias in sc.get(folder,{}).get('sharedAssets',{})
    assert same_tier or (an['tier']=='_LOD1' and bn['tier'] is None) or existing,(folder,alias,b,'tier mismatch')
    equal(a,b,an['role'])
  assert not original_conflicts,original_conflicts
  data={'source':str(src),'candidate':str(cand),'fbx_sha_exact':len(fbx),'texture_and_alias_equivalence_checks':checks,'idat_only_pixel_checks':different_bytes,'cross_folder_refs_checked':cross,'unique_png_decodes':len(pix),'role_checks':dict(roles),'case_collisions':0,'path_escapes':0,'original_alias_conflicts':original_conflicts,'scope':'isolated relocated filesystem model-only; actual game importer/runtime NOT tested'};pathlib.Path(report).write_text(json.dumps(data,indent=2));print(json.dumps(data),flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('candidate');p.add_argument('report');a=p.parse_args();run(a.source,a.candidate,a.report)
