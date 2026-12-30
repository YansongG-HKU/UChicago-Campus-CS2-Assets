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
import kent,kent_fine,kent_braces,chart_partition,field_seat,field_reveals,course_field,field_last,field_edges,planar_owner
k=kent_braces.K
foot=out/'kent-base'
kent.run(start,foot)
s=stage('base-scan',k,foot)
far=out/'kent-bake'
kent_fine.main(s,far,1024,6,4)
q=out/'kent-planes'
for l in (1,0):chart_partition.refine(start,k,l,q)
s=stage('rails-scan',k,q,far)
braces=out/'kent-joints'
kent_braces.run(start,s,braces)
s=stage('kent-fit',k,q,braces,far)
import kent_ties
anchor=out/'kent-bands'
for l in (1,0):kent_ties.seat(s,anchor,l)
stage('kent-final',k,anchor,far,complete=True)
k=field_seat.K
seat=out/'field-seats';trim=out/'field-casings'
for l in (1,0):field_seat.seat(start,seat,l,1)
grid=out/'field-courses'
course_field.variant(start,grid,0)
s=stage('seat-scan',k,seat)
for l in (1,0):field_reveals.finish(s,trim,l)
s=stage('trim-scan',k,trim)
far=out/'field-bake'
field_last.refine_end(s,far,grid)
joint=out/'field-planes'
for l in (1,0):planar_owner.resolve(s,k,l,joint)
s=stage('joint-scan',k,joint,far)
edge=out/'field-edges'
for l in (1,0):field_edges.process(s,edge,l)
stage('field-final',k,edge,far,complete=True)
