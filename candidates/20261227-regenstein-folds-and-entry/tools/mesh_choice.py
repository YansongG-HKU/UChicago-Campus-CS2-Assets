"""Rank far mesh candidates against each building's actual middle tier in metres."""
from pathlib import Path
import sys,json,re,math
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import binary_erosion
import fast_simplification as fs
from components import components,weld,topology
from ortho import project,raster,axes,iou

def mesh(path):
    with np.load(path) as a:
        return a['p'].astype('f8'),a['t'].astype('i4')
def combine(items):
    p=[];t=[];start=0
    for v,f in items:
        p.append(v);t.append(f+start);start+=len(v)
    return np.concatenate(p),np.concatenate(t)
def subset(p,t,m):
    ii,iv=np.unique(t[m],return_inverse=True)
    return p[ii],iv.reshape(-1,3).astype('i4')
def prepare(p,t,eps=1e-5):
    v,f=weld(p,t,eps)
    tri=v[f]
    d=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    good=np.linalg.norm(d,axis=1)>2e-8
    if not good.any():return v[:0],f[:0]
    indices=np.flatnonzero(good)
    _,j=np.unique(np.sort(f[good],axis=1),axis=0,return_index=True)
    return subset(v,f,indices[np.sort(j)])
def prune_backings(m,win,distance=.025):
    p,t=m
    near=win[0][win[1]]
    tri=p[t]
    d,j=cKDTree(near.mean(1)).query(tri.mean(1))
    # Require all three 3D corners, testing every permutation, not just the centroid.
    ids=np.flatnonzero(d<distance);hit=np.zeros(len(t),bool)
    for perm in [[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]]:
        b=near[j[ids]][:,perm]
        hit[ids]|=np.all(np.linalg.norm(tri[ids]-b,axis=-1)<distance,axis=1)
    return subset(p,t,~hit)
def decimate(m,target,agg=7):
    p,t=m
    if len(t)<=target:return m
    q,h=fs.simplify(np.ascontiguousarray(p,dtype='f8'),np.ascontiguousarray(t,dtype='i4'),
                     target_count=int(target),agg=agg,verbose=False)
    if not len(h):return p[:0],t[:0]
    return prepare(q,h,1e-5)

def view_set():
    return [(az,el) for el in (0,34) for az in range(0,360,45)]+[(0,90)]
class Score:
    def __init__(self,ref,other,N=232):
        self.N=N;self.shots=[]
        for a,e in view_set():
            ps,m,o=project([ref,other],a,e,N)
            z=raster(ps[0],ref[1],N)[0]
            self.shots.append((axes(a,e),m,o,z,np.isfinite(z)))
        self.lo=ref[0].min(0);self.hi=ref[0].max(0)
    def __call__(self,model):
        p,t=model
        metrics=[]
        for mat,m,o,z,mask in self.shots:
            u=p@mat;u[:,:2]=(u[:,:2]-o)/m
            q=raster(u,t,self.N)[0]
            vis=np.isfinite(q);common=mask&vis
            dz=abs(q[common]-z[common])
            metrics.append([iou(mask,vis),float((dz>1).sum()/max(1,len(dz))),float(np.minimum(dz,2).sum()/max(1,len(dz)))])
        quality=np.array(metrics)
        cover=quality[:,0]
        g=abs(self.lo[2]-p[:,2].min());h=abs(self.hi[2]-p[:,2].max())
        score=cover.mean()*.64+cover.min()*.18+cover[-1]*.07-.13*quality[:,1].mean()-.035*quality[:,2].mean()
        score-=.004*min(h,5)+.024*min(g,3)
        return dict(score=round(float(score),7),iou_mean=round(float(cover.mean()),6),worst=round(float(cover.min()),6),
            top=round(float(cover[-1]),6),depth_gt1=round(float(quality[:,1].mean()),6),
            floor_m=round(float(g),4),peak_m=round(float(h),4),triangles=len(t))

def contribution(m):
    p,t=m;w=np.zeros(len(t),'f8')
    # Projected contribution includes a silhouette and depth-boundary bonus.
    for a,e in view_set():
        [q],step,_=project([m],a,e,288)
        z,f=raster(q,t,288)
        hit=f>=0
        edge=hit&~binary_erosion(hit)
        weight=1.+edge*7
        for axis in range(2):
            close=np.roll(z,1,axis)
            weight+=((z-close.clip(-5000,5000))>1.25)*1.5
        w+=np.bincount(f[hit],weights=weight[hit],minlength=len(t))*step**2
    return w
