"""Extra LOD2 candidates constrained by actual roof, ground, opaque surfaces and live-window areas."""
from solver import *
from arch_fit import Inspector
from shapes import clean
from rays import Mesh,points,samples4
from trim import check_points
from window_match import support
import traceback
def exterior(m,N=480):
    p,t=m
    x=np.zeros(len(t));w=np.zeros_like(x);y=np.zeros_like(x);u=np.zeros_like(x)
    for el in [-12,6,25,55,90,-90]:
        for az in range(0,360 if abs(el)<90 else 1,30):
            [q],r,o=project([m],az,el,N)
            z,f=raster(q,t,N)
            hit=f>=0
            if abs(el)<90:
                edge=hit&~binary_erosion(hit)
                x+=np.bincount(f[hit],minlength=len(t))*r*r
                w+=np.bincount(f[edge],minlength=len(t))*r*r
            elif el>0:
                y+=np.bincount(f[hit],minlength=len(t))*r*r
            else:u+=np.bincount(f[hit],minlength=len(t))*r*r
    return x,w,y,u
def impacts(m,win):
    weights=np.zeros(len(m[1]))
    if win is not None:
        q,n,a=points(win,check_points())
        hits,dist,_=Mesh(*m).closest(q,n,cutoff=2.,angle=.7)
        valid=hits>=0
        weights=np.bincount(hits[valid],weights=a[valid],minlength=len(m[1]))
    return weights
def evaluate():
    pass
class Foot:
    def __init__(self,mid,ref,N=384):
        qs,self.scale,self.origin=project([mid,ref],0,90,N)
        self.frame=axes(0,90);self.N=N
        self.top,self.floor=self.probe(qs[0],mid[1])
        self.cost0=self.eval(*self.probe(qs[1],ref[1]))
        self.area=(self.top>2.).sum()*self.scale**2
    def probe(self,q,t):
        return raster(q,t,self.N)[0],-raster(q*[1,1,-1],t,self.N)[0]
    def eval(self,top,floor):
        a=(self.top>2.);b=top>2.
        on=a&b
        delta=abs(top[on]-self.top[on])
        contact=np.isfinite(self.floor)&np.isfinite(floor)
        d=abs(floor[contact]-self.floor[contact])
        return np.array([np.sum(delta>1.),np.sum(a^b),np.sum(d>.05),np.sum(np.minimum(delta,1.)),np.sum(d>.5)],float)*(self.scale**2)
    def test(self,m):
        p,t=m
        q=p@self.frame
        q[:,:2]=(q[:,:2]-self.origin)/self.scale
        return self.eval(*self.probe(q,t))
def reduce_alt(m,cap,clk,wt,locks):
    p,t=m
    if len(t)<=cap:return m
    raw=np.ascontiguousarray(t.ravel(),'u4');idx=np.empty_like(raw)
    attr=np.ascontiguousarray(clk,'f4');wts=np.asarray(wt,'f4')
    size=mo.simplify_with_attributes(idx,raw,np.ascontiguousarray(p,'f4'),attr,wts,vertex_lock=locks.astype('u1'),
            target_index_count=cap*3,target_error=1.,options=8,vertex_attributes_stride=attr.strides[0],vertex_positions_stride=12)
    if size:return prepare(p,idx[:size].reshape(-1,3).astype('i4'))
def alt(m,w,cap):
    p,t=m;n=Mesh(*m)
    power=impacts(m,w)
    window=np.zeros(len(p));np.maximum.at(window,t.ravel(),np.repeat(power,3))
    lower=abs(p[:,2]-p[:,2].min())<.01;upper=abs(p[:,2]-p[:,2].max())<.01
    peaks=np.zeros(len(p),bool)
    for ax in (np.argmin(p,0),np.argmax(p,0)):peaks[ax]=True
    nn=np.zeros_like(p)
    for i in range(3):np.add.at(nn,t[:,i],n.n*n.area[:,None]**.3)
    nn/=np.linalg.norm(nn,axis=1,keepdims=True).clip(1e-9)
    raw=np.c_[window>0,nn,abs(nn[:,2])>.7,lower,upper,p[:,2]/np.ptp(p[:,2])]
    for flag,coef in enumerate([[1.,.005,.3,.1],[.08,0,.01,.01],[.5,.08,.09,.04],[0.,0.,0.,0.]]):
        a,b,c,d=coef
        locks=[peaks|upper,peaks,peaks|(window>0),peaks]
        yield 'm'+str(flag),reduce_alt(m,cap,raw,[a,b,b,b,c,d,d,0.],locks[flag])
    for q in [0.5,16.]:
        yield 'q'+str(q),vtk_reduce(m,cap,q)
