"""Second-pass geometry candidates. Retain silhouette, facade anchors and edge incidence."""
import meshoptimizer as mo
from meshoptimizer._loader import lib
import ctypes as ct
# The 0.2.30a0 Python package omits this signature in its loader.
P,U,F,S=ct.POINTER,ct.c_uint,ct.c_float,ct.c_size_t
lib.meshopt_simplifyWithAttributes.argtypes=[P(U),P(U),S,P(F),S,S,P(F),S,P(F),S,P(ct.c_ubyte),S,F,U,P(F)]
lib.meshopt_simplifyWithAttributes.restype=S
import numpy as np,itertools,sys,re,json,traceback
from pathlib import Path
from arch_fit import Inspector,mass_by_windows
from fit_mass import *
from rays import Mesh
from review import j,save
from vtkmodules.vtkFiltersCore import vtkDecimatePro

def decpro(m,count,feature=28):
    p,t=m
    if count>=len(t):return m
    points=core.vtkPoints()
    points.SetData(numpy_to_vtk(np.ascontiguousarray(p,'f8'),deep=1))
    tris=vtkCellArray()
    tris.SetData(numpy_to_vtkIdTypeArray(np.arange(len(t)+1,dtype='i8')*3,deep=1),numpy_to_vtkIdTypeArray(t.astype('i8').ravel(),deep=1))
    poly=vtkPolyData()
    poly.SetPoints(points);poly.SetPolys(tris)
    filt=vtkDecimatePro()
    filt.SetInputData(poly);filt.SetTargetReduction(1.-count/len(t))
    filt.SetFeatureAngle(feature);filt.PreserveTopologyOn();filt.SplittingOff()
    filt.BoundaryVertexDeletionOn();filt.Update()
    geo=filt.GetOutput()
    if not geo.GetNumberOfCells():return None
    v=vtk_to_numpy(geo.GetPoints().GetData()).astype('f8')
    f=vtk_to_numpy(geo.GetPolys().GetConnectivityArray()).astype('i4').reshape(-1,3)
    return prepare(v,f)
def reduce_mo(m,count,win,opts,weight,lockmode):
    p,t=m
    if len(t)<=count:return m
    shape=Mesh(p,t)
    faces=mass_by_windows(m,win)
    window=np.zeros(len(p))
    np.maximum.at(window,t.ravel(),np.repeat((faces>1e-7).astype(float),3))
    start=p.min(0);end=p.max(0)
    upper=abs(p[:,2]-end[2])<.0001
    lower=abs(p[:,2]-start[2])<.0001
    peaks=np.zeros(len(p),bool)
    for coords in (np.argmin(p,0),np.argmax(p,0)):peaks[coords]=True
    locks=[peaks,peaks|(window>0),peaks|upper,peaks|(window>0)|upper|lower,np.zeros_like(upper)][lockmode]
    normals=np.zeros_like(p)
    for i in range(3):
        np.add.at(normals,t[:,i],shape.n)
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1.e-10)
    attr=np.ascontiguousarray(np.c_[window,normals,lower,upper],'f4')
    weights=np.array([weight,*([weight*.06]*3),weight*.4,weight*.35],'f4')
    old=np.ascontiguousarray(t.ravel(),'u4')
    buf=np.empty_like(old)
    got=mo.simplify_with_attributes(buf,old,np.ascontiguousarray(p,'f4'),attr,weights,vertex_lock=locks.astype('u1'),
                    target_index_count=count*3,target_error=1.,options=opts,vertex_attributes_stride=attr.strides[0],vertex_positions_stride=12)
    if not got:return None
    return prepare(p,buf[:got].reshape(-1,3).astype('i4'))

def variations(m,count,win):
    for opts,lock in [(0,1),(0,0),(0,3),(8,1),(8,0),(8,2),(8,4)]:
        for strength in (0.,.01,.25):
            z=reduce_mo(m,count,win,opts,strength,lock)
            if z and len(z[1])<=count:yield 'opt%d_%d_%g'%(opts,lock,strength),z
    for a in (15,42,80):
        z=decpro(m,count,a)
        if z and len(z[1])<=count:yield 'pro%d'%a,z

