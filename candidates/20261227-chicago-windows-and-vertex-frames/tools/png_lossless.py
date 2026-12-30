"""Lossless PNG recoding for asset packages. Preserve all pixels, metadata and channels."""
from pathlib import Path
import io,sys,os,re,json
from palette import chunks,idat
from review import j,save
from fbx_helpers import digest
import oxipng
import numpy as np
from PIL import Image
def compact(data,effort=2):
    result=oxipng.optimize_from_memory(data,level=effort,optimize_alpha=False,bit_depth_reduction=False,
        color_type_reduction=False,palette_reduction=False,grayscale_reduction=False,scale_16=False)
    if len(result)>=len(data):return data
    first=list(chunks(data));last=list(chunks(result))
    def parts(nodes):return [v for v in nodes if v[4:8]!=b'IDAT']
    assert parts(first)==parts(last)
    with Image.open(io.BytesIO(data))as src,Image.open(io.BytesIO(result))as dest:
        assert src.mode==dest.mode and np.array_equal(np.asarray(src),np.asarray(dest))
    return result
def run(root,dest,rx='.',match='.',level='2'):
    allrows={}
    for k,row in j(root/'index.json').items():
        if not re.search(rx,k):continue
        d=dest/'records'/(k+'.json')
        if d.exists():continue
        records={};out=dest/'edits'/k
        out.mkdir(parents=True,exist_ok=True)
        for name,sha in sorted(row['final'].items()):
            if not name.endswith('.png')or not re.search(match,name):continue
            f=root/'staged'/k/name
            assert digest(f)==sha
            a=f.read_bytes()
            b=compact(a,int(level)) if len(a)>13000 else a
            saved=len(a)-len(b)
            chosen=(saved>=4096 and (saved>.02*len(a)or saved>=80000))
            if chosen:
                assert not (out/name).exists()
                (out/name).write_bytes(b)
            records[name]=dict(original=len(a),trial=len(b),saved=saved if chosen else 0,
                  sha=sha,final=digest(out/name)if chosen else sha)
        if not records:continue
        save(d,records)
        print(k,sum(v['saved']for v in records.values()),[n.split('_')[-1].split('.')[0]for n,v in records.items()if v['saved']],flush=True)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:])
