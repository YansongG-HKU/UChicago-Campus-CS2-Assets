"""Fit a closed LOD2 dome to the existing ring and roof samples. Never move the tunnel end."""
from shell_parts import *
from rays import Mesh
from review import j,save
from mesh_choice import mesh
from pathlib import Path
import numpy as np,sys
from ortho import project,raster
K="Chicago/MansuetoLibrary"
def profile(m):
    p,t=m
    def level(z):return p[abs(p[:,2]-z)<.0001]
    p0=level(0);p1=level(.62)
    center=(p0.max(0)+p0.min(0))[:2]/2
    a0=p0[:,:2].max(0)-center;a1=p1[:,:2].max(0)-center
    v=p[p[:,2]>.6201]
    r2=(((v[:,:2]-center)/a1)**2).sum(1)
    z=p[:,2].max()
    error=(z-(z-.62)*r2)-v[:,2]
    assert max(abs(error))<.001
    return center,a0,a1,z
def build(m,flg=0):
    d=pieces(m);c,r0,r1,h=profile(d[0])
    spec=[
        ([48,40,36],[32,28,24,16,12],[.835,.66,.48,.315,.155]),
        ([48,48,36],[32,28,20,16,8],[.825,.66,.48,.31,.15]),
        ([60,36,32],[32,28,24,16,8],[.827,.65,.465,.29,.132]),
        ([64,44,32],[32,24,20,12,8],[.827,.65,.465,.29,.132])][flg]
    (a,b,g),ns,levels=spec
    def edge(rad,z,n,amount=.65):
        f=ring(c,rad,z,n)
        # Counter linear chord shrinkage while keeping the actual four axis extrema.
        eps=(1./np.cos(np.pi/n)-1)*amount
        extra=(f[:,:2]-c)*eps
        f[:,:2]=np.clip(f[:,:2]+extra,c-rad,c+rad)
        return f
    layers=[edge(r0,0.,a),edge(r0-.13,.203,b),edge(r1,.62,g)]
    for i,(n,frac) in enumerate(zip(ns,levels)):
        z=h-(h-.62)*frac**2
        layers.append(ring(c,r1*frac,z,n,phase=np.pi/n if i%2==0 else 0.))
    layers.append(np.array([[*c,h]]))
    # Match the diagonal determination to the parametric ellipse angle.
    q=[np.column_stack([(r[:,:2]-c)/r1,r[:,2]]) for r in layers]
    v,t=drum(q,np.zeros(2));v[:,:2]=v[:,:2]*r1+c
    assert not any(topology(v,t).values())
    assert len(t)==470
    new=combine([(v,t),d[68],d[74],d[80]])
    return new
def evaluate(mid,m):
    Q,o,b=project([mid,m],0,90,760)
    def field(q,f):return raster(q,f,760)[0],-raster(q*[1.,1.,-1.],f,760)[0]
    (a,c),(x,h)=[field(q,f)for q,(_,f)in zip(Q,[mid,m])]
    near=(c<.05);far=(h<.05)
    both=(a>1.)&(x>1.)
    return dict(contact_lost=round(float((near&~far).sum()*o*o),4),
                contact_added=round(float((far&~near).sum()*o*o),4),
                top_error=np.percentile(abs(a[both]-x[both]),[50,90,95,99]).round(4).tolist(),
                top_mean=round(float(np.mean(x[both]-a[both])),4))
def run(root,out):
    row=j(root/'index.json')[K]
    def get(s):return mesh(root/'cache'/K/(row['base']+s+'.fbx.npz'))
    mid=combine([get('_LOD1'),get('_LOD1_Gls')]);old=get('_LOD2')
    print('current',evaluate(mid,old))
    for i in range(4):
        g=build(old,i)
        print(i,len(g[1]),evaluate(mid,g))
        write_geo(g,out/str(i)/(K+'.npz'))
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
