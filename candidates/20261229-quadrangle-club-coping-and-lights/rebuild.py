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
def scan(d,phase):
    dest=out/phase
    with (d/'normals.log').open('xb')as log:
        subprocess.run(['blender','-b','--factory-startup','--disable-autoexec','-t','1','--python-exit-code','1',
            '--python',pkg/'recipe'/'normals_native.py','--',d/'index.json',d/'staged',dest],check=True,stdout=log,stderr=subprocess.STDOUT)
    assert not any(t in (d/'normals.log').read_text().lower() for t in ('error','warning','traceback'))
    return dest
from club_lintel import make,K
from club_parallax import panes
assert set(target)=={K}
trial,entry=out/'stone',out/'lights'
make(start,trial)
mid=stage('structure',K,trial)
panes(mid,entry)
from club_solid import restore
intermediate=stage('glazing',K,trial,entry)
landing=out/'landing'
restore(intermediate,landing)
from club_reveal import extend
from club_walk import walk
from club_stone import coat
plain=stage('plain',K,trial,entry,landing)
liner,steps,face=[out/k for k in ('liner','steps','paint')]
extend(plain,liner)
joined=stage('joined',K,trial,entry,landing,liner)
walk(joined,steps)
fitted=stage('fitted',K,trial,entry,landing,liner,steps)
coat(fitted,face)
final=stage('checked',K,trial,entry,landing,liner,steps,face,complete=True)
check=scan(final,'native-final')
checks=list((check/K).glob('*.json'))
assert len(checks)==sum(f.endswith('.fbx')for f in target[K]['final'])
for f in checks:
    r=j(f)
    assert not r['authored']['count'] and not r['corner']['count'] and not r['risk']['faces']
