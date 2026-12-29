"""Same-camera alpha-aware depth, silhouette and local elevation screening."""
from opaque_base import *
from ortho import axes
import ctypes as ct
import tempfile,subprocess
tmp=tempfile.TemporaryDirectory()
dll=P(tmp.name)/'screen.so'
subprocess.run(['g++','-std=c++17','-O3','-fPIC','-shared',P(__file__).with_name('cutout.cpp'),'-o',dll],check=True)
lib=ct.CDLL(str(dll))
lib.cast_cut.restype=None
i,v=ct.c_int,ct.c_void_p
lib.cast_cut.argtypes=[i,i,v,v,v,v,i,i,ct.c_double,i,v,v]
def cast(p,m,N=512,alpha=None,tau=.5,cull=0):
    X=np.ascontiguousarray(p,'f8');T=np.ascontiguousarray(m.t,'i4');Q=np.ascontiguousarray(m.uv,'f8')
    assert T.shape[1]==3 and Q.shape==(len(T),3,2) and X.shape[1]==3 and T.max()<len(X) and T.min()>=0
    Z=np.full((N,N),-np.inf);I=np.full((N,N),-1,'i4')
    A=np.empty((0,0),'u1') if alpha is None else np.ascontiguousarray(alpha,'u1')
    H,W=A.shape
    lib.cast_cut(N,len(T),X.ctypes.data,T.ctypes.data,Q.ctypes.data,A.ctypes.data,W,H,255.*tau,cull,Z.ctypes.data,I.ctypes.data)
    return Z,I
def texture_a(d,k,l):
    path=texture(d,k,l)
    with Image.open(path) as f:
        if 'A'not in f.getbands():return
        q=f.getchannel('A')
        if q.getextrema()[0]==255:return
        return np.array(q)
def scale(t,s):
    if t is None or s==1:return t
    h,w=t.shape
    return np.rint(t.reshape(h//s,s,w//s,s).mean((1,3))).astype('u1')
def diff(a,b,s):
    u=np.isfinite(a);v=np.isfinite(b);c=u&v
    z=abs(b[c]-a[c])
    return dict(iou=round(float(c.sum()/max(1,(u|v).sum())),7),
        hits=[int(u.sum()),int(v.sum())],lost=int((u&~v).sum()),gained=int((v&~u).sum()),
        delta_gt_1m_m2=round(float((z>1.).sum()*s*s),5),p90_abs_m=round(float(np.percentile(z,90)),6) if len(z) else None)
def analyze(root,k,N=480,scales=(1,2,4),el=(0,8,32,90)):
    bodies=[readmesh(root,k,l)for l in range(3)];t=[texture_a(root,k,l)for l in range(3)]
    reduced={s:[scale(a,s)for a in t]for s in scales}
    meshes=[(m.p,m.t)for m in bodies]
    rows=[]
    for e in el:
        for az in range(0,360 if e!=90 else 1,45):
            grid,s,o=project(meshes,az,e,N)
            depth=[cast(p,m,N)[0]for p,m in zip(grid,bodies)]
            q={'az':az,'elev':e,'step_m':float(s)}
            for scale0 in (0,*scales):
                Z=depth.copy()
                if scale0:
                    for i,(p,m,a)in enumerate(zip(grid,bodies,reduced[scale0])):
                        if a is not None:Z[i]=cast(p,m,N,a)[0]
                q[str(scale0)]={'nm':diff(*Z[:2],s),'mf':diff(*Z[1:],s),'discarded':[int((np.isfinite(x)&~np.isfinite(y)).sum())for x,y in zip(depth,Z)]}
            rows.append(q)
    return dict(side=N,unit=k,rows=rows)
if __name__=='__main__':
    d,out=map(P,sys.argv[1:3])
    for k in sys.argv[3:]:
        p=out/(k+'.json')
        if p.is_file():continue
        z=analyze(d,k);savej(p,z)
        print(k,*[[s,round(min(r[s]['mf']['iou']for r in z['rows']),5),round(float(np.mean([r[s]['mf']['iou']for r in z['rows']])),5)]for s in ('0','1','2','4')],flush=True)
