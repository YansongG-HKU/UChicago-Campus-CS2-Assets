from pathlib import Path as P
import sys,json,csv,re,numpy as np
from roof_atlas import asset,stats
from rays import Mesh
from surface import normal,flat
from components import components
from ortho import raster,project
from support_scan import tags
from collections import Counter,defaultdict
def j(p):return json.loads(P(p).read_text())
def savej(p,d):
    p=P(p);p.parent.mkdir(parents=True,exist_ok=True)
    with p.open('x')as f:json.dump(d,f,indent=1);f.write('\n')
def key(k):return k if '/'in k else 'Chicago/'+k
def suf(l):return ('','_LOD1','_LOD2')[l]
def readmesh(d,k,l,tag=''):
    d=P(d);k=key(k)
    f=d/'cache'/k/(j(d/'index.json')[k]['base']+suf(l)+tag+'.fbx.npz')
    if f.exists():return Mesh.read(f)
def group(a):
    if not hasattr(a,'groups'):a.groups={int(g[0]):g for g in components(a.p,a.t,1e-4)}
    r=np.zeros(len(a.t),'i4')
    for i,x in a.groups.items():r[x]=i
    return r
def rounded(a):return np.round(a,4).tolist()
def bounds(t):
    t=np.asarray(t).reshape(-1,3)
    return t.min(0),t.max(0)
def desc(t):return ' '.join('%.4g'%v for v in np.r_[*bounds(t)])
def parts(d,k,l,expr='.',tag=''):
    a=readmesh(d,k,l,tag);g=group(a)
    ns=normal(a.tri)
    print(k,l,len(a.t),'faces',len(a.groups),'groups')
    for id,s in a.groups.items():
        t=a.tri[s];lo,hi=bounds(t);A=a.area[s].sum();count=len(s);visible=ns[s]
        if expr=='.' or eval(expr):
            print(id,len(s),round(A,3),*np.round(np.r_[lo,hi],5))
def face(d,k,l,start,stop=None,tag=''):
    a=readmesh(d,k,l,tag);g=group(a);q=a.uv
    if stop is None:ix=a.groups[start]
    else:ix=np.arange(start,stop)
    for i in ix:print(i,g[i],*np.round(a.n[i],3),*np.round(a.tri[i].ravel(),5))
def plandiff(d,k,first=1,N=896):
    ms=[readmesh(d,k,i)for i in [first,first+1]]
    ps,m,o=project([(x.p,x.t)for x in ms],0,90,N)
    ret=[]
    for p,x in zip(ps,ms):
        top,g=raster(p,x.t,N);bot,h=raster(p*[1,1,-1],x.t,N)
        ret.append((top,-bot,g,h))
    return ms,m,o,ret
def bands(d,k,first=1,N=896):
    ms,m,o,r=plandiff(d,k,first,N);a,b=r
    g=[group(x)for x in ms]
    common=(a[0]>2)&(b[0]>2)
    def report(band,k):
        diff=np.stack([x[band][k]for x in r],1)
        Y,X=np.where(k)
        coords=np.c_[X+.5,Y+.5]*m+o
        for i,x in enumerate(ms):
            fi=r[i][band+2][k]
            gg=g[i][fi];seq=Counter(gg)
            print(' L',i+first,len(seq),'groups',len(fi),'samples',round(len(fi)*m*m,3),'m²',flush=True)
            for id,count in seq.most_common(8):
                sel=gg==id
                print(' ',id,len(x.groups[id]),round(count*m*m,3),np.round(np.r_[coords[sel].min(0),coords[sel].max(0)],3),'z',np.round(diff[sel].min(0),3),np.round(diff[sel].max(0),3))
    print(k,'z below 35cm changes by over 1m')
    report(1,common&(np.minimum(a[1],b[1])<.35)&(abs(np.where(common,a[1],0)-np.where(common,b[1],0))>1))
    print(k,'roof over 1m')
    report(0,common&(abs(np.where(common,a[0],0)-np.where(common,b[0],0))>1))
def cuts(d,k,l=2):
    a=readmesh(d,k,l);W=readmesh(d,k,l,'_Win')
    if W is None:return
    g=group(a);h=group(W)
    loc=np.array([[.369,.313,.318],[.82,.09,.09],[.09,.82,.09],[.09,.09,.82]])
    q=(loc@W.tri).reshape(-1,3)
    n=np.repeat(W.n,4,axis=0)
    f,z,b=a.cast(q+n*.0001,-n);fr,zr,_=a.cast(q+n*.0001,n)
    for name,mask in [('gap',(z>1)),('front',zr<.016),('wrong',((n*a.n[f]).sum(1)<-.01)&(z<1)),('equal',z<.0009)]:
        print(name,mask.sum(),len(z),Counter(np.repeat(h,4)[mask]).most_common(6),Counter(g[f[mask]]).most_common(6))
if __name__=='__main__':
    d,k,job,*args=sys.argv[1:];d=P(d);k=key(k)
    fn={'parts':parts,'face':face,'bands':bands,'cuts':cuts}[job]
    fn(d,k,*[int(x)if x.isdigit()else x for x in args])
