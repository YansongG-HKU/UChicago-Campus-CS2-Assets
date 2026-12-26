"""Compose exact local candidate inputs. Never write through links to an earlier delivery."""
from pathlib import Path
import sys,shutil,hashlib,json
def sha(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()
def main(src,index,uv,forms,out,lock):
    rows=json.loads(index.read_text())
    changed=json.loads((forms/'maps.json').read_text())
    new={}
    for k,row in sorted(rows.items()):
        dest=out/k;dest.mkdir(parents=True,exist_ok=False)
        files={}
        selected={}
        for name,original in row['final'].items():
            f=src/k/name
            assert sha(f)==original
            for tier in ['plain','textured']:
                g=uv/tier/k/name
                if g.exists():
                    assert f.parent==src/k
                    f=g
            g=forms/'edits'/k/name
            if g.exists():
                assert f.parent==src/k,(g,f)
                f=g
            if name in changed.get(k,{}):
                data=changed[k][name]
                assert sha(f)==data['before']
                f=forms/'maps'/k/name
                assert sha(f)==data['after']
            target=dest/name
            shutil.copyfile(f,target)
            files[name]=sha(target)
            if files[name]!=original:selected[name]=f.parent.parent.parent.name
        new[k]=dict(base=row['base'],final=files,adjusted=selected)
        print('STAGED',k,len(selected),flush=True)
    lock.write_text(json.dumps(new,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
