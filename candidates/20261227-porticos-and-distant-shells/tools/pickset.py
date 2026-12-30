"""Compose selected revisions of full assets with unchanged originals by hash."""
import sys,os,re
from review import j,save
from delta import members
from pathlib import Path
def main(root,ed,dest,rx,size,fr):
    idx=j(root/'index.json')
    views={};res={}
    for k,row in idx.items():
        if not re.search(rx,k):continue
        patch=ed/k
        if not patch.is_dir():raise ValueError(k)
        src=root/'staged'/k
        assert members(src)==row['final']
        assert set(members(patch))<=set(row['final'])
        out=dest/'staged'/k
        out.mkdir(exist_ok=False,parents=True)
        for f in src.iterdir():
            new=patch/f.name
            os.link(new if new.exists() else f,out/f.name)
        res[k]=dict(base=row['base'],final=members(out))
        views[k]=dict(distant=dict(frames=fr.split(','),eye=[.52,-1,.46],size=int(size)))
    save(dest/'index.json',res);save(dest/'views.json',views)
    print('Composed',len(views))
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),*sys.argv[4:])
