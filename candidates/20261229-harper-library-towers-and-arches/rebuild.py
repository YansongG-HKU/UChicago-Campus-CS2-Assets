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
import hskin,hpatch,hwrite,hmd4,raw_resolve,hjunction,hsharp,hbake
from base_footprint import A
a,w,x,q,g,(y,u),meta=hskin.prep(start)
x,fix=hpatch.fix_h(x,q,g,y)
T,Q,G,simple=hmd4.middle(start,x,q,g,y)
walls=out/'shell'
hwrite.publish(start,0,walls,x,q,y,u,dict(joinery=meta,braces=fix))
hwrite.publish(start,1,walls,T,Q,y,u,simple)
s1=stage('read_shell',A,walls)
joints=out/'overlaps'
for level in (0,1):raw_resolve.raw(s1,A,level,joints)
s2=stage('read_overlap',A,walls,joints)
tied=out/'junction'
for level in (0,1):hjunction.seats(s2,level,tied)
s3=stage('read_junction',A,walls,tied)
def scan(d,phase):
    dest=out/phase
    with (d/'normals.log').open('xb')as log:
        subprocess.run(['blender','-b','--factory-startup','--disable-autoexec','-t','1','--python-exit-code','1',
            '--python',pkg/'recipe'/'normals_native.py','--',d/'index.json',d/'staged',dest],check=True,stdout=log,stderr=subprocess.STDOUT)
    assert not any(t in (d/'normals.log').read_text().lower() for t in ('error','warning','traceback'))
    return dest
risk=scan(s3,'point_normals')
shade=out/'lighting'
for level in (0,1):hsharp.apply(s3,level,risk,shade,.18)
mid=stage('read_middle',A,walls,shade)
far=out/'distant'
hbake.apply(mid,x,g,y,u,far,4)
final=stage('result',A,walls,shade,far,complete=True)
clean=scan(final,'final_normals')
for f in (clean/A).glob('*.json'):
    check=j(f)
    assert not check['authored']['count'] and not check['risk']['faces'],f.name
