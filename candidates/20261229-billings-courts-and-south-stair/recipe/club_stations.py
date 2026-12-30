"""Stair, pier, dormer gap and lower surface probes in the local import frame."""
from grade_witness import xy
from geo import *
from layer_sweep import texture_a
from palette import sample
def opaque(m,alpha,p,d,maxd,side=True):
    d=np.broadcast_to(d,p.shape)
    s=np.full(len(p),np.inf);idx=np.full(len(p),-1,dtype=int)
    i=np.arange(len(p));offset=np.zeros(len(p))
    for _ in range(9):
        if not len(i):break
        f,h,b=m.cast(p[i]+d[i]*offset[i,None],d[i])
        dist=offset[i]+h
        live=(f>=0)&(dist<maxd)
        ids=i[live]
        if not len(ids):break
        j=f[live]
        ok=np.ones(len(j),bool) if not side else (m.n[j]*d[ids]).sum(1)<-1.e-5
        if alpha is not None:
            uv=m.sample(j,b[live])
            ok&=sample(alpha[:,:,None],uv,'Normal')[:,0]>127.5
        s[ids[ok]]=dist[live][ok];idx[ids[ok]]=j[ok]
        offset[ids[~ok]]=dist[live][~ok]+.000024
        i=ids[~ok]
    return idx,s
def stations(d,k,l,scale=1):
    m=readmesh(d,k,l)
    A=texture_a(d,k,l)
    if A is not None and scale>1:
        n=len(A)//scale
        A=np.rint(A.reshape(n,scale,n,scale).mean((1,3))).astype('u1')
    def check(p,n,target,r=2.,tol=.00004):
        n=np.array(n,dtype=float);f,h=opaque(m,A,p,n,r)
        err=abs(h-target)
        valid=f>=0
        return dict(samples=len(p),miss=int((~valid).sum()),outside=int((err>tol).sum()),
                    error_on_hits_mm=round(float(err[valid].max()*1000.),5)if valid.any()else None)
    def sink(p,n,h):
        n=np.array(n,dtype=float);f,z=opaque(m,A,p,n,h)
        return dict(samples=len(p),false=int((f>=0).sum()))
    flight=[]
    for y,Y,z in [(14.2,15.2,.92),(15.2,15.58,.68),(15.58,15.96,.44),(15.96,16.34,.20)]:
        p=xy(-2.349,2.349,y+.001,Y-.001,1.5,171,53)
        a=check(p,[0,0,-1],1.5-z)
        b=check(p-[0,0,1.9],[0,0,1],.4)
        flight.append(dict(y0=y,y1=Y,height=z,upper=a,lower=b))
    centres=[-9.8,-3.5,3.5,9.8]
    p=np.vstack([xy(c-.347,c+.347,-4.347,-3.553,-.1,61,65)for c in centres])
    top=p[p[:,1]<-3.71]+[0.,0.,4.8]
    top0=top[np.min(abs(top[:,0:1]-np.array(centres)[None,:]),axis=1)<.25]
    wall=np.vstack([xy(c-.349,c+.349,.015,4.59,-4.55,64,97)[:,[0,2,1]]for c in centres])
    posts=dict(front=check(wall,[0.,1.,0.],.2),foot=check(p,[0.,0.,1.],.1),
          cap=check(top,[0,0,-1],.1),inside=check(top0,[0,0,-1],.1))
    gap=np.vstack([xy(x+.5,y-.5,-4.32,-3.73,4.78,129,37)for x,y in zip(centres,centres[1:])])
    posts['void']=sink(gap,[0,0,-1],.33)
    dorm=[]
    if l==2:
        centres=[-11.,-6.,6.,11.]
        for y,s in [(-.576,-1.),(13.376,1.)]:
            wall=np.vstack([xy(x-1.10,x+1.10,10.4,11.6,y+.04*s,51,37)[:,[0,2,1]]for x in centres])
            gap=np.vstack([xy(x+1.4,u-1.4,10.4,11.6,y+.04*s,121,37)[:,[0,2,1]]for x,u in zip(centres,centres[1:])])
            dorm.append(dict(at=y,body=check(wall,[0,-s,0],.04,.115),space=sink(gap,[0,-s,0],.115)))
    return dict(flight=flight,posts=posts,dormers=dorm)
if __name__=='__main__':
 for d in sys.argv[1:]:
    for l in range(3):
        for scale in ([1,2,4,8]if l==2 else [1]):
            r=stations(P(d),'Chicago/QuadrangleClub',l,scale)
            print(d,l,scale,[[q[i]['outside'] for i in ['upper','lower']]for q in r['flight']],
                    [v.get('outside',v.get('false'))for v in r['posts'].values()],[[x['body']['outside'],x['space']['false']]for x in r['dormers']],flush=True)
