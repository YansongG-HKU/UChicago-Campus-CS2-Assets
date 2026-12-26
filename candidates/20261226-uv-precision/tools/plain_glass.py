"""Repack the affected precision-sensitive, texture-free glass triangles."""
from pathlib import Path
import json,sys
from fbx_helpers import *
from chart import *
from uv_study import footprint
from glass_metrics import measure

def repack(f,target):
    root,ver=parse_fbx.parse(str(f))
    assert not any(r.id in [b'Material',b'Texture',b'Video'] for r in node(root,'Objects').elems)
    g=node(root,'Objects/Geometry')
    q=map_uv(g)
    a=q.astype('f4').astype('f8')
    h=a.astype('f2').astype('f8')
    sel=(abs(area2(h))<=2e-9)|(abs(area2(a))<=2e-9)
    if measure(h)['intersections'] or measure(a)['intersections']:sel[:]=True
    if not sel.any():return None
    for dim in (128,64,32,16,8):
        free=~footprint(np.vstack([q[~sel],h[~sel]]),4096,dim,2)
        if free.sum()>=sel.sum():break
    assert free.sum()>=sel.sum()
    centers=(np.argwhere(free)[:sel.sum(),::-1]+.5)*dim
    chart=make_chart(g,sel)
    uv=(centers[:,None]+chart*(dim/4))/4096
    result=assign(g,sel,uv)
    result.update(dim=dim,triangles=int(sel.sum()))
    for t in ('f4','f2'):
        result[t]=m=measure(map_uv(g).astype(t).astype('f8'))
        assert m['small']==m['intersections']==0
    target.parent.mkdir(parents=True,exist_ok=True)
    write(root,ver,target)
    return result

def main(src,out,report,old):
    result={}
    for key,m in json.loads(old.read_text()).items():
        if not any(m[check]['small'] or m[check]['intersections'] for check in ('actual','fp16')):continue
        f=src/key
        tree,_=parse_fbx.parse(str(f))
        if any(v.id==b'Texture' for v in node(tree,'Objects').elems):continue
        result[key]=repack(f,out/key)
        print(key,result[key]['triangles'],flush=True)
    report.write_text(json.dumps(result,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
