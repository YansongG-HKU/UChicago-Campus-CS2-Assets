"""Proposed middle-tier reductions. Authoring vertices, split normals, tangents and UVs remain unchanged."""
from frames_rebate import raw
from geo import *
from hashlib import sha256
def trim(d,k,ix,out):
    a=raw(d,k,1)
    assert len(ix)==len(set(ix))and max(ix)<len(a.t)and min(ix)>=0
    assert a.tri[ix,:,2].min()>.014
    before=sha256(a.f.read_bytes()).hexdigest()
    r=a.write(out/'edits',ix,[],[],n=[])
    f=out/'edits'/k/a.f.name
    after=sha256(f.read_bytes()).hexdigest()
    assert before!=after and r['added']==0 and r['before']==r['after']+len(ix)
    v=dict(source=before,target=after,faces=ix,stats=r)
    savej(out/'records'/k/'retire.json',v)
    print(k,r['before'],len(ix),r['after'],r['delta_bytes'],r['after_topology']['wrong_pair'],flush=True)
    return v
if __name__=='__main__':
 d,s,p=map(P,sys.argv[1:4])
 for key in sys.argv[4:]or sorted(f.relative_to(s).with_suffix('').as_posix()for f in s.glob('*/*.json')):
    data=j(s/(key+'.json'))
    assert j(d/'index.json')[key]['final']==data['source']
    if data['faces']:trim(d,key,data['faces'],p)
