"""Validate reimported changes against the immutable independent deliveries."""
from pathlib import Path
import json,sys
import numpy as np
from PIL import Image
from uv_study import ROLES
from chart import area2
from palette import sample
from glass_metrics import measure

def load(k,root):
    return json.loads((root/k/'reopen.json').read_text())
def ramp(S=3):
    return np.array([(i,j,S-i-j) for i in range(S+1) for j in range(S+1-i)],'f8')/S

def compare(antes,despues,a,b,r):
    # Sample all edited corners, edge thirds, and centroid. Reference interpolation
    # is bilinear at level zero, linear light for sRGB BaseColor and data for the rest.
    results={};weights=ramp()
    u=(weights@a).reshape(-1,2)
    v=(weights@b).reshape(-1,2)
    for name in ROLES:
        f=r['base']+'_'+name+'.png'
        x=np.asarray(Image.open(antes/f));y=np.asarray(Image.open(despues/f))
        assert x.shape==y.shape and x.dtype==y.dtype
        errors=[];raw=[]
        for i in range(0,len(u),50000):
            sl=slice(i,i+50000)
            err=np.abs(sample(x,u[sl],name)-sample(y,v[sl],name))
            errors.append(err)
            if name=='BaseColor':
                raw.append(np.abs(sample(x,u[sl],name,False)-sample(y,v[sl],name,False)))
        err=np.vstack(errors)
        results[name]=dict(samples=len(u),max_abs_255=err.max(axis=0).round(6).tolist(),
            mean_abs_255=round(float(err.mean()),6),gt_one=int((err.max(1)>1.00001).sum()))
        if raw:
            z=np.vstack(raw)
            results[name]['encoded_bilinear_alt_max_255']=float(z.max())
            results[name]['encoded_bilinear_alt_mean_255']=float(z.mean())
    return results

def run(k,src,out,oldcache,newcache,r):
    rows={};old=[];new=[]
    before=load(k,oldcache);after=load(k,newcache)
    assert set(before)==set(after)
    for f,x in before.items():
        y=after[f]
        for t in ['version','units_cm','images','objects','triangles','zero','bounds','pos_sha','normal_sha']:
            assert x[t]==y[t],(k,f,t)
        if x['sha']==y['sha']:continue
        a=np.load(oldcache/k/(f+'.npz'))['uv'].astype('f8')
        b=np.load(newcache/k/(f+'.npz'))['uv'].astype('f8')
        m=(a!=b).any((1,2))
        assert m.sum() and (abs(area2(b))>=1e-12).all(),f
        half=b[m].astype('f2').astype('f8')
        assert np.array_equal(b[m],half) and (abs(area2(half))>2e-9).all()
        row=dict(edited=int(m.sum()),before=x['bad_uv'],after=y['bad_uv'],
                 near_zero_before=x['uv_1e12'],near_zero_after=y['uv_1e12'],
                 before_bytes=x['bytes'],after_bytes=y['bytes'])
        if '_Gls' in f:
            row['glass']=g=measure(b)
            row['fp16_glass']=h=measure(b.astype('f2').astype('f8'))
            for mtr in (g,h):
                assert mtr['small']==mtr['intersections']==0,f
        else:
            assert np.array_equal(m,(abs(area2(a))<1e-12)),f
        if '_Gls' not in f or x['images']:
            old.append(a[m]);new.append(b[m])
        rows[f]=row
    remap=compare(src/k,out/k,np.vstack(old),np.vstack(new),r) if old else None
    return dict(files=rows,samples=remap)

def main(src,out,oldcache,newcache,index,report):
    rows=json.loads(index.read_text())
    report.mkdir(parents=True,exist_ok=True)
    for k,r in rows.items():
        f=report/(k+'.json')
        if f.exists():continue
        if not (newcache/k/'reopen.json').exists():raise FileNotFoundError(k)
        res=run(k,src,out,oldcache,newcache,r)
        f.parent.mkdir(parents=True,exist_ok=True)
        f.write_text(json.dumps(res,indent=1)+'\n')
        print(k,sum(d['before'] for d in res['files'].values()),[max(v['max_abs_255']) for v in (res['samples'] or {}).values()],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
