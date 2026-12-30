"""Readback proof for compact precision revisions. No geometry tolerance.
Compare actual texture samples on changed and unchanged charts across all levels;
do not infer the editor's storage format from the stress test."""
from pathlib import Path
import numpy as np
from PIL import Image
from review import j,save
from layer_survey import fields
from chart import area2
from guard8 import unsafe
from anchor_faces import fbx
from room_drift import projected
from uv_study import ROLES
from palette import sample
import sys,re,traceback,hashlib
from collections import defaultdict
def load(a):
    with Image.open(a)as im:return im.mode,np.asarray(im)
def compare(root,src,key,n,a,b,role):
    f=root/'staged'/key/n
    h=src/'staged'/key/n
    mode,u=load(f);mode2,v=load(h)
    assert mode==mode2 and u.shape==v.shape and u.dtype==v.dtype
    altered=int(np.count_nonzero(np.any(u!=v,axis=-1)))
    stat=dict(level0_pixel_changes=altered,dimensions=list(u.shape),mode=mode)
    # Nine positions on the perimeter plus the centroid of every triangle.
    weights=np.asarray([[i,j,3-i-j]for i in range(4)for j in range(4-i)],float)/3
    edits=(a!=b).any(axis=(1,2))
    for name,sel in [('changed',edits),('stationary',~edits)]:
        if not sel.any() or (not altered and name=='stationary'):continue
        q=a[sel];z=b[sel]
        errs=[];half=[]
        for i in range(0,len(q),8500):
            s=slice(i,i+8500)
            x=(weights@q[s]).reshape(-1,2)
            y=(weights@z[s]).reshape(-1,2)
            ref=sample(u,x,role)
            now=sample(v,y,role)
            errs.append(abs(ref-now).max(1).astype('f4'))
            if name=='changed':
                after=sample(v,(weights@z[s].astype('f2').astype('f8')).reshape(-1,2),role)
                before=sample(u,(weights@q[s].astype('f2').astype('f8')).reshape(-1,2),role)
                half.append(np.stack([abs(ref-before).max(1),abs(ref-after).max(1)],0).astype('f4'))
        def summary(x):
            return dict(n=len(x),over1=int((x>1.00001).sum()),over3=int((x>3.00001).sum()),over8=int((x>8.00001).sum()),
                mean=round(float(np.mean(x,dtype='f8')),7),p95=round(float(np.percentile(x,95)),6),maximum=round(float(x.max()),6))
        e=np.concatenate(errs)
        stat[name]=summary(e)
        if name=='stationary':assert e.max()<1.e-6,(key,n,'new colour on untouched chart',stat[name])
        if half:
            before,after=np.concatenate(half,1)
            stat['half_vs_native_before']=summary(before);stat['half_vs_native_after']=summary(after)
    return stat
def vector_frames(a,b):
    # Compare the file data, not Blender's automatic replacements for null vectors.
    from raw_channels import inspect_raw
    from surface import parse_fbx,node,normals,corners,flat
    from chart import tangent_data
    aa=inspect_raw(a);bb=inspect_raw(b)
    assert len(aa)==len(bb)==1
    tags=['Normals','Tangents','Binormals']
    for tag in tags:assert bb[0].get(tag,[0])[0]==0,(b,tag)
    def decode(x):
        root,_=parse_fbx.parse(str(x));g=node(root,'Objects/Geometry')
        return corners(g),normals(g),tangent_data(g)
    v,n,p=decode(a);w,m,s=decode(b)
    assert np.array_equal(v,w)
    fix=(np.linalg.norm(n,axis=2)<1.e-8)|(abs(np.sum(flat(v)*n,axis=2))<.0001)
    raw=np.any(n!=m,axis=2)
    assert not (raw&~fix).any(),a
    assert np.allclose(m[raw],flat(w)[raw],rtol=0,atol=1.e-7)
    report=dict(raw_before=aa[0],raw_after=bb[0],changed_normal_corners=int(raw.sum()))
    if not (p or s):return report
    assert len(p)==len(s)==2
    touched=(np.linalg.norm(p[0][1],axis=2)<1.e-8)|(np.linalg.norm(p[1][1],axis=2)<1.e-8)|raw
    T,B=s[0][1],s[1][1];N=m
    delta=np.logical_or.reduce([np.any(x[1]!=y[1],axis=2)for x,y in zip(p,s)])
    assert not (touched&~delta&~raw).any()
    if touched.any():
        error=np.max(np.abs(np.stack([np.sum(T*N,2),np.sum(B*N,2),np.sum(T*B,2)])[:,touched]))
        assert error<1.e-5,(a,error)
        report.update(repaired_frames=int(touched.sum()),max_frame_error=float(error))
    report['changed_frame_corners']=int(delta.sum())
    return report

