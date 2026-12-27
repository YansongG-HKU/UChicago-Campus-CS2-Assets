"""Audit 230 mm masonry reveals against their coplanar spandrels.
Propose a missing face only between the apex, adjacent spring arc and
an existing corner at the same height. Do not change the opening.
"""
import numpy as np
from collections import defaultdict,Counter
import shapely as sh
from surface import normal

def voids(t,depth=.23):
    n=normal(t);b=np.ptp(t,1)
    q=(n[:,2]<-.23)&(n[:,2]>-.99999)
    groups=defaultdict(dict)
    sides=defaultdict(lambda:defaultdict(list))
    def key(p):return tuple(np.round(p,4))
    for ax in [0,1]:
        alt=1-ax
        arc=np.where(q&(np.abs(b[:,ax]-depth)<.00004)&(abs(n[:,ax])<.00012))[0]
        if not len(arc):continue
        for i in arc:
            p=t[i];B=p[np.argmin(p[:,2])];A=p[np.argmax(p[:,2])]
            for a in p:
                if a[2]<A[2]-.00004:continue
                adj=p[(p[:,2]<A[2]-.00004)&(abs(p[:,ax]-a[ax])<.00004)]
                if len(adj)!=1:continue
                inside=p[:,ax].mean()-a[ax]
                sign=int(-np.sign(inside))
                groups[ax,sign,key(a)][np.sign(adj[0,alt]-a[alt])]=(a,adj[0],i)
        flat=np.where((b[:,ax]<.00003)&(abs(n[:,ax])>.9999)&(t[:,:,2].min(1)<=t[arc,:,2].max()+.0001)&(t[:,:,2].max(1)>=t[arc,:,2].min()-.0001))[0]
        for i in flat:
            g=sides[ax,int(np.sign(n[i,ax]))]
            for p in t[i]:g[key(p)].append(i)
    possible=[]
    for (ax,sign,k),d in groups.items():
        if len(d)!=2:continue
        alt=1-ax
        g=sides[ax,sign];N=np.eye(3)[ax]*sign
        for side,(a,m,i) in d.items():
            # Inside the reveal the arch could have exterior triangles
            # too, in which case the ordinary backface test rules them out.
            tris=g.get(key(m),[])
            corners={}
            for p in t[tris].reshape(-1,3):
                if abs(p[2]-a[2])<.00003 and (p[alt]-m[alt])*side>.001:corners[key(p)]=p
            for c in sorted(corners.values(),key=lambda r:np.linalg.norm(r-a)):
                if abs(c[alt]-a[alt])>3.:continue
                tri=np.array([a,m,c])
                poly=sh.Polygon(tri[:,[alt,2]])
                nearidx=np.unique(tris+g.get(key(c),[])+g.get(key(a),[]))
                P=sh.polygons(t[nearidx][:,:,[alt,2]])
                ratio=sh.area(sh.intersection(P,poly)).sum()/poly.area
                rev=[j for j in g.get(key(c),[]) if (abs(t[j,:,2]-a[2])<.00005).sum()>=2]
                if ratio<=.0001 and rev:
                    if np.dot(normal(tri[None])[0],N)<0:tri=tri[::-1]
                    possible.append((tri,ax,sign,i))
                break
    return possible

def uv_arc(p):
    # Stay in the original limestone quadrant. Follow the adjacent
    # spandrel's upper V and 1.6 m reveal height on the three doors.
    n=normal(p)
    x=np.stack([-n[:,1],n[:,0],n[:,0]*0.],1)
    u=(p*x[:,None,:]).sum(2)
    u=(u-u.min(1)[:,None])/np.ptp(u,axis=1)[:,None]
    z=p[:,:,2]
    return np.stack([.004+.492*u,.496-.492*(z.max(1)[:,None]-z)/1.6],axis=2)
