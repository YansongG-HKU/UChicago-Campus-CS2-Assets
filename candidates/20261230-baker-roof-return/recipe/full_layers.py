"""Overlay authored geometry in common stage coordinates. Also retain an independent body-only score."""
from masked_views import cast,texture_a
from geo import *
from hashlib import sha256
TAGS=('', '_Win', '_Gls', '_Gra','_Wat')
def grid(root,key):
    labels=[];items=[];uvs=[];files=j(root/'index.json')[key]
    for l in range(3):
        for tag in TAGS:
            f=files['base']+suf(l)+tag+'.fbx'
            a=readmesh(root,key,l,tag)
            if f not in files['final']:
                assert a is None
                continue
            assert a is not None
            labels.append((l,tag))
            items.append(a)
            uvs.append(texture_a(root,key,l) if tag=='' else None)
    assert len(labels)==sum(s.endswith('.fbx') for s in files['final'])
    return labels,items,uvs
def delta(a,b,step):
    valid=np.isfinite(a);other=np.isfinite(b);common=valid&other
    d=b[common]-a[common];v=abs(d)
    def area(x):return round(float(np.count_nonzero(x)*step**2),6)
    return dict(iou=round(float(common.sum()/max(1,(valid|other).sum())),7),
        common_m2=area(common),lost_m2=area(valid&~other),new_m2=area(other&~valid),
        p95_m=round(float(np.percentile(v,95)),5)if len(v)else None,
        over_1m_m2=area(v>1.),over_025_m2=area(v>.25),jump_integral=round(float(v.sum()*step**2),5))
def evidence(root,key,N=480,top_N=1248,street=(0.,10.,32.),naz=8):
    root=P(root);labels,items,uvs=grid(root,key)
    shape=[(a.p,a.t) for a in items]
    report=[]
    for e in (*street,90.):
        resolution=top_N if e==90. else N
        for az in (np.arange(naz)*360./naz if e!=90. else [0.]):
            ps,step,o=project(shape,az,e,resolution)
            body={};all_steps={};visible={}
            for label,a,p,q in zip(labels,items,ps,uvs):
                l,tag=label
                if tag=='':
                    dep,ids=cast(p,a,resolution,q)
                    body[l]=dep;all_steps[l]=dep.copy()
                else:
                    dep,ids=raster(p,a.t,resolution)
                    if e==90.:
                        visible[str(l)+tag]=round(float(np.count_nonzero(dep>all_steps[l]+.0001)*step**2),6)
                    np.maximum(all_steps[l],dep,out=all_steps[l])
            r=dict(elevation=e,azimuth=az,resolution=resolution,spacing_m=float(step))
            if visible:r['above_body_or_earlier_layer_m2']=visible
            for p,name in [(0,'near_mid'),(1,'mid_far')]:
                r[name]=dict(body=delta(body[p],body[p+1],step),full=delta(all_steps[p],all_steps[p+1],step))
            report.append(r)
    return dict(key=key,layers={str(l)+s:len(a.t) for (l,s),a in zip(labels,items)},views=report)
def row(x):
 d=dict(key=x['key'],triangles=sum(x['layers'].values()))
 top=x['views'][-1];street=x['views'][:-1]
 for pref,dirn in [('nm','near_mid'),('mf','mid_far')]:
    for w in ['body','full']:
        a=[v[dirn][w] for v in street]
        b=top[dirn][w]
        for name,score in [('iou',min(q['iou'] for q in a)),('max1',max(q['over_1m_m2'] for q in a)),('roof',b['over_1m_m2']),('lost',b['lost_m2']),('new',b['new_m2']),('integral',b['jump_integral'])]:d[pref+'_'+w+'_'+name]=score
 return d
def main(root,folder,pattern):
 root,folder=map(P,[root,folder]);index=j(root/'index.json')
 for k in sorted(index):
    if not re.search(pattern,k):continue
    dest=folder/(k+'.json')
    if not dest.exists():
        q=evidence(root,k)
        q['source']=index[k]['final']
        savej(dest,q)
    else:
        q=j(dest);assert q['source']==index[k]['final']
    r=row(q)
    print(k,r['nm_body_roof'],r['nm_full_roof'],r['mf_body_roof'],r['mf_full_roof'],r['mf_full_iou'],flush=True)
if __name__=='__main__':main(*sys.argv[1:4])
