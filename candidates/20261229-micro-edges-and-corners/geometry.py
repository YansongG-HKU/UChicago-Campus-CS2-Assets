"""Additional checks independent of the regeneration. Local edge ownership and world-space projections."""
from pathlib import Path as P
import numpy as np,sys,json,collections
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
import subprocess,shutil
native=root/'geom-native'
if not native.exists():
    native.mkdir()
    shutil.copyfile(tools/'tools/ortho.py',native/'ortho.py')
    subprocess.run(['g++','-std=c++17','-O3','-fPIC','-shared',tools/'tools/raster.cpp','-o',native/'raster.so'],check=True)
sys.path[:0]=list(map(str,[root/'geom-native',pkg,tools,tools/'tools']))
from components import topology
from ortho import project,raster
from surface import parse_fbx,node,corners,normal
from fbx_helpers import digest
if not __debug__:raise SystemExit('assertions required')
def read(p):return json.loads(p.read_text())
def closed(t,e):return topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),e)
def samples(x,y,N=672):
    before=[(m.reshape(-1,3),np.arange(m.size//3).reshape(-1,3))for m in (x,y)]
    result=[]
    for el in [2,22,58,90]:
        for az in range(0,360 if el!=90 else 1,45):
            frames,s,_=project(before,az,el,N)
            a,b=[raster(f,t,N)[0]for f,(_,t)in zip(frames,before)]
            u,v=np.isfinite(a),np.isfinite(b)
            delta=abs(a[u&v]-b[u&v])
            result.append(dict(az=az,el=el,pitch_mm=round(s*1000.,5),hits=int((u|v).sum()),
                new=int((~u&v).sum()),lost=int((u&~v).sum()),changed_over_1mm=int((delta>.001).sum()),
                changed_over_10mm=int((delta>.01).sum()),peak_m=float(delta.max(initial=0.))))
    return result
def compare(k,op):
    raw=[];trial=[]
    for tag in ['before','after']:
        d=root/tag
        f=d/'staged'/k
        assert digest(f)==op[tag]['sha256']
        g=node(parse_fbx.parse(str(f))[0],'Objects/Geometry')
        raw.append(corners(g))
        with np.load(d/'cache'/(k+'.npz'))as m:trial.append(m['p'][m['t']].astype('f8'))
    keep=np.ones(len(raw[0]),bool)
    details=op.get('clean',{})
    keep[details.get('removed',[])]=False
    new=raw[1];base=raw[0][keep]
    assert np.linalg.norm(new-base,axis=2).max()<.000012
    old_points=set(map(tuple,raw[0].reshape(-1,3)))
    assert all(tuple(r)in old_points for r in new.reshape(-1,3))
    data={}
    for label,mesh in [('binary',raw),('native',trial)]:
        geom={}
        for eps in [1.e-5,1.e-4]:
            p,q=[closed(t,eps)for t in mesh]
            geom[str(eps)]=dict(before=p,after=q)
        data[label]=geom
    data['projections']=samples(*trial)
    return data
result={}
for k,row in read(pkg/'creases.json').items():
    r=compare(k,row)
    data=r['projections']
    print(k.split('/')[-1],*(sum(w[m]for w in data)for m in ('hits','lost','new','changed_over_1mm','changed_over_10mm')),
        *[str([w['after'][m]-w['before'][m] for m in w['before']])for w in r['binary'].values()],flush=True)
    result[k]=r
dest=pkg/'projection.json'
if dest.is_file():assert read(dest)==result
else:
    with (root/'projection.json').open('x')as f:json.dump(result,f,indent=1)
