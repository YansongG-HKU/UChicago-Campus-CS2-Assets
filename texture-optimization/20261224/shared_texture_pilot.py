import argparse, collections, hashlib, json, pathlib, posixpath, re, zipfile
P=pathlib.PurePosixPath
RE=re.compile(r'^(?P<stem>.+?)(?P<tier>_LOD[12])?_(?P<role>BaseColor|Normal|MaskMap|ControlMask|Emissive)\.png$')
sha=lambda b:hashlib.sha256(b).hexdigest()
def run(src,out,receipt,per_map=False):
 with zipfile.ZipFile(src) as z:
  orig={i.filename:z.read(i) for i in z.infolist() if not i.is_dir()}
 assert all(not P(n).is_absolute() and '..' not in P(n).parts for n in orig)
 maps=collections.defaultdict(dict); settings={}; allmap={}; assets={}
 for n,b in orig.items():
  p=P(n); folder=str(p.parent); m=RE.fullmatch(p.name)
  if m:
   assert m['role'] not in maps[(folder,m['stem'],m['tier'] or '')];maps[(folder,m['stem'],m['tier'] or '')][m['role']]=n; allmap[n]=sha(b)
  if p.name=='settings.json':settings[folder]=json.loads(b)
  if p.suffix=='.fbx' and not re.search(r'_(LOD[12]|Gls|Win|Wio|Wim|Wif|Gra|Wat)(?:_|$)',p.stem):
   assert folder not in assets;assets[folder]=p.stem
 for folder,stem in assets.items(): assert (folder,stem,'') in maps,(folder,stem)
 groups=collections.defaultdict(list)
 for k,v in maps.items(): groups[(k[2],tuple(sorted((role,allmap[n]) for role,n in v.items())))].append(k)
 def priority(k):
  # prefer parent building/bridge over lamp or unrelated accessory, then stable lexical order
  return (any(x in k[1].lower() for x in ('lamp','shrub','bollard')),k[0].count('/'),k[0],k[1])
 redirect={};grouprows=[]
 for sig,ks in groups.items():
  if len(ks)<2:continue
  ks=sorted(ks,key=priority);provider=ks[0]; saved=0
  for k in ks[1:]:
   for role,n in maps[k].items():
    target=maps[provider][role];assert allmap[n]==allmap[target];redirect[n]=target;saved+=len(orig[n])
  grouprows.append({'tier':sig[0] or 'Main','provider':provider,'members':ks,'maps':len(sig[1]),'saved_bytes':saved})
 if per_map:
  individual=collections.defaultdict(list)
  for k,v in maps.items():
   for role,n in v.items():individual[(k[2],role,allmap[n])].append((k,n))
  for sig,vals in individual.items():
   vals=sorted(vals,key=lambda item:priority(item[0]));provider=next((n for _,n in vals if n not in redirect),None)
   if provider is None:continue
   for k,n in vals:
    if n!=provider and n not in redirect:
     redirect[n]=provider;grouprows.append({'tier':sig[0] or 'Main','role':sig[1],'provider':provider,'members':[n],'maps':1,'saved_bytes':len(orig[n])})
  # All redirects must resolve to retained physical PNGs; flatten if a full-set provider was subsequently shared.
  for n in redirect:
   seen={n};target=redirect[n]
   while target in redirect:
    assert target not in seen;seen.add(target);target=redirect[target]
   redirect[n]=target
  assert all(allmap[n]==allmap[t] for n,t in redirect.items())
 # Main/LOD1 within the same asset only: byte-identical maps can share the Main provider.
 same_asset_lod1=0
 for (folder,stem,tier),v in maps.items():
  if tier!='_LOD1':continue
  m=maps.get((folder,stem,''),{})
  for role,n in v.items():
   target=m.get(role)
   if target and allmap[n]==allmap[target] and n not in redirect:
    redirect[n]=redirect.get(target,target);same_asset_lod1+=1
 for n in redirect:
  seen={n};target=redirect[n]
  while target in redirect:
   assert target not in seen;seen.add(target);target=redirect[target]
  redirect[n]=target
 next_files={n:b for n,b in orig.items() if n not in redirect}
 def resolve_old(folder,value):
  p=posixpath.normpath(posixpath.join(folder,value.replace('\\','/')));assert p in orig,(folder,value,p);return p
 # Resolve every prior alias to its original actual provider, never chain redirects.
 original_aliases={}; alias_count=0
 for folder,stem in assets.items():
  config=settings.get(folder,{});prev=dict(config.get('sharedAssets',{})); aliases={}
  for alias,old in prev.items():
   p=resolve_old(folder,old);original_aliases[(folder,alias)]=p
   target=redirect.get(p,p);aliases[alias]=posixpath.relpath(target,folder)
  # Preserve files mapped by their actual name and make implicit main+LOD1 sharing explicit.
  for tier in ('','_LOD1','_LOD2'):
   for role,n in maps.get((folder,stem,tier),{}).items():
    target=redirect.get(n,n)
    if n in redirect:aliases[P(n).name]=posixpath.relpath(target,folder)
    if tier=='':
     lodalias=f'{stem}_LOD1_{role}.png'
     if lodalias not in prev and role not in maps.get((folder,stem,'_LOD1'),{}):
      aliases[lodalias]=posixpath.relpath(target,folder)
  if aliases:
   config['sharedAssets']=dict(sorted(aliases.items()));next_files[f'{folder}/settings.json']=(json.dumps(config,indent=2,ensure_ascii=False)+'\n').encode();alias_count+=len(aliases)
 # Check every removed file by resolving explicit settings key, both before and after; unchanged FBX verified by hash.
 for n,target in redirect.items():
  folder=str(P(n).parent);fn=P(n).name; conf=json.loads(next_files[f'{folder}/settings.json']);p=posixpath.normpath(posixpath.join(folder,conf['sharedAssets'][fn]));assert p==target and sha(next_files[p])==allmap[n]
 for (folder,alias),p in original_aliases.items():
  conf=json.loads(next_files[f'{folder}/settings.json']);newp=posixpath.normpath(posixpath.join(folder,conf['sharedAssets'][alias]));assert sha(next_files[newp])==sha(orig[p])
 for folder in assets:
  cp=f'{folder}/settings.json';conf=json.loads(next_files[cp]);
  for alias,target in conf.get('sharedAssets',{}).items():
   path=posixpath.normpath(posixpath.join(folder,target));assert path in next_files and path.endswith('.png');assert not path.startswith('../') and not P(path).is_absolute()
 for n,b in orig.items():
  if n.endswith('.fbx'):assert next_files[n]==b
  if n in allmap and n not in redirect:assert next_files[n]==b
 # Rehydrate image byte equivalence and record all maps, not just samples.
 total=sum(len(orig[n]) for n in allmap);saved=sum(len(orig[n]) for n in redirect);fbx=sum(len(b) for n,b in orig.items() if n.endswith('.fbx'))
 data={'source_archive':str(src),'source_sha256':sha(pathlib.Path(src).read_bytes()),'scope':'Model-only candidate; CS2 Editor/game import, runtime memory, and final publication not performed','assets':len(assets),'fbx_count':sum(n.endswith('.fbx') for n in orig),'fbx_bytes':fbx,'png_count_before':len(allmap),'png_count_after':len(allmap)-len(redirect),'png_bytes_before':total,'png_bytes_after':total-saved,'png_bytes_saved':saved,'fbx_plus_png_before':fbx+total,'fbx_plus_png_after':fbx+total-saved,'redirects':len(redirect),'settings_aliases_verified':alias_count,'original_aliases_verified':len(original_aliases),'full_sets_only':not per_map,'same_tier_only':True,'same_asset_identical_LOD1_removed':same_asset_lod1,'groups':sorted(grouprows,key=lambda x:-x['saved_bytes']),'map_redirects':[{ 'from':n,'to':t,'sha256':allmap[n],'bytes':len(orig[n])} for n,t in sorted(redirect.items())]}
 with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for n,b in sorted(next_files.items()):z.writestr(n,b)
 with zipfile.ZipFile(out) as z:
  assert z.testzip() is None;assert set(z.namelist())==set(next_files)
  for n,b in next_files.items():assert sha(z.read(n))==sha(b)
 data['source_zip_bytes']=pathlib.Path(src).stat().st_size;data['output_zip_bytes']=pathlib.Path(out).stat().st_size;data['output_zip_sha256']=sha(pathlib.Path(out).read_bytes());pathlib.Path(receipt).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n');print(json.dumps({k:v for k,v in data.items() if k not in ('groups','map_redirects')},indent=2))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('output');p.add_argument('receipt');p.add_argument('--per-map',action='store_true');a=p.parse_args();run(a.source,a.output,a.receipt,a.per_map)
