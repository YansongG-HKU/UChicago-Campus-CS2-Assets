"""Replay independently hash-locked campus layers from an existing immutable roof-reference tree."""
from pathlib import Path
import json,sys
from delta import safe,require,members,readfile,decode,sha

def load(f):
    return json.loads(readfile(f))
def unit(k):
    c,n=k.split('/')
    return Path(safe(c))/safe(n)
def replay(src,out,previous=False):
    home=Path(__file__).resolve().parent
    recipe=load(home/'layers.json')
    expected=load(home/'full.json')
    versions=load(home.parent/safe(recipe['base'])/'index.json')
    require(set(versions)==set(expected),'inconsistent campus inventory')
    require(not out.exists() and not out.is_relative_to(src),'use a new, separate output')
    layers=[]
    for name in recipe['patches']:
        path=home.parent/safe(name)/'patches'
        doc=load(path/'manifest.json')
        require(set(doc['assets'])<=set(versions),name)
        layers.append((path,doc))
    if previous:
        _,last=layers.pop()
        for k,a in last['assets'].items():
            require(a['final']==expected[k]['final'],k)
            expected[k]['final']=a['original']
    for k,r in versions.items():
        require(members(src/unit(k))==r['final'],k+' invalid starting files')
    for k,r in versions.items():
        rel=unit(k);before=r['final'];state={safe(n):readfile(src/rel/n) for n in before}
        for path,doc in layers:
            if k not in doc['assets']:continue
            a=doc['assets'][k];after=a['final']
            require(a['original']==before and set(a['removed'])==set(before)-set(after),k)
            require({n for n,h in after.items() if before.get(n)!=h}==set(a['patches']),k)
            for name,patch in a['patches'].items():
                raw=readfile(path/rel/(safe(name)+'.zst'))
                require(sha(raw)==patch['delta_sha256'],name)
                body=decode(state.get(name,b''),raw)
                require(len(body)==patch['bytes'] and sha(body)==after[name],name+' requires zlib '+doc['zlib'])
                state[name]=body
            for name in a['removed']:del state[name]
            require({n:sha(b) for n,b in state.items()}==after,k)
            before=after
        require(expected[k]['final']==before,k+' final hash manifest')
        dest=out/rel;dest.mkdir(exist_ok=False,parents=True)
        for n,b in state.items():(dest/safe(n)).write_bytes(b)
        require(members(dest)==before,k)
        print('Verified',k,len(state),flush=True)
if __name__=='__main__':
    if len(sys.argv) not in (3,4) or (len(sys.argv)==4 and sys.argv[3]!='--previous'):raise SystemExit('python replay.py ROOF_REFERENCE NEW_OUTPUT [--previous]')
    replay(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(),len(sys.argv)==4)
