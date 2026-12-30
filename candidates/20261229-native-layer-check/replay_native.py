"""Verify direct and previous selections independently. Reproduce domain repairs from previous FBX."""
import json,sys,hashlib,os,subprocess,shutil
from pathlib import Path as P
import numpy as np
from PIL import Image
if not __debug__:raise SystemExit('do not use optimized Python')
pkg,full,out,tools=map(lambda a:P(a).resolve(),sys.argv[1:5])
sys.path[:0]=[str(tools),str(tools/'tools'),str(pkg)]
import delta,pack,layers,flags,slivers
def read(p):return json.loads(p.read_text())
def write(p,v):
    with p.open('x')as fp:json.dump(v,fp,indent=1);fp.write('\n')
def run(args,log,strict=True):
    with log.open('xb') as f:subprocess.run(list(map(str,args)),check=True,stdout=f,stderr=subprocess.STDOUT)
    if strict:
        bad=[x for x in log.read_text().splitlines()if any(t in x.lower()for t in ('warning','error','traceback'))]
        if bad:raise ValueError(bad[:4])
def scan(folder,cache,index,log,strict=True):
    run(['blender','-b','--factory-startup','--disable-autoexec','-t','1','--python-exit-code','1','--python',tools/'scan_blender.py','--',folder,cache,index,'.'],log,strict)
def compare(root,a,b,name,drop):
    old=np.load(root/'prior-cache'/a/(b+'.npz'))
    new=np.load(root/'cache'/a/(b+'.npz'))
    n=len(old['t'])
    keep=np.ones(n,dtype=bool)
    if drop is not None:keep[drop]=False
    assert np.array_equal(old['p'][old['t']][keep],new['p'][new['t']]),name
    assert np.array_equal(old['uv'][keep],new['uv']),name
    v=np.linalg.norm(old['n'][keep].astype(float)-new['n'].astype(float),axis=2)
    assert np.isfinite(v).all()and v.max()<.02,(name,v.max())
    return dict(retained_faces=int(keep.sum()),max_normal_distance=float(v.max()),corners_over_0_0001=int((v>1e-4).sum()))
def main(pkg,out):
    repo=tools.parents[1]
    next_=read(pkg/'index.json');prior=read(pkg/'previous.json');assert set(next_)==set(prior)
    out.mkdir(parents=True)
    delta.apply(full,out/'models',pkg/'patches')
    old={}
    for k,x in prior.items():
        sub=repo/x['dir']/'patches'
        if not sub.resolve().is_relative_to(repo):raise ValueError(str(sub))
        d=read(sub/'manifest.json')
        p=out/'previous-patches'
        if not p.exists():p.mkdir()
        # Limit the previous package to the selected assets, retaining its SHA checks.
        asset=d['assets'][k]
        assert asset['final']==x['files']
        old[k]=dict(base=next_[k]['base'],final=x['files'])
        shutil.copytree(sub/k,p/k)
    prev={k:read(repo/x['dir']/'patches'/'manifest.json')['assets'][k]for k,x in prior.items()}
    write(p/'manifest.json',dict(assets=prev,zlib='1.3.2'))
    delta.apply(full,out/'prior',p)
    write(out/'prior.json',old)
    scan(out/'prior',out/'prior-cache',out/'prior.json',out/'prior.log',False)
    scan(out/'models',out/'cache',pkg/'index.json',out/'current.log')
    pack.pack(out/'models',pkg/'index.json',out/'zips',out/'sizes.json')
    assert read(out/'sizes.json')==read(pkg/'sizes.json')
    rb=read(pkg/'readback.json');proof={}
    for k,item in next_.items():
        logs=read(out/'cache'/k/'reopen.json')
        assert logs==rb[k],k
        for f,q in logs.items():
            key=k+'/'+f
            assert not layers.inspect(out/'models'/key)['issues'],key
            assert not any(q[x] for x in ('zero','uv_half_zero','uv_1e12','bad_uv','point')),key
            if old[k]['final'][f]==item['final'][f]:continue
            a=out/'prior'/key;b=out/'models'/key;c=out/'from-recipe'/key
            if layers.inspect(a)['issues']:
                e=flags.repair(a,full/key,c)
            else:e=slivers.reduce(a,out/'prior-cache'/k/(f+'.npz'),c)
            assert c.read_bytes()==b.read_bytes(),key
            proof[key]={**e,**compare(out,k,f,key,e.get('dropped'))}
    write(out/'edits.json',proof)
    if (pkg/'edits.json').is_file():assert read(pkg/'edits.json')==proof
    if '--render' in sys.argv:
        assert pkg.name!='fixed','use pair_views.py for the fixed arrangement'
        run(['blender','-b','--factory-startup','--disable-autoexec','-t','2','--python-exit-code','1','--python',tools/'proof.py','--',out/'prior',out/'models',pkg/'index.json',pkg/'cameras.json',out/'renders'],out/'render.log',False)
    print('Verified',len(next_),'archives,',sum(map(len,rb.values())),'FBX,',len(proof),'edits. CS2 NOT_RUN.')
main(pkg,out)
