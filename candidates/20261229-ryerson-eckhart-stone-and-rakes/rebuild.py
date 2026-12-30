"""Independent regeneration from the predecessor tree. Use only after a successful replay.py."""
from pathlib import Path as P
import sys,json,os,subprocess,hashlib,shutil,copy
if not __debug__:raise SystemExit('run without -O')
def j(p):return json.loads(p.read_text())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
pkg=P(__file__).resolve().parent
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
start=root/'before'
out=root/'generation'
prior=j(start/'index.json');target=j(pkg/'index.json')
assert set(prior)==set(target)
for key,r in j(pkg/'previous.json').items():
    assert r['files']==prior[key]['final']
    for n,h in r['files'].items():assert digest(start/'staged'/key/n)==h
native=out/'native';native.mkdir(parents=True)
os.environ['RAYON_NUM_THREADS']='1'
for mod,src,lib in [('ortho','raster','raster'),('support_scan','support_scan','tri_ties')]:
    shutil.copy2(tools/'tools'/(mod+'.py'),native)
    subprocess.run(['g++','-std=c++17','-O3','-fPIC','-shared',tools/'tools'/(src+'.cpp'),'-o',native/(lib+'.so')],check=True)
sys.path[:0]=list(map(str,[native,pkg/'recipe',pkg,tools,tools/'tools']))
def stage(tag,key,*overlays,complete=False):
    d=out/tag;folder=d/'staged'/key;folder.mkdir(parents=True)
    row=copy.deepcopy(prior[key])
    changed=set()
    for n,h in row['final'].items():
        f=start/'staged'/key/n
        for overlay in overlays:
            cand=overlay/'edits'/key/n
            if cand.is_file():f=cand
        h0=digest(f)
        if complete:assert target[key]['final'][n]==h0,(key,n,h0)
        if h!=h0:changed.add(n)
        row['final'][n]=h0
        os.link(f,folder/n)
    (d/'index.json').write_text(json.dumps({key:row},indent=1)+'\n')
    with(d/'blender.log').open('xb')as log:
        subprocess.run(['blender','-b','--factory-startup','--disable-autoexec','-t','1','--python-exit-code','1',
            '--python',tools/'scan_blender.py','--',d/'staged',d/'cache',d/'index.json','.'],check=True,stdout=log,stderr=subprocess.STDOUT)
    bad=[x for x in(d/'blender.log').read_text().splitlines()if any(t in x.lower()for t in ('warning','error','traceback'))]
    assert not bad,bad[:4]
    if complete:
        assert j(d/'cache'/key/'reopen.json')==j(pkg/'readback.json')[key],key
        print('Regenerated and verified',key,len(changed),'members changed',flush=True)
    return d
import rk_ties,rk_returns,raw_resolve,rk_foot,rk_atlas
from rek_belts import both,R
for k in both:
    short=k.split('/')[-1]
    edits=[]
    d1=out/'stonework'
    for l in (1,0):rk_ties.check(start,d1,k,l)
    edits.append(d1)
    v=stage(short+'_stone',k,*edits)
    if k==R:
        d2=out/'returns'
        for l in (1,0):rk_returns.build(v,d2,l)
        edits.append(d2)
        v=stage(short+'_slots',k,*edits)
        d3=out/'seams'
        for l in (1,0):raw_resolve.raw(v,k,l,d3)
        edits.append(d3)
        v=stage(short+'_seams',k,*edits)
    d4=out/'underside'
    rk_foot.rebuild(v,k,d4)
    edits.append(d4)
    v=stage(short+'_contact',k,*edits)
    d5=out/'distant'
    rk_atlas.run(v,k,d5,4,1024)
    edits.append(d5)
    stage(short+'_result',k,*edits,complete=True)