def prune(m,budget,weight):
    p,t=m;groups=components(p,t,1e-5)
    if len(groups)<2:return m
    scores=[]
    for g in groups:
        mass=weight[g].sum()
        v=p[t[g]]
        # Do not discard all high and all ground features to pay for sides.
        ext=np.ptp(v.reshape(-1,3),axis=0)
        bonus=float(np.prod(np.sort(ext)[1:]))*.03
        if abs(v[:,:,2].max()-p[:,2].max())<.01:bonus+=4.
        if abs(v[:,:,2].min()-p[:,2].min())<.01:bonus+=1.
        scores.append((mass+bonus)/len(g)**.7)
    chosen=[];total=0
    for j in np.argsort(-np.asarray(scores),kind='stable'):
        g=groups[j]
        if not chosen or total+len(g)<=budget:
            chosen.append(g);total+=len(g)
    return subset(p,t,np.sort(np.concatenate(chosen)))

def candidates(m,budget,label):
    m=prepare(*m)
    if len(m[1])<=budget:
        if len(m[1]):yield label,m
        return
    cost=contribution(m)
    regimes=[(1,'pick'),(1.4,'mild'),(3.5,'reduce'),(0,'all')]
    states=set()
    for ratio,tag in regimes:
        a=m if ratio==0 else prune(m,int(budget*ratio),cost)
        if len(a[1]) in states:continue
        states.add(len(a[1]))
        if len(a[1])<=budget:
            yield label+'_'+tag,a
        else:
            for agg in [5,8]:
                b=decimate(a,budget,agg)
                if 0<len(b[1])<=budget:yield label+'_'+tag+str(agg),b
def extras(current):
    result={}
    for k,m in current.items():
        if k in ('','_Win'):continue
        target={'_Gra':60,'_Gls':88,'_Wat':2}.get(k,48)
        if len(m[1])<=target:
            result[k]=m
            continue
        scorer=Score(m,m,168)
        opts=list(candidates(m,target,'s'))
        _,best=max(opts,key=lambda r:scorer(r[1])['score'])
        result[k]=best
    return result

def load_meshes(cache,k,row,level):
    stem=row['base']+['','_LOD1','_LOD2'][level]
    files={}
    for n in row['final']:
        if not n.endswith('.fbx') or not n.startswith(stem):continue
        role=n[len(stem):-4]
        if 'LOD' in role:continue
        files[role]=mesh(cache/k/(n+'.npz'))
    return files
def store(p,d,choices):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.with_suffix('.json').write_text(json.dumps(d,indent=1)+'\n')
    arrays={}
    for n,(v,t) in choices.items():
        arrays['p'+n]=v;arrays['t'+n]=t
    np.savez(p.with_suffix('.npz'),**arrays)

def choose(cache,alt,k,row,output):
    cur=load_meshes(cache,k,row,2)
    mid=load_meshes(cache,k,row,1)
    ref,full=combine(mid.values()),combine(cur.values())
    score=Score(ref,full)
    before=score(full)
    budget=500
    special=extras(cur) if len(full[1])>budget else {k:v for k,v in cur.items() if k not in ('','_Win')}
    body=budget-sum(len(x[1]) for x in special.values())
    trials={};best=cur;top=before['score'];label='current'
    if len(full[1])>budget:
        best=None;top=-1
        variants={'source':cur['']}
        if '_Win' in cur:
            v=prune_backings(cur[''],cur['_Win'])
            if 4<len(v[1])<len(cur[''][1]):variants['backing']=v
        historic=mesh(alt/(k+'.npz'))
        variants['historic']=historic
        tested=set()
        for key,v in variants.items():
            for name,m in candidates(v,body,key):
                if not len(m[1]):continue
                # Explicitly guard numerical failures and spurious large excursions.
                if not np.all(np.isfinite(m[0])):continue
                if (np.ptp(m[0],axis=0)>np.ptp(full[0],axis=0)*1.25+1.).any():continue
                variant={'':m,**special}
                group=combine(variant.values())
                r=score(group)
                # Use the existing layout if two projections are otherwise equivalent.
                rank=r['score']-(.0015 if key=='historic' else 0)
                trials[name]=r
                if rank>top:
                    top=rank;best=variant;label=name
    if best is None:raise ValueError((k,'no trial'))
    after=score(combine(best.values())) if label!='current' else before
    assert after['triangles']<=500
    row=dict(source=before,selected=label,after=after,candidates=trials,
          layers={r:len(m[1]) for r,m in best.items()},original_layers={r:len(m[1]) for r,m in cur.items()})
    store(output/k,row,best)
    return label,before,after
def main(cache,alt,index,output,pattern):
    rows=json.loads(index.read_text())
    for k,row in rows.items():
        if not re.search(pattern,k):continue
        if (output/(k+'.npz')).exists():continue
        try:
            label,b,a=choose(cache,alt,k,row,output)
            print(k,label,b['triangles'],a['triangles'],b['worst'],a['worst'],b['iou_mean'],a['iou_mean'],flush=True)
        except Exception:
            import traceback
            traceback.print_exc()
            print('FAIL',k,flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:5]),sys.argv[5])
