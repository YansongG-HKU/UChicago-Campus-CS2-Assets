"""Rebuild the independent before and after packages. Never modify the supplied technical tree."""
from pathlib import Path as P
import sys,shutil,subprocess,json,hashlib
if not __debug__:raise SystemExit('disable Python optimization')
pkg=P(__file__).resolve().parent
full,out,tools=[P(a).resolve() for a in sys.argv[1:4]]
repo=tools.parents[1]
sys.path[:0]=list(map(str,[pkg,tools,tools/'tools']))
import delta,pack,layers,precision
def read(p):return json.loads(p.read_text())
def write(p,v):
    p.parent.mkdir(exist_ok=True,parents=True)
    with p.open('x')as fp:json.dump(v,fp,indent=1);fp.write('\n')
def run(args,log,strict=True):
    with log.open('xb') as f:subprocess.run(list(map(str,args)),check=True,stdout=f,stderr=subprocess.STDOUT)
    if strict:
        bad=[x for x in log.read_text().splitlines()if any(t in x.lower()for t in ('warning','error','traceback'))]
        if bad:raise ValueError(bad[:4])
def scan(dst,strict=True):
    run(['blender','-b','--factory-startup','--disable-autoexec','-t','1','--python-exit-code','1','--python',tools/'scan_blender.py','--',dst/'staged',dst/'cache',dst/'index.json','.'],dst/'blender.log',strict)
    pack.pack(dst/'staged',dst/'index.json',dst/'zips',dst/'sizes.json')
    precision.main(dst/'index.json',dst/'cache',dst/'precision.json')
def main():
    out.mkdir(parents=True)
    now=read(pkg/'index.json');prior=read(pkg/'previous.json')
    assert set(now)==set(prior)
    old=out/'before';new=out/'after'
    delta.apply(full,new/'staged',pkg/'patches')
    p=out/'previous-patches'
    before={};sources=read(pkg/'patches/manifest.json')
    for k,x in prior.items():
        before[k]=dict(base=now[k]['base'],final=x['files'])
        original=sources['assets'][k]['original']
        if x['dir']:
            sub=(repo/x['dir']/'patches').resolve()
            if not sub.is_relative_to(repo):raise ValueError(str(sub))
            asset=read(sub/'manifest.json')['assets'][k]
            assert asset['final']==x['files']and original==asset['original']
            shutil.copytree(sub/k,p/k)
        else:
            assert original==x['files']
            asset=dict(base=now[k]['base'],original=original,final=original,patches={},removed=[])
        sources['assets'][k]=asset
    write(p/'manifest.json',sources)
    delta.apply(full,old/'staged',p)
    for directory,rows,suffix in [(old,before,'-before'),(new,now,'')]:
        write(directory/'index.json',rows)
        scan(directory)
        for key in ['sizes','precision']:
            ref=pkg/(key+suffix+'.json')
            if ref.exists():assert read(directory/(key+'.json'))==read(ref),ref
    rb=read(pkg/'readback.json')
    for k,item in now.items():
        logs=read(new/'cache'/k/'reopen.json')
        assert logs==rb[k],k
        for f,q in logs.items():
            key=k+'/'+f
            assert not layers.inspect(new/'staged'/key)['issues'],key
            assert not any(q[x] for x in ('zero','uv_half_zero','uv_1e12','bad_uv','point')),key
            assert not any(read(new/'precision.json')[key][x]for x in ('flips','tiny','half_tiny')),key
    if (pkg/'fidelity').is_dir():
        local=out/'native'
        local.mkdir()
        shutil.copy2(tools/'tools/ortho.py',local)
        subprocess.run(['g++','-O3','-std=c++17','-shared','-fPIC',str(tools/'tools/raster.cpp'),'-o',str(local/'raster.so')],check=True)
        sys.path.insert(0,str(local))
        import uv_fidelity,sample_uv
        uv_fidelity.unsafe=sample_uv.mask
        for k in now:
            metrics=uv_fidelity.one(old,new,k)
            name=k.split('/')[1]+'.json'
            write(out/'fidelity'/name,metrics)
            assert read(pkg/'fidelity'/name)==metrics,k
        if '--bake' in sys.argv:
            import microcharts
            baked=out/'recipe'
            microcharts.main(old,baked,sorted(now))
            for k,x in now.items():
                for n,h in x['final'].items():
                    if prior[k]['files'][n]!=h:assert delta.sha((baked/k/n).read_bytes())==h,n
                assert read(pkg/'operations'/(k.split('/')[1]+'.json'))==read(baked/'records'/(k+'.json')),k
    if '--render' in sys.argv:
        run(['blender','-b','--factory-startup','--disable-autoexec','-t','2','--python-exit-code','1','--python',tools/'proof.py','--',old/'staged',new/'staged',pkg/'index.json',pkg/'cameras.json',out/'renders'],out/'render.log')
    print('Verified',len(now),'archives and',sum(map(len,rb.values())),'FBX. No CS2 validation.',flush=True)
if __name__=='__main__':main()
# Recreate the two different dining-hall deliveries, each directly against FULL.
# Keep separate directories for the standalone and the pair-specific FBX files.
def dining(destination,patchdir):
    key='Chicago/BakerDining'
    ref=repo/'candidates'/patchdir
    idx=read(ref/'index.json')[key]
    manifest=read(ref/'patches/manifest.json')
    row=manifest['assets'][key]
    assert idx['final']==row['final']
    q=destination/'delta'
    shutil.copytree(ref/'patches'/key,q/key)
    manifest['assets']={key:row}
    write(q/'manifest.json',manifest)
    delta.apply(full,destination/'staged',q)
    write(destination/'index.json',{key:idx})
    scan(destination)
    assert read(destination/'cache'/key/'reopen.json')==read(ref/'readback.json')[key]
    print('Verified',patchdir,key,flush=True)
dining(out/'solo','20261229-chicago-point-normals-a')
dining(out/'paired','20261229-native-layer-check/fixed')
