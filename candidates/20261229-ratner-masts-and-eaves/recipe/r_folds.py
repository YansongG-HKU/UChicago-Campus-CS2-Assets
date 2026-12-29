"""Exposed ends derived from the side-wall and glazing profiles."""
import numpy as np
from geo import *
from r_elevate import incline,TOP
from building_parts import solid,normal,soup
def face(t,n):
    q=np.asarray(t)[[[0,1,2],[0,2,3]]]
    return q[:,::-1] if normal(q)[0]@np.array(n)<0 else q
def cheeks(p,width=.135,base=28.8):
    # Match the projection of each end wall beyond the glass, with
    # a return equal to half the width of the adjacent corner mullion.
    pieces=[]
    for g,sign in [(0,1),(48,-1),(186,1),(234,-1)]:
        w=p[g:g+48].reshape(-1,3)
        q=w[abs(w[:,0]-30.305)<.001]
        x,y,z=q[q[:,2].argmin()]
        r=w[abs(w[:,0]-28.055)<.001]
        slope=(r[:,2].min()-z)/(-2.25)
        z1=float((z+(incline(0.)+.00016-x)*slope)/(1.-slope*(incline(1.)-incline(0.))))
        profile=[[0.,incline(0.)+.00016],[0.,x],[z,x],[z1,incline(z1)+.00016]]
        low,high=sorted([y,y+sign*width])
        pts=solid(profile,low,high,1)
        n=normal(pts)
        # The outer end already exists. Its base, top and other three
        # exposed sides now terminate at the inclined curtain wall.
        pieces.append(pts[n[:,1]*sign>-.5])
    return np.vstack(pieces)
def soffit(a):
    result=[]
    pts=a.p
    for lo,hi in [(-58.,-16.),(2.,58.)]:
        for y,off in [(lo,-.80),(hi,.80)]:
            line=[]
            for x in np.linspace(-23.695,30.305,25):
                s=pts[(abs(pts[:,0]-x)<.00005)&(abs(pts[:,1]-y-off)<.00005)]
                s=s[s[:,2]>8.]
                if len(s)>2:
                    s=s[(s[:,2]-s[:,2].min())<.40005]
                assert len(s)>=2 and abs(np.ptp(s[:,2])-.40)<.00005,(x,y,s)
                line.append([s[:,0].mean(),y+off,float(s[:,2].min())])
            for x0,x1 in zip(line,line[1:]):
                r=np.array([x0,x1])
                result.append(face([x0,x1,r[1]-[0,off,0],r[0]-[0,off,0]],[0.,0.,-1.]))
            for j in [0,-1]:
                r=np.array(line[j]);s=r-[0,off,0];s[1]=y
                result.append(face([r,s,s+[0,0,.4],r+[0,0,.4]],[-1. if not j else 1.,0.,0.]))
    return np.vstack(result)
def parapet(a,t,l):
    # The near roof of the round hub is recessed 25 cm below the
    # perimeter wall. The wall's inward side is absent at that reveal.
    ix=a.group(1873 if l else 13825)
    v=np.unique(t[ix].reshape(-1,3),axis=0)
    q=v[np.abs(v[:,2]-(13.04149-.32*(v[:,0]-16.305)))<.0001]
    assert len(q)==28
    c=np.array([16.305,-5.,0.])
    q=q[np.argsort(np.arctan2(q[:,1]-c[1],q[:,0]-c[0]))]
    r=q.copy();r[:,:2]=c[:2]+(q[:,:2]-c[:2])*(1.-.12/14.)
    r[:,2]-=.32*(r[:,0]-q[:,0])
    # Recess both faces consistently. Vertical edges on the rim stay fixed.
    if l:
        lids=ix[normal(t[ix])[:,2]>.91]
        assert len(lids)==26
        t[lids,:,2]-=.25
    else:lids=a.group(13889)
    m=t[lids].reshape(-1,3)
    assert np.min(np.linalg.norm((q-[0.,0.,.25])[:,None,:]-m[None,:,:],axis=2),1).max()<.00006
    inner=r-[0.,0.,.25]
    tiles=[]
    for j in range(28):
        i=j-1
        u=c-q[i];u[2]=0.
        tiles.append(face([q[i],q[j],r[j],r[i]],[0.,0.,1.]))
        tiles.append(face([r[i],r[j],inner[j],inner[i]],u))
    return np.vstack(tiles)
