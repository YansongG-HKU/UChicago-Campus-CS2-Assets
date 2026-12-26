"""Create or replay independently installable, locked model-only test ZIPs."""
from pathlib import Path
import argparse, hashlib, json, zipfile
import zstandard as zs
from restore import safe, sha
from atlas import update
from profiles import MODELS

HERE=Path(__file__).resolve().parents[1]
def ensure(b,why):
    if not b:
        raise ValueError(str(why))

def paths(d):
    return {p.name:sha(p.read_bytes()) for p in sorted(d.iterdir()) if p.is_file()}

def archive(d,out):
    with zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for f in sorted(d.iterdir()):
            name='ProjectFiles/'+d.name+'/'+f.name
            item=zipfile.ZipInfo(name,(2026,1,1,0,0,0))
            item.create_system=3
            item.external_attr=0o100644<<16
            z.writestr(item,f.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
    with zipfile.ZipFile(out) as z:
        expected={'ProjectFiles/'+d.name+'/'+n:h for n,h in paths(d).items()}
        ensure(len(z.namelist())==len(expected) and {n:sha(z.read(n)) for n in z.namelist()}==expected,out)

def dictionary(data):
    return zs.ZstdCompressionDict(data,dict_type=zs.DICT_TYPE_RAWCONTENT)

def build(source, after, evidence):
    evidence.mkdir(parents=True,exist_ok=False)
    inventory=json.loads((source/'inventory.json').read_text())
    catalog={}
    for school,rows in inventory.items():
        bundle=evidence/(school+'.zip')
        with zipfile.ZipFile(bundle,'x',compression=zipfile.ZIP_STORED) as z:
            for name,row in sorted(rows.items()):
                before=source/school/name
                d=after/school/name
                ensure(paths(before)==row['files'],before)
                target=paths(d)
                ensure(set(target)==set(row['files']),d)
                patches={}
                for n,h in target.items():
                    if h==row['files'][n]:
                        continue
                    raw=(before/n).read_bytes()
                    b=(d/n).read_bytes()
                    if n.endswith('.png'):
                        ensure(school=='Penn' and name in MODELS,n)
                        patches[n]=dict(before=row['files'][n],atlas=True)
                        continue
                    delta=zs.ZstdCompressor(level=7,dict_data=dictionary(raw)).compress(b)
                    ensure(zs.ZstdDecompressor(dict_data=dictionary(raw)).decompress(delta)==b,n)
                    patches[n]=dict(before=row['files'][n],delta=sha(delta),size=len(b))
                    z.writestr(zipfile.ZipInfo(name+'/'+n+'.zst'),delta)
                catalog[school+'/'+name]=dict(origin=row['origin'],base=row['base'],final=target,patch=patches,
                    relocated_links=row['relocated_links'],before_bytes=row['directory_bytes'])
        print(school,bundle.stat().st_size,flush=True)
    (evidence/'index.json').write_text(json.dumps(catalog,indent=1,sort_keys=True)+'\n')

def replay(src,out,evidence,only):
    catalog=json.loads((evidence/'index.json').read_text())
    out.mkdir(parents=True,exist_ok=False)
    targets=sorted(k for k in catalog if not only or k in only)
    if only:
        ensure(set(only)==set(targets),'Select School/Asset keys from index.json')
    listing={}
    for key in targets:
        school,name=safe(key).parts
        row=catalog[key]
        before=src/school/name
        d=out/'folders'/school/name
        d.mkdir(parents=True,exist_ok=False)
        expected=row['final']
        ensure(set(paths(before))==set(expected),before)
        ensure(len(set(n.casefold() for n in expected))==len(expected),d)
        with zipfile.ZipFile(evidence/(school+'.zip')) as z:
            for n,h in expected.items():
                ensure(safe(n).name==n,n)
                raw=(before/n).read_bytes()
                if n in row['patch']:
                    rec=row['patch'][n]
                    ensure(sha(raw)==rec['before'],before/n)
                    if rec.get('atlas'):
                        raw=update(n,raw,MODELS[name])
                    else:
                        patch=z.read(name+'/'+n+'.zst')
                        ensure(sha(patch)==rec['delta'],n)
                        raw=zs.ZstdDecompressor(dict_data=dictionary(raw)).decompress(patch,max_output_size=rec['size'])
                        ensure(len(raw)==rec['size'],n)
                ensure(sha(raw)==h and not raw.startswith(b'version https://git-lfs.github.com/'),before/n)
                (d/n).write_bytes(raw)
        ensure(paths(d)==expected,d)
        aliases=json.loads((d/'settings.json').read_text())['sharedAssets']
        for a,b in aliases.items():
            ensure(safe(a).name==a and safe(b).name==b and a not in expected and b in expected,(a,b))
        for tier in ('','_LOD1','_LOD2'):
            stem=row['base']+tier
            ensure(stem+'.fbx' in expected,stem)
            for role in ('BaseColor','ControlMask','Emissive','MaskMap','Normal'):
                n=stem+'_'+role+'.png'
                ref=aliases.get(n,n)
                ensure(ref in expected and ref.endswith('_'+role+'.png'),(d,n))
        zpath=out/'archives'/school/(name+'.zip')
        zpath.parent.mkdir(parents=True,exist_ok=True)
        archive(d,zpath)
        listing[key]=dict(zip_bytes=zpath.stat().st_size,zip_sha256=sha(zpath.read_bytes()),
                          bytes=sum(f.stat().st_size for f in d.iterdir()))
        print('Verified',key,listing[key]['zip_bytes'],flush=True)
    (out/'archives.json').write_text(json.dumps(listing,indent=1)+'\n')
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--evidence',type=Path,default=HERE/'patches')
    p.add_argument('--only',nargs='+')
    p.add_argument('--build',action='store_true',help='maintainer mode: second argument is the reviewed tree')
    a=p.parse_args()
    if a.build:
        build(a.source,a.output,a.evidence)
    else:
        replay(a.source,a.output,a.evidence,a.only)