def viable(z,old,original):
    damage=np.maximum(np.array(list(z.values()))-np.array(list(old.values())),0)
    return float(damage@[.00012,.001,.002,.005,.025])
def run(root,k,r,narrow,out,cut=500):
    cache=root/'cache';mid=load_meshes(cache,k,r,1);cur=load_meshes(cache,k,r,2)
    quality=Inspector(cur,mid,208)
    raw=cur[''];base_diag=topology(*raw)
    keep=np.ones(len(raw[1]),bool);keep[narrow['discarded']]=False
    form=prepare(*subset(*raw,keep))
    options=[];seen=set()
    def check(n,geometry):
        if not geometry:return
        p,t=geometry
        if not 0<len(t)<=cut:return
        key=(np.sort(p,0).round(5).tobytes(),len(t),np.sort(t,0).tobytes())
        if key in seen:return
        seen.add(key)
        stats=quality.test(geometry)
        diag=topology(p,t)
        penalty=viable(diag,base_diag,quality)
        delta=np.array(stats.get('win_delta',[0.]*4))
        if quality.win:
            ratio=delta/max(quality.prev['total_m2'],1.)
            penalty+=float(ratio@[.12,.08,.35,.3])+.035*min(1.,np.sqrt(sum(ratio)))
            penalty+=.10*stats['win_pair']['lost']
        penalty+=.20*max(0.,.98-stats['old_far']['worst'])
        if stats['mid']['floor_m']>quality.old['floor_m']+.001:penalty+=.018
        if stats['mid']['peak_m']>quality.old['peak_m']+.01:penalty+=.004
        score=stats['value']-penalty
        options.append((score,n,geometry,stats,diag))
    for f in ('arch','choice','refined'):
        source=Path(f)/(k+'.npz')
        if source.exists():check(f,mesh(source))
    for n,z in variations(form,cut,quality.win):check(n,z)
    if len(components(*form))>2:
        visible=contribution(form)
        win=mass_by_windows(form,quality.win)
        for a,b in [(1.,40.),(1.3,0.),(1.6,300.),(2.6,80.)]:
            part=prune(form,int(cut*a),visible+win*b)
            if len(part[1])<=cut:check('prune%g'%a,part)
            elif len(part[1])<len(form[1]):
                for lock in [0,1]:
                    check('pc%g_%d'%(a,lock),reduce_mo(part,cut,quality.win,8,.01,lock))
    options.sort(key=lambda item:-item[0])
    if not len(options):raise ValueError(k)
    best,n,(p,t),stats,diag=options[0]
    dest=out/k
    data=dict(source=base_diag,selected=n,results=stats,diags=diag,
        tried={label:dict(rank=score,diagnostics=z,measures=qs) for score,label,geo,qs,z in options})
    save(dest.with_suffix('.json'),data)
    np.savez(dest.with_suffix('.npz'),p=p,t=t)
    print(k,n,len(t),stats['old_far']['worst'],*[stats['mid'][x] for x in ('worst','floor_m','peak_m')],stats.get('win_delta',[]),stats.get('win_pair',{}).get('lost',0),
        (np.array(list(diag.values()))-np.array(list(base_diag.values())))[:3].tolist(),flush=True)
def main(root,out,regex,limit=500):
    ix=j(root/'index.json')
    for k,r in sorted(ix.items()):
        if not re.search(regex,k) or (out/(k+'.npz')).exists() or not (Path('arch')/(k+'.npz')).exists():continue
        try:run(root,k,r,j(Path('narrow')/(k+'.json')),out,int(limit))
        except Exception:traceback.print_exc()
if __name__=='__main__':main(Path(sys.argv[1]),Path(sys.argv[2]),*sys.argv[3:])
