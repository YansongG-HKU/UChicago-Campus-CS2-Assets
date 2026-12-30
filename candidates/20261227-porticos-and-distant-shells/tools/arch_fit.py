"""LOD2 candidate search. Partition disconnected details; assign budget by actual views, windows and support."""
from pathlib import Path
import itertools,json,traceback,sys,re,os
import numpy as np
from mesh_choice import *
from fit_mass import vtk_reduce,groups_test
from review import j,save
from rays import Mesh,points,samples4
from window_match import support,views
from scipy.ndimage import binary_erosion

def mass_by_windows(m,window):
    mass=np.zeros(len(m[1]))
    if window is not None:
        p,n,a=points(window,samples4())
        ids,d,w=Mesh(*m).closest(p,n,cutoff=1.,angle=.75)
        ok=ids>=0
        mass=np.bincount(ids[ok],weights=a[ok],minlength=len(m[1]))
    return mass

def table(m,window,limit):
    power=contribution(m);backing=mass_by_windows(m,window)
    p,t=m
    groups=components(p,t)
    cells=[]
    for g in groups:
        v,f=subset(p,t,g)
        lo,hi=v.min(0),v.max(0)
        area=np.prod(np.sort(hi-lo)[1:])
        visible=power[g].sum()
        peak=abs(hi[2]-p[:,2].max())<.01
        floor=abs(lo[2]-p[:,2].min())<.01
        # Allocate enough importance to silhouette fins, local floor supports, and
        # previously visible window planes even when they have small projected area.
        value=visible+.08*area+(.2 if peak else 0)*area+12*peak+(.04*area+1)*floor
        val=backing[g].sum()
        choices=[(0,0.,None)]
        if len(f)<=limit:choices.append((len(f),1.,(v,f)))
        if len(f)>=16:
            tried=set()
            for x in [.85,.67,.50,.35,.25,.15,.09,.05]:
                n=min(limit,int(len(f)*x))
                if n<10 or n in tried:continue
                tried.add(n)
                if n>=len(f):continue
                V,F=vtk_reduce((v,f),n,5.)
                if not len(F) or len(F)>limit:continue
                l,h=V.min(0),V.max(0)
                if np.any(h-hi>.03) or np.any(lo-l>.03):continue
                # Fractional loss estimates are local. Compare the entire candidate
                # against references below using rendered depth and window probes.
                change=np.abs(np.r_[hi-h,lo-l]).max()
                r=len(F)/len(f)
                if change>max(.7,np.linalg.norm(hi-lo)*.08):continue
                if peak and hi[2]-h[2]>.025 or floor and l[2]-lo[2]>.025:continue
                quality=max(.25,1.-(1.-r)**2*.20-.5*min(1.,change))
                choices.append((len(F),quality,(V,F)))
        cells.append((value,val,choices))
    return cells

def resolve(cells,limit,wscale,e):
    # Discrete multiple-choice knapsack on full components / reduced components / omissions.
    score=np.zeros(limit+1)
    picks=[]
    for vis,back,opts in cells:
        next=score.copy()
        winner=np.zeros(len(next),dtype='i4')
        for i,(cost,q,mesh) in enumerate(opts[1:],1):
            s=score[:-cost]+(vis+wscale*back)*q**e
            better=(s>next[cost:]+1e-9)
            next[cost:][better]=s[better]
            winner[cost:][better]=i
        picks.append(winner)
        score=next
    remaining=limit;geos=[]
    for (_,_,opts),win in zip(cells[::-1],picks[::-1]):
        c,q,m=opts[win[remaining]]
        if m:geos.append(m)
        remaining-=c
    return combine(geos[::-1]) if geos else None
