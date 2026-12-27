"""Joint LOD rounding guard for window and ground layers. No geometry changes.
FP16 is a robustness simulation, not a statement about the editor's internal format.
Only export if both full and half precision have no area loss, inversion or overlap."""
from pathlib import Path
from guard8 import *
from layer_survey import fields
import ctypes as ct
import shapely as sh
import re,traceback,os

def pairs(q,t,counts,max_step):
    rows=[]
    base=0
    for n in counts:
        f=q[t[base:base+n]]
        a=f.min(1)-max_step;b=f.max(1)+max_step
        geom=sh.box(a[:,0],a[:,1],b[:,0],b[:,1])
        i,j=sh.STRtree(geom).query(geom)
        h=i<j;rows.append(np.stack([i[h],j[h]],1)+base)
        base+=n
    return np.ascontiguousarray(np.vstack(rows),dtype='i4')

def candidates(q,win,radius=2,bound=.0012):
    V=q.astype('f2').view('u2').astype('i4')
    # The unchanged point is always candidate zero. Test adjacent stored
    # coordinates and, when useful, their closest stable float32 interiors.
    dx,dy=np.mgrid[-radius:radius+1,-radius:radius+1]
    step=np.array(sorted(zip(dx.ravel(),dy.ravel()),key=lambda xy:(xy[0]**2+xy[1]**2,*xy)),'i4')
    v=(V[:,None,:]+step[None]).clip(0,15360).astype('u2').view('f2').astype('f8')
    rr=np.maximum(abs(step[:,0]),abs(step[:,1]))
    dx=np.sign(q[:,None]-v)
    toward=np.nextafter(v.astype('f2'),dx.astype('f2')*np.float16(2.))
    near=v+np.minimum(abs(toward.astype('f8')-v)*.478,abs(q[:,None]-v))*dx
    near=near.astype('f4').astype('f8')
    near[:,0]=q
    points=np.concatenate([near,v],axis=1)
    halves=np.concatenate([v,v],axis=1)
    keep=(np.max(abs(halves-q[:,None]),axis=2)<=bound)&(points.min(2)>.00001)&(points.max(2)<.99999)
    keep[:,len(step)]=False
    if win:
        room=np.floor(q[:,None,:]*5)
        keep&=(np.floor(points*5)==room).all(2)&(np.floor(halves*5)==room).all(2)
    keep[:,0]=True
    assert np.array_equal(points[keep].astype('f2'),halves[keep])
    order=np.r_[0,keep.sum(1).cumsum()].astype('i4')
    given=np.ascontiguousarray(np.column_stack([points[keep],halves[keep]]),'f8')
    size=np.ascontiguousarray(np.broadcast_to(np.tile(rr,2),keep.shape)[keep],'i4')
    return order,given,size

def stitch(Q,win,step):
    # Adjacent triangles may have been inset independently by a few
    # thousandths of a pixel. Move the shared boundary together so a
    # snapped vertex cannot push into a neighbour.
    from scipy.spatial import cKDTree
    a=np.vstack(Q)
    u,inv=np.unique(a.reshape(-1,2),axis=0,return_inverse=True)
    inv=inv.reshape(-1,3)
    links=cKDTree(u).query_pairs(step/4096.,output_type='ndarray')
    cell=np.floor(u*5.)
    if win:links=links[(cell[links[:,0]]==cell[links[:,1]]).all(1)]
    par=np.arange(len(u))
    def find(x):
        while par[x]!=x:
            par[x]=par[par[x]]
            x=par[x]
        return x
    for x,y in links:
        r,s=find(x),find(y)
        if r!=s:par[max(r,s)]=min(r,s)
    ids=np.array([find(k)for k in range(len(par))])
    n=np.bincount(ids,minlength=len(par))
    mean=np.c_[[np.bincount(ids,weights=h,minlength=len(par)) for h in u.T]].T/np.maximum(1,n)[:,None]
    mean=mean.astype('f4').astype('f8')
    oldarea=area2(a)
    for _ in range(8):
        changed=mean[ids[inv]]
        area=area2(changed)
        wrong=(area*np.sign(oldarea)<=2.005e-9)
        gap=np.max(abs(u-mean[ids]),axis=1)>step*1.25/4096
        if not wrong.any() and not gap.any():break
        badid=np.r_[ids[inv[wrong]].ravel(),ids[gap]]
        v=np.flatnonzero(np.isin(ids,badid))
        ids[v]=v
        mean[v]=u[v]
    assert np.all(np.sign(oldarea)==np.sign(area2(changed)))
    return np.split(changed,np.cumsum(list(map(len,Q)))[:-1])

