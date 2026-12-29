"""Replay-only test of authored corner equivalence and the native Blender normal domain."""
from pathlib import Path as P
import sys, re, os, json, subprocess, csv, hashlib, tempfile
import numpy as np
if not __debug__:raise SystemExit('assertions required')
pkg=P(__file__).resolve().parent
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
sys.path[:0]=list(map(str,[pkg,pkg/'recipe',tools,tools/'tools']))
from hard_edges import split
from surface import *
from scene_deltas import compare
from score import read as image,screen,compare as metrics
from light_selection import marks
from PIL import Image
def j(p):return json.loads(p.read_text())
def prove(a,b,new,src,dst,cutoff,scan):
    A,v0=parse_fbx.parse(str(a));B,v1=parse_fbx.parse(str(b))
    assert v0==v1
    g=node(A,'Objects/Geometry');h=node(B,'Objects/Geometry')
    T,U=ids_array(g),ids_array(h)
    p,q=field(g,'Vertices',3),field(h,'Vertices',3)
    assert np.array_equal(p[T],q[U])and len(q)>len(p)
    assert np.array_equal(p,q[:len(p)])
    # Undo just the 3 index-domain edits before a byte-for-byte comparison
    # of every decoded node, including tangents, mapped normals, UVs and media.
    for x in ('Vertices','PolygonVertexIndex','Edges'):
        replace(h,x,field(g,x,1))
    same(A,B)
    ca=np.load(src)
    assert np.array_equal(ca['t'],T)
    p3=ca['p'][ca['t']].astype('f8')
    area=.5*np.linalg.norm(np.cross(p3[:,1]-p3[:,0],p3[:,2]-p3[:,0]),axis=1)
    active=area>=cutoff
    raw_risk=scan['risk']['faces']
    active[raw_risk]=True
    ix=np.flatnonzero(active)
    seed=np.c_[np.repeat(ix,3),np.tile(np.arange(3),len(ix))]
    op=split(a,new,seed)
    op.update(cutoff_m2=cutoff,active_faces=len(ix),normal_alerts=len(raw_risk))
    assert new.read_bytes()==b.read_bytes()and op['sha256']==digest(b)
    ca,cb=np.load(src),np.load(dst)
    assert np.array_equal(ca['p'][ca['t']],cb['p'][cb['t']])
    assert np.array_equal(ca['uv'],cb['uv'])
    an,bn=ca['n'].astype('f8'),cb['n'].astype('f8')
    assert np.max(abs(np.linalg.norm(bn,axis=2)-1.))<1.e-5
    c=np.cross(an,bn);w=(an*bn).sum(2)
    angle=np.degrees(np.arctan2(np.linalg.norm(c,axis=2),w))
    op['native_loop_drift_degrees']={'peak':round(float(angle.max()),7),'over_0p01':int((angle>.01).sum())}
    op['fbx_version']=v1
    op['loop_position_sha256']=hashlib.sha256(p[T].tobytes()).hexdigest()
    op['native_loop_position_sha256']=hashlib.sha256(ca['p'][ca['t']].tobytes()).hexdigest()
    return op
def native(src,folder,delta):
    tmp=folder/'selection.json';tmp.parent.mkdir()
    tmp.write_text(json.dumps({k:dict(final=files) for k,files in delta.items()}))
    with (folder/'check.log').open('xb')as log:
        subprocess.run(['blender','-b','--factory-startup','--disable-autoexec','-t','1','--python-exit-code','1','--python',pkg/'normals_native.py','--',tmp,src/'staged',folder/'normals'],stdout=log,stderr=subprocess.STDOUT,check=True)
    bad=[row for row in (folder/'check.log').read_text().splitlines()if re.search(r'error|warning|traceback',row,re.I)]
    assert not bad,bad[:3]
    result={}
    for k,files in delta.items():
        for n,h in files.items():
            r=j(folder/'normals'/k/(n+'.json'))
            assert r['sha256']==h and r['authored']['count']==0
            result[k+'/'+n]=dict(risk=len(r['risk']['faces']),**{key:val for key,val in r.items()if key!='risk'})
    return result
