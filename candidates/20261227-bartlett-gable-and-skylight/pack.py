"""Read every member after DEFLATE to verify deterministic, independent trial imports."""
from pathlib import Path
import hashlib,zipfile,sys,json,io,csv
from PIL import Image
from delta import require,safe,sha,members,readfile
def archive(d,out):
    out.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for f in sorted(d.iterdir()):
            path='ProjectFiles/'+safe(d.name)+'/'+safe(f.name)
            item=zipfile.ZipInfo(path,(2026,1,1,0,0,0))
            item.create_system=3
            item.external_attr=0o100644<<16
            z.writestr(item,readfile(f),compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
    with zipfile.ZipFile(out) as z:
        expected={'ProjectFiles/'+d.name+'/'+n:h for n,h in members(d).items()}
        require(len(z.namelist())==len(expected) and {n:sha(z.read(n)) for n in z.namelist()}==expected,out)
    return dict(zip_bytes=out.stat().st_size,zip_sha256=sha(out.read_bytes()),
                bytes=sum(p.stat().st_size for p in d.iterdir()))

def pack(src,index,zips,output):
    rows=json.loads(index.read_text())
    result={}
    for key,row in sorted(rows.items()):
        folder=src/key
        files=members(folder)
        require(row['final']==files,(key,'final SHA'))
        a=json.loads((folder/'settings.json').read_text()).get('sharedAssets',{})
        for n,t in a.items():
            require(safe(t) in files and safe(n) not in files,(key,n,t))
        require(len({n.casefold() for n in files})==len(files),key)
        for level in ('','_LOD1','_LOD2'):
            stem=row['base']+level
            require(stem+'.fbx' in files,(key,stem))
            for r in ['BaseColor','Normal','Emissive','ControlMask','MaskMap']:
                expected=stem+'_'+r+'.png'
                require(a.get(expected,expected) in files,(key,expected))
        for n in files:
            if n.endswith('.png'):
                with Image.open(folder/n) as im:
                    im.load()
                    require(im.width==im.height and im.width&(im.width-1)==0 and im.mode in ['RGB','RGBA'],(key,n))
        result[key]=archive(folder,zips/(key+'.zip'))
        print(key,result[key]['zip_bytes'],flush=True)
    output.write_text(json.dumps(result,indent=1)+'\n')
if __name__=='__main__':pack(*map(Path,sys.argv[1:]))
