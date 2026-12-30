"""Evaluate the exterior of axis-aligned pieces on their own coordinate stations. No distance-field simplification."""
from jc_main import *
from building_parts import box
def envelope(boxes):
    B=np.rint(np.array(boxes)*1.e4).astype('i8')
    x,y,z=coords=[np.unique(B[:,[i,i+3]])for i in range(3)]
    occupied=np.zeros(tuple(map(len,coords)),bool)
    for b in B:
        a,b,c=[slice(*np.searchsorted(v,b[[i,i+3]]))for i,v in enumerate(coords)]
        occupied[a,b,c]=True
    result=[]
    for i in range(3):
        a,w,h=[coords[j%3] for j in (i,i+1,i+2)]
        o=np.moveaxis(occupied,(i,(i+1)%3,(i+2)%3),(0,1,2))
        # Any occupied cell starts with a face looking towards lower coordinates.
        E=np.diff(o.astype('i1'),axis=0,prepend=np.zeros_like(o[:1]))
        for j,plane in enumerate(E):
            for sign in (1,-1):
                take=plane==-sign
                if not take.any():continue
                poly=surface(take,w,h)
                t=facets(poly)
                T,rev=flatten(t,i,a[j],sign)
                result.append(T)
    return np.vstack(result)
def groups(d,l=2,top=True):
    a=asset(d,C,l);g=group(a)
    def ext(i):
        return np.r_[*bounds(a.tri[a.groups[i]])].round(4).tolist()
    # Original exterior lower block, cantilever, service shaft and landing.
    b=[ext(0),[-22.2504,-44.8056,9.3,18.8976,44.8056,15.35 if top else 15.37],
       ext(24),[15.5448,-36.9,0.,20.5448,-21.9,.6],ext(61),ext(39),ext(50)]
    if top:b.append([-22.1504,-44.7056,15.19,18.7976,44.7056,15.37])
    for i in range(4):
        b.append([20.5448 if not i else 20.7548+(i-1)*.42,-35.4,0.,20.7548+i*.42,-23.4,.60-.15*i])
    for i in (218,244,270,296,322):
        u,v,z,X,Y,Z=ext(i)
        b.append([u,v,z,X,Y,Z])
    m=envelope(b)
    keep=np.isin(g,[122,146,170,194,388,420])
    for i in (45,56):
        keep|=(g==i)&(normal(a.tri)[:,2]>0)
    others=a.tri[keep]
    return m,others,g[keep]
def far(d,top=True):
    main,other,g=groups(d,top=top)
    t=np.vstack([main,other])
    n=normal(t)
    x,y,z=t.mean(1).T
    label=np.full(len(t),'wall',dtype='<U16')
    label[n[:,2]<-.7]='soffit'
    label[(n[:,2]>.7)&(z>15.)]='roof'
    label[(abs(n[:,2])<.7)&(z>=15.34)]='equipment'
    label[(abs(n[:,2])<.7)&(abs(x-15.5448)<.001)]='entry'
    label[(z<.61)&(x>15.54481)]='treads'
    label[t[:,:,2].max(1)<.0001]='foot'
    label[len(main):]=np.where(np.isin(g,[45,56]),'skylight',np.where(g>=388,'rails','bar'))
    return {k:t[label==k]for k in dict.fromkeys(label)}