def school(R,k,r,dest,cap=500,other=()):
    mid=load_meshes(R/'cache',k,r,1);cur,m=clean(R,k,r)
    sc=Inspector(cur,mid,182);plan=Foot(sc.ref,sc.cur,416)
    diag=topology(*cur['']);a0=max(100,plan.area)
    pool=[];seen=set()
    def add(label,obj):
        if not obj:return
        v,t=prepare(*obj)
        if not len(t) or len(t)>cap or not np.isfinite(v).all():return
        if (v.max(0)>m[0].max(0)+.06).any() or (v.min(0)<m[0].min(0)-.06).any():return
        key=(np.round(v,5).tobytes(),t.tobytes())
        if key in seen:return
        seen.add(key)
        g=(v,t); stats=sc.test(g);topo=topology(v,t)
        pp=plan.test(combine([g,*sc.att]))
        delta=pp-plan.cost0
        loss=np.maximum(delta,0)@np.array([.19,.32,.006,.02,.04])/a0
        loss+=np.sum(np.maximum(delta[:2],0)**.5)*.001
        loss+=max(0,sc.old['worst']-stats['mid']['worst']-.003)*.19
        loss+=max(0,.98-stats['old_far']['worst'])*.045
        loss+=max(0.,abs(g[0][:,2].max()-sc.upper)-.025)*.025
        loss+=max(0.,abs(g[0][:,2].min()-sc.lower)-.001)*.2
        damage=np.maximum(np.array(list(topo.values()))-np.array(list(diag.values())),0)
        loss+=damage@np.array([.000012,.001,.004,.002,.04])
        if sc.win:
            q=np.array(stats['win_delta'])
            loss+=np.sqrt(q)@np.array([.009,.0015,.018,.02])
            loss+=stats['win_pair']['lost']*.34
        s=stats['value']-loss
        rec=dict(algorithm=label,metrics=stats,profile_change=delta.round(4).tolist(),score=s,topology=topo)
        pool.append((s,g,rec))
    for f in ['arch','alternatives','choice','refined']+list(other):
        z=Path(f)/(k+'.npz')
        if z.exists():add(f,mesh(z))
    v,t=m
    x,w,y,b=exterior(m);H=impacts(m,sc.win)
    weight=x+w*8+y*70+b*.65+H*700
    variants={'s':m}
    for lab,mask in [('outside',(x+y+b+H)>0),('upper',(x+y+H)>0)]:
        variants[lab]=subset(*m,mask)
        ids=mask.copy()
        for G in components(v,t,1e-4):
            if ids[G].sum()>0:ids[G]=True
        variants[lab+'C']=subset(v,t,ids)
    keep=np.ones(len(t),bool)
    for G in components(v,t,1e-4):
        if len(G)<=6 and H[G].sum()<.0001 and y[G].sum()<=.1 and x[G].sum()<.06:keep[G]=False
    variants['clean']=subset(v,t,keep)
    for f in (1.,1.12,1.35,1.75,2.3,3.6):
        if len(t)<cap*f:continue
        variants['p'+str(f)]=prune(m,int(cap*f),weight)
    for i,mult in enumerate([0,8,120]):
        val=x+3*w+mult*y+H*130+b*mult/10
        variants['cut'+str(i)]=prune(m,cap,val)
    done=set()
    for a,q in variants.items():
        digest=(q[0].tobytes(),q[1].tobytes())
        if digest in done:continue
        done.add(digest)
        if len(q[1])<=cap:add(a,q)
        else:
            for label,cand in alt(q,sc.win,cap):add(a+'/'+label,cand)
    pool.sort(key=lambda x:-x[0])
    s,(v,t),r=pool[0];z=r['metrics']
    save(dest/(k+'.json'),dict(prior=plan.cost0.tolist(),tried=[x[-1] for x in pool]))
    np.savez(dest/(k+'.npz'),p=v,t=t)
    print(k,len(t),r['algorithm'],*[round(q,1) for q in r['profile_change'][:3]],z['mid']['worst'],z.get('win_delta',[]),z.get('win_pair',{}).get('lost',0),
         (np.array(list(r['topology'].values()))-np.array(list(diag.values())))[:3].tolist(),flush=True)
def main(R,out,rx):
    for k,r in j(R/'index.json').items():
        if not re.search(rx,k) or not (Path('arch')/(k+'.npz')).exists() or (out/(k+'.npz')).exists():continue
        try:school(R,k,r,out)
        except Exception:traceback.print_exc()
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),sys.argv[3])