def store(name,data):
    live=root/name;ref=pkg/name
    if live.exists():assert j(live)==data
    else:live.write_text(json.dumps(data,indent=1)+'\n')
    if ref.exists():assert j(ref)==data
def verify():
    a,b=root/'before',root/'after'
    x,y=j(a/'index.json'),j(b/'index.json')
    assert x.keys()==y.keys()
    with tempfile.TemporaryDirectory(dir=root)as temp:
        temp=P(temp)
        ops={};old={};new={};pairs=[]
        choices=j(pkg/'selection.json')
        for k,w in y.items():
            u,v=x[k]['final'],w['final']
            assert u.keys()==v.keys()
            old[k]={};new[k]={}
            for n,h in v.items():
                if h==u[n]:continue
                assert n in [w['base']+s+'.fbx' for s in ('','_LOD1','_LOD2')]
                old[k][n]=u[n];new[k][n]=h
                src=a/'cache'/k/(n+'.npz')
                dst=b/'cache'/k/(n+'.npz')
                pairs.append((k,n,src,dst))
            assert old[k]
        pre,post=native(a,temp/'old',old),native(b,temp/'new',new)
        for k,n,src,dst in pairs:
            scan=j(temp/'old/normals'/k/(n+'.json'))
            ops[k+'/'+n]=prove(a/'staged'/k/n,b/'staged'/k/n,temp/'out'/k/n,src,dst,choices[k],scan)
        for k,z in ops.items():
            assert not post[k]['risk'] and pre[k]['triangles']==post[k]['triangles']==z['faces'],(k,post[k]['risk'])
            z.update(before=pre[k],after=post[k])
        store('creases.json',ops)
        print('FBX replay, all loop positions and raw shading attributes verified',len(ops),flush=True)
    if not (root/'renders').exists():return
    frames={}
    for k,v in j(pkg/'cameras.json').items():
        table=frames[k]={}
        for name,spec in v.items():
            d=root/'renders'/k/name
            for frame in spec['frames']:
                if not frame.startswith('old'):continue
                i=int(frame[-1])
                old=d/(frame+'.png');new=d/('trial'+str(i)+'.png')
                row=compare(old,new)
                plus,minus,patch=marks(old,new)
                row.update(brighter_region=plus,darker_region=minus,changed_region=patch)
                assert old.is_file()and new.is_file()
                if not name.endswith('-diffuse'):
                    for lvl,f,g in [(1,'old0','trial0'),(2,'old1','trial1')]:
                        if lvl-1!=i:continue
                        before=d/('old'+str(lvl)+'.png')
                        after=d/('trial'+str(lvl)+'.png')
                        if not after.exists():continue
                        if not before.exists():
                            assert lvl==2
                            before=after
                        a0,a1,b0,b1=map(image,(old,before,new,after))
                        for w in (96,160,240):
                            row[str(w)]=dict(before=metrics(screen(a0,w),screen(a1,w)),after=metrics(screen(b0,w),screen(b1,w)))
                    diffuse=d.with_name(name+'-diffuse')
                    if (diffuse/old.name).is_file():
                        row['without_normal_map']=compare(diffuse/old.name,diffuse/new.name)
                        row['without_normal_map']['brighter_region'],row['without_normal_map']['darker_region'],_=marks(diffuse/old.name,diffuse/new.name)
                table[name+'-'+str(i)]=row
    if (pkg/'frames.csv').is_file():
        with (pkg/'frames.csv').open()as fp:rows=list(csv.DictReader(fp))
        for row in rows:
            fn=row['view']+'/'+row['frame']
            web=pkg/'views'/row['key'].split('/')[-1]/(fn+'.webp')
            assert digest(web)==row['sha256']
            for f in (web,root/'renders'/row['key']/(fn+'.png')):
                with Image.open(f)as im:assert hashlib.sha256(im.convert('RGB').tobytes()).hexdigest()==row['rgb_sha256']
    store('lighting.json',frames)
    print('Compared paired Cycles diagnostics for',len(frames),'packages')
if __name__=='__main__':verify()
