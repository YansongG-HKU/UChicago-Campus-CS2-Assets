"""Component-aware compact envelope fitting, checked against every middle tier."""
from mesh_choice import *
import vtkmodules.vtkCommonCore as core
from vtkmodules.vtkCommonDataModel import vtkPolyData,vtkCellArray
from vtkmodules.vtkFiltersCore import vtkQuadricDecimation
from vtkmodules.util.numpy_support import numpy_to_vtk,numpy_to_vtkIdTypeArray,vtk_to_numpy
def vtk_reduce(m,B,weight=1):
    p,t=m
    if B>=len(t):return m
    points=core.vtkPoints()
    points.SetData(numpy_to_vtk(np.ascontiguousarray(p,dtype='f8'),deep=1))
    tris=vtkCellArray()
    offset=np.arange(len(t)+1,dtype='i8')*3
    tris.SetData(numpy_to_vtkIdTypeArray(offset,deep=1),numpy_to_vtkIdTypeArray(np.ascontiguousarray(t,dtype='i8').ravel(),deep=1))
    poly=vtkPolyData()
    poly.SetPoints(points);poly.SetPolys(tris)
    cmd=vtkQuadricDecimation()
    cmd.SetInputData(poly)
    if hasattr(cmd,'SetBoundaryWeightFactor'):cmd.SetBoundaryWeightFactor(weight)
    cmd.SetTargetReduction(1.-B/len(t))
    cmd.Update()
    result=cmd.GetOutput()
    if result.GetNumberOfCells()==0:return p[:0],t[:0]
    v=vtk_to_numpy(result.GetPoints().GetData()).astype('f8')
    f=vtk_to_numpy(result.GetPolys().GetConnectivityArray()).astype('i4').reshape(-1,3)
    if not np.isfinite(v).all():return p[:0],t[:0]
    return prepare(v,f)

def choose_group(m,sel,count,algo='vtk'):
    x=subset(*m,sel)
    if len(sel)<=count:return x
    if algo=='vtk':return vtk_reduce(x,count)
    return decimate(x,count)

def order(m):
    v,t=m
    mass=contribution(m)
    groups=components(v,t,1e-5)
    result=[]
    for g in groups:
        x=v[t[g]].reshape(-1,3)
        w=mass[g].sum()
        span=np.ptp(x,axis=0)
        footprint=np.prod(np.sort(span)[1:])
        score=w+.055*footprint
        if abs(x[:,2].max()-v[:,2].max())<.005:score+=5+min(300,footprint*.36)
        if abs(x[:,2].min()-v[:,2].min())<.005:score+=min(100,footprint*.20)
        result.append((g,score))
    return sorted(result,key=lambda a:-a[1]/len(a[0])**.52)

def groups_test(m,budget):
    ordered=order(m)
    p,t=m
    cache={}
    for base in [1.3,2.5,6,20]:
        pick=[];size=0
        for g,weight in ordered:
            if not pick or (size+len(g)<=budget*base and weight>1):
                pick.append(g);size+=len(g)
        if not size or size in cache:continue
        cache[size]=True
        groups=np.sort(np.concatenate(pick))
        if len(groups)<=budget:
            yield 'group'+str(base),subset(p,t,groups)
            continue
        for algo in ('vtk','fast'):
            opt=choose_group(m,groups,budget,algo)
            if len(opt[1])<=budget and len(opt[1])>0:yield 'whole_'+algo+str(base),opt
    # Give large components a protected share. Prune low-contribution decorative pieces as units.
    for strength in (.35,.6,.82,1.0):
        for algo in ['vtk','fast']:
            options=[];total=0
            for j,(g,importance) in enumerate(ordered):
                if importance<.1:continue
                if len(g)<26:
                    target=len(g)
                else:
                    share=importance**strength/sum(w**strength for h,w in ordered if len(h)>=26)
                    target=max(12,int(budget*share*.84))
                if total>=budget:break
                test=choose_group(m,g,min(target,budget-total),algo) if len(g)>=26 else subset(p,t,g)
                if len(test[1])+total>budget or not len(test[1]):continue
                if (test[0].max(0)>p.max(0)+.01).any() or (test[0].min(0)<p.min(0)-.01).any():continue
                options.append(test);total+=len(test[1])
            if total:yield 'parts_'+algo+str(strength),combine(options)

def review(cache,index,prev,out,k):
    row=index[k];cur=load_meshes(cache,k,row,2);mid=load_meshes(cache,k,row,1)
    full=combine(cur.values());ref=combine(mid.values())
    score=Score(ref,full);source=score(full)
    file=prev/(k+'.json')
    baseline=json.loads(file.read_text()) if file.is_file() else {}
    spec=extras(cur)
    if k.endswith('RegensteinLibrary'):spec={'_Gls':cur['_Gls']}
    B=500-sum(len(t) for v,t in spec.values())
    trials={};winner=-10;best=None;label=None
    def register(name,trial):
        nonlocal winner,best,label
        if not len(trial[''][1]):return
        m=combine(trial.values())
        if len(m[1])>500 or not np.isfinite(m[0]).all():return
        if (m[0].min(0)<full[0].min(0)-.10).any() or (m[0].max(0)>full[0].max(0)+.10).any():return
        r=score(m)
        trials[name]=r
        cost=r['score']-.004*max(0,r['peak_m']-source['peak_m'])-.07*max(0,r['floor_m']-source['floor_m'])
        if cost>winner:
            best=trial;winner=cost;label=name
    if baseline:
        payload=np.load(file.with_suffix('.npz'))
        register(baseline['selected'],{name:(payload['p'+name],payload['t'+name]) for name in baseline['layers']})
    m=prepare(*cur[''])
    if '_Win' in cur:m=prune_backings(m,cur['_Win'])
    if len(m[1])>B:
        for name,test in groups_test(m,B):register(name,{'':test,**spec})
    if not best:raise ValueError(k)
    res=trials[label]
    record=dict(source=source,selected=label,after=res,candidates=trials,layers={r:len(m[1]) for r,m in best.items()},original_layers={r:len(m[1]) for r,m in cur.items()})
    store(out/k,record,best)
    print(k,label,*[res[t] for t in ['triangles','iou_mean','worst','depth_gt1','floor_m','peak_m']],flush=True)
def main(cache,index,prev,out,regex):
    d=json.loads(index.read_text())
    for k in sorted(d):
        if not re.search(regex,k):continue
        base=prev/(k+'.json')
        if base.is_file():
            q=json.loads(base.read_text());s,b=q['source'],q['after']
            if q['selected']=='current':continue
            if not (b['iou_mean']<s['iou_mean']-.0003 or b['worst']<s['worst']-.001 or b['floor_m']>s['floor_m']+.005 or b['peak_m']>s['peak_m']+.01 or b['depth_gt1']>s['depth_gt1']+.002 or 'historic' in q['selected']):continue
        try:review(cache,d,prev,out,k)
        except Exception:
            import traceback
            traceback.print_exc()
if __name__=='__main__':main(*map(Path,sys.argv[1:5]),sys.argv[5])