class Inspector:
    def __init__(self,cur,mid,N=232):
        self.ref=combine(mid.values());self.cur=combine(cur.values())
        self.att=[v for name,v in cur.items() if name]
        self.body=Mesh(*cur[''])
        self.win=None if '_Win' not in cur else Mesh(*cur['_Win'])
        self.rank=Score(self.ref,self.cur,N=N)
        self.hist=Score(self.cur,self.ref,N=N)
        self.old=self.rank(self.cur)
        self.upper=self.cur[0][:,2].max();self.lower=self.cur[0][:,2].min()
        self.prev=support(self.win,self.body) if self.win else {}
    def test(self,m,assess=True):
        group=combine([m,*self.att])
        r=self.rank(group)
        original=self.hist(group)
        above=max(0.,r['peak_m']-self.old['peak_m'])
        below=max(0.,r['floor_m']-self.old['floor_m'])
        s=r['score']+.6*original['score']-.029*above-.13*below
        stats=dict(mid=r,old_far=original)
        if self.win and assess:
            q=Mesh(*m)
            sup=support(self.win,q)
            measures=['no_match_m2','deeper_than_20cm_m2','coplanar_within_1mm_m2','behind_by_1cm_m2']
            delta=np.maximum([sup[n]-self.prev[n] for n in measures],0)
            share=delta/max(self.prev['total_m2'],1)
            vis=views([(self.body,self.win),(q,self.win)],216)[0]
            impact=share@np.array([.18,.043,.28,.31])+.18*vis['lost']+.07*vis['gained']
            s-=impact
            stats.update(win_delta=delta.round(4).tolist(),win_pair=vis)
        stats['value']=round(float(s),8)
        return stats

def run(root,K,row,narrow,out,limit=500):
    target=out/K
    cache=root/'cache'
    cur=load_meshes(cache,K,row,2)
    mid=load_meshes(cache,K,row,1)
    raw=cur['']
    keep=np.ones(len(raw[1]),bool);keep[narrow['discarded']]=False
    source=prepare(*subset(*raw,keep))
    score=Inspector(cur,mid,180)
    variants={}
    lo=score.cur[0].min(0);hi=score.cur[0].max(0)
    def register(label,obj):
        if not obj:return
        v,t=obj
        if not len(t) or len(t)>limit:return
        v,t=prepare(v,t)
        if not len(t) or not np.isfinite(v).all():return
        if (v.min(0)<lo-.075).any() or (v.max(0)>hi+.075).any():return
        key=(len(t),np.round(np.sort(v,axis=0),4).tobytes())
        if key in variants:return
        result=score.test((v,t))
        variants[key]=(label,(v,t),result)
    cells=table(source,score.win,limit)
    for e in [0.32,1.,3.]:
        for w in ([0.,30.,400.,20000.] if score.win else [0.]):
            register('parts%g_w%g'%(e,w),resolve(cells,limit,w,e))
    for label,variant in groups_test(source,limit):register(label,variant)
    for label in ('choice','refined'):
        f=Path(label)/(K+'.npz')
        if not f.exists():continue
        with np.load(f) as h:register(label,(h['p'],h['t']))
    for label in ['medium','smooth','edge']:
        strength={'medium':2.,'smooth':.1,'edge':55}[label]
        register(label,vtk_reduce(source,limit,strength))
    for label in ('fast','rough'):
        register(label,decimate(source,limit,5 if label=='fast' else 9))
    ordered=sorted(variants.values(),key=lambda a:-a[2]['value'])
    if not ordered:raise ValueError(K)
    best,geo,info=ordered[0]
    meta=dict(method=best,original=score.old,original_support=score.prev,selected=info,
        candidates={n:v for n,m,v in ordered},diags=topology(*geo))
    save(target.with_suffix('.json'),meta)
    np.savez(target.with_suffix('.npz'),p=geo[0],t=geo[1])
    print(K,best,len(geo[1]),*[info['mid'][z] for z in ('iou_mean','worst','floor_m','peak_m')],info['old_far']['worst'],info.get('win_delta',[]),info.get('win_pair',{}).get('lost',0),flush=True)
def main(root,nar,out,regex):
    index=j(root/'index.json')
    for k,row in sorted(index.items()):
        data=nar/(k+'.json')
        if not data.is_file() or not re.search(regex,k):continue
        r=j(data)
        if r['remaining']<=500 or (out/(k+'.npz')).is_file():continue
        try:run(root,k,row,r,out)
        except Exception:traceback.print_exc()
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),sys.argv[4])
