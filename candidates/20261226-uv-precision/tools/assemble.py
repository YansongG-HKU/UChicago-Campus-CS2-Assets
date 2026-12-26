"""Stage whole standalone deliveries from immutable files and disjoint patches."""
import sys,shutil,json,re,hashlib
from pathlib import Path
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def stage(src,index,out,lock,roots,pattern='.'):
    old=json.loads(index.read_text())
    rows={}
    for k,row in sorted(old.items()):
        if not re.search(pattern,k):continue
        base=src/k
        patches={}
        for root in roots:
            folder=root/k
            if not folder.exists():continue
            for p in folder.iterdir():
                assert p.name not in patches and p.name in row['final'] and p.is_file()
                patches[p.name]=p
        target=out/k
        target.mkdir(parents=True,exist_ok=False)
        files={}
        assert {p.name:sha(p) for p in base.iterdir()}==row['final']
        for name,h in sorted(row['final'].items()):
            f=patches.get(name,base/name)
            t=target/name
            shutil.copyfile(f,t)
            assert sha(t)==sha(f)
            files[name]=sha(t)
        rows[k]=dict(base=row['base'],final=files)
    lock.write_text(json.dumps(rows,indent=1)+'\n')
if __name__=='__main__':stage(*map(Path,sys.argv[1:5]),list(map(Path,sys.argv[6:])),sys.argv[5])