def choice(Q,win,radius=2,bound=.0012,seed=22):
    orig=np.concatenate(Q)
    step=float(os.environ.get('STITCH','.065'))
    if step>0:Q=stitch(Q,win,step)
    q,inv=np.unique(np.concatenate(Q).reshape(-1,2),axis=0,return_inverse=True)
    t=np.ascontiguousarray(inv.reshape(-1,3),'i4')
    links=pairs(q,t,list(map(len,Q)),bound)
    opt,points,cost=candidates(q,win,radius,bound)
    pick=opt[:-1].copy()
    lib=ct.CDLL(str(Path(__file__).with_name('libuvpair.so')))
    fn=lib.solve
    fn.argtypes=[ct.c_int]*3+[ct.c_void_p]*6+[ct.c_int]*2
    ret=fn(len(q),len(t),len(links),*[a.ctypes.data for a in [t,links,opt,points,cost,pick]],seed,radius)
    v=points[pick,:2]
    delta=np.linalg.norm(q-v,axis=1)
    test=v[t]
    flags=(np.max(abs(orig-test),axis=(1,2))>0)
    assert np.max(abs(orig-test))<bound+1.e-7+step*1.3/4096
    stat=dict(before_bad=int(unsafe(orig).sum()),moved=int((delta>0).sum()),share=len(q),max=float(np.linalg.norm(orig-test,axis=-1).max()),stitch_px=step,
            p95_moved=float(np.percentile(delta[delta>0],95)) if delta.max()>0 else 0.,touched=int(flags.sum()),
            solver_left=int(ret),after_bad=int(unsafe(test).sum()),note='Displacements are in normalized UV units.')
    return stat,np.split(test,np.cumsum(list(map(len,Q)))[:-1])

def collect(root,k,names):
    q=[]
    for n in names:
        with np.load(root/'cache'/k/(n+'.npz'))as m:q.append(m['uv'].astype('f8'))
    return q
def trial(root,out,k,role,names,rad=2,bound=.0012,seed=22):
    win=role=='Win'
    before=collect(root,k,names)
    assert all(x.min()>=0 and x.max()<=1.000001 for x in before)
    stat,after=choice(before,win,rad,bound,seed)
    bad=0;verified=True
    levels={}
    for n,a,b in zip(names,before,after):
        e=fields(b)
        for fmt in ['actual','simulated']:bad+=sum(e[fmt][c]for c in ['small','intersections'])
        for fmt in ['f4','f2']:
            u=b.astype(fmt).astype('f8')
            if not (area2(u)*area2(a)>0).all():verified=False
            if win and not np.array_equal(np.floor(a*5),np.floor(u*5)):verified=False
        e['moved_faces']=int((abs(a-b).max((1,2))>0).sum())
        levels[n]=e
    ok=verified and not (stat['solver_left'] or stat['after_bad'] or bad)
    stat.update(verified=ok,issues=bad,levels=levels,rad=rad,bound=bound,seed=seed)
    if ok:
        dest=out/'plans'/k
        dest.mkdir(exist_ok=True,parents=True)
        np.savez_compressed(dest/(role+'.npz'),**dict(zip(names,after)))
    save(out/'records'/(k+'-'+role+'.json'),stat)
    print('OK'if ok else 'OPEN',k,role,stat['before_bad'],stat['after_bad'],stat['solver_left'],bad,stat['moved'],round(stat['max']*4096,2),flush=True)
def run(root,out,survey,rx='.',rad=2,bound=.0012,seed=22):
    for k,rows in sorted(j(survey).items()):
        if not re.search(rx,k):continue
        for role in ['Win','Gra']:
            names=sorted(n for n in rows if n.endswith('_'+role+'.fbx'))
            if not any(rows[n]['risky'] or rows[n][p]['small']or rows[n][p]['intersections']for n in names for p in ['actual','simulated']):continue
            if (out/'records'/(k+'-'+role+'.json')).exists():continue
            try:trial(root,out,k,role,names,int(rad),float(bound),int(seed))
            except Exception as e:
                print('FAILED',k,role,repr(e),flush=True)
                traceback.print_exc()
if __name__=='__main__':run(*map(Path,sys.argv[1:4]),*sys.argv[4:])