def one(old,new,k):
    def record(root):return j(root/'cache'/k/'reopen.json')
    x=record(old);y=record(new)
    a=j(old/'index.json')[k];b=j(new/'index.json')[k];stem=a['base']
    assert stem==b['base'] and set(x)==set(y)
    assert set(a['final'])==set(b['final'])
    assert a['final']['settings.json']==b['final']['settings.json']
    shared=j(old/'staged'/k/'settings.json').get('sharedAssets',{})
    slots=defaultdict(list);layers={}
    for f,r in sorted(x.items()):
        s=y[f]
        for field in ('pos_sha','triangles','bounds','units_cm','version','objects','images','zero'):
            assert r[field]==s[field],(k,f,field)
        for p in s['images']:assert p in b['final'] and Path(p).name==p
        assert not s['zero']and not s['bad_uv']and not s['uv_1e12'],(k,f)
        def mesh(root):
            with np.load(root/'cache'/k/(f+'.npz'))as m:
                return {g:m[g] for g in ('p','t','n','uv')}
        u=mesh(old);v=mesh(new)
        for tag in ('p','t'):assert np.array_equal(u[tag],v[tag]),(k,f,tag)
        q=u['uv'].astype('f8');t=v['uv'].astype('f8')
        flags=np.any(q!=t,(1,2));count=int(flags.sum())
        tag=next((g for g in ('Win','Gra','Gls','Wat')if f.endswith('_'+g+'.fbx')),'body')
        rec=dict(role=tag,triangles=len(t),edited=count,risk_before=int(unsafe(q).sum()),risk_after=int(unsafe(t).sum()),
            identical_indices_and_positions=True,identical_imported_normals=bool(np.array_equal(u['n'],v['n'])),unrounded_uv_max_delta=float(np.max(abs(q-t))))
        if r['sha']!=s['sha']:
            frames=vector_frames(old/'staged'/k/f,new/'staged'/k/f)
            rec['frames']=frames
            assert rec['identical_imported_normals'] or frames['changed_normal_corners'],(k,f)
        else:assert rec['identical_imported_normals']
        assert not (area2(q)*area2(t)<=0).any()
        if tag=='body':
            assert not rec['risk_after'],(k,f,rec['risk_after'])
            assert not np.any(flags&~unsafe(q)),(k,f,'unexpected chart changes')
            for role in ROLES:
                name=f[:-4]+'_'+role+'.png'
                name=shared.get(name,name)
                assert name in b['final'],(name,shared)
                if count or a['final'][name]!=b['final'][name]:slots[name,role].append((q,t))
        elif tag in ('Win','Gra'):
            rec.update(before=fields(q),after=fields(t))
            if count:
                for prec,code in [('f4','actual'),('f2','simulated')]:
                    h=t.astype(prec).astype('f8')
                    m=rec['after'][code]
                    assert not any(m[n]for n in ('zero','small','intersections'))
                    assert (area2(h)*area2(q)>0).all()
                    if tag=='Win':assert np.array_equal(np.floor(q*5),np.floor(h*5))
        else:assert np.array_equal(q,t)
        layers[f]=rec
    projection=None
    if any(r['role']=='Win'for r in layers.values()):
        src=[fbx(old,k,i,'_Win')[1]for i in range(3)]
        dst=[fbx(new,k,i,'_Win')[1].uv for i in range(3)]
        projection=projected(src,dst)
        assert not any(r['lost_m2']or r['shift_100ppm_m2']for r in projection)
    samplers={}
    for (name,role),values in slots.items():
        q,t=[np.concatenate(f)for f in zip(*values)]
        D=compare(old,new,k,name,q,t,role)
        samplers[name]=D
    return dict(fbx=layers,maps=samplers,projection=projection,scope='Blender readback; identical positions, indices, units and PNG references. Bilinear level-zero samples at 10 barycentric positions per face. Errors are max channel absolute deltas on 0..255. sRGB filtered in linear light. Half precision is a robustness simulation. Raw corner corrections are listed separately.')
def main(old,new,dest,rx='.'):
    failed=[]
    for k in sorted(j(new/'index.json')):
        if not re.search(rx,k):continue
        out=dest/(k+'.json')
        if out.exists():continue
        try:
            d=one(old,new,k);save(out,d)
            v=[r['changed']for r in d['maps'].values()if 'changed'in r]
            print('OK',k,sum(n['edited']for n in d['fbx'].values()),max((x['maximum']for x in v),default=0),sum(x['over3']for x in v),flush=True)
        except Exception as e:
            traceback.print_exc();failed.append(k)
    if failed:raise ValueError(failed)
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),*sys.argv[4:])
