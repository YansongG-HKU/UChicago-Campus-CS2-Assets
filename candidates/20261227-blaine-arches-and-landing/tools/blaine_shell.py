"""Blaine Hall • distant tier in local metres. Preserve the 3.86 m landing
and the full placement of the high lights and both octagonal shafts."""
from blaine_plan import *
from morningside_shell import record,groups,finish
from loft import panel
import sys
def skin2():
    t=skin()
    n=normal(t)
    use=(abs(n[:,1])>.99)|(abs(t[:,:,0].mean(1))>31.)|((abs(t[:,:,0].mean(1))>30.)&(t[:,:,1].mean(1)>-6.7))
    t=t[use];n=n[use]
    # Short returns have no lights. Merge the middle backing of the
    # two wings at the central bay where it sits inside the hall.
    for y in [-16.377,-6.873]:
        j=abs(t[:,:,1].mean(1)-y)<.00001
        assert j.sum()==4
        p=t[j][:2]
        xx=t[j][:,:,0]
        p[:,:,0]=np.where(p[:,:,0]>p[:,:,0].mean(),xx.max(),xx.min())
        t=np.concatenate([t[~j],p])
    # East corner including the three partly recessed openings.
    x=t[:,:,0];y=t[:,:,1]
    y[(abs(normal(t)[:,0:1])>.99)&(abs(x-30.248)<.00001)&(abs(y+6.873)<.00001)]=-7.635
    return t
def base():
    t=prism(np.asarray(footprint().exterior.coords)[:-1],2,0.,16.5,(True,False))
    cap=abs(normal(t)[:,2])>.9
    e=t[~cap]
    ids=(abs(e[:,:,0]).max(1)<7.51)&(abs(e[:,:,1].mean(1)+11.625)>4.9)
    e[:,:,2][ids[:,None]&(e[:,:,2]>.001)]=17.2
    return foundation(),e
def shaft(c,g,i):
    h=c.tri[g[i]]
    p=h[abs(normal(h)[:,2])<.5]
    x=h[:,:,0].mean();x=np.sign(x)*7.35
    theta=np.arange(8)*np.pi/4.
    def ring(r,z):
        return np.stack([x+r*np.cos(theta),-17.725+r*np.sin(theta),z+theta*0.],1)
    e=ring(1.65,17.8);f=ring(1.78,18.2)
    return p,link(e,f),finish(f,[x,-17.725,23.30])
def lights():
    r=[]
    # A continuous vertical chart intersects the flared cap behind
    # each of the three rows of tower crossbars.
    for s in [-1.,1.]:
        for a in np.arange(4)*np.pi/4.+(np.pi/8.+np.pi):
            n=np.array([np.cos(a),np.sin(a),0.])
            if s*n[0]<-.9:continue
            h=np.cross([0.,0.,1.],n)
            o=np.array([s*7.35,-17.725,0.])+1.605*n
            r.append(panel([o-.43*h+[0.,0.,.75],o+.43*h+[0.,0.,.75],
                         o+.43*h+[0.,0.,18.15],o-.43*h+[0.,0.,18.15]]))
    return np.concatenate(r)
def transoms():
    r=[]
    for n in [-1.,1.]:
        y=-18.725 if n<0 else 19.475
        for x in [-35.,35.]:
            l=x+1.79*n;b=x-1.79*n
            r.append(panel([[l,y+n*.404,16.495],[b,y+n*.404,16.495],
                            [b,y-n*.088,24.58],[l,y-n*.088,24.58]]))
    r.append(panel([[-2.69,-18.718,17.50],[2.69,-18.718,17.50],
                   [2.69,-19.361,24.14],[-2.69,-19.361,24.14]]))
    return np.concatenate(r)
def bands():
    r=[panel([[-30.54,-17.347,15.888],[30.54,-17.347,15.888],
              [30.54,-17.014,22.01],[-30.54,-17.014,22.01]])]
    for s in [-1.,1.]:
        l,b=(-10.36,15.11)if s>0 else (15.11,-10.36)
        r.append(panel([[s*40.919,l,16.08],[s*40.919,b,16.08],
               [s*40.507,b,17.46],[s*40.507,l,17.46]]))
    for a,b in [(-33.19,-9.31),(9.31,33.19)]:
        r.append(panel([[a,-16.71,17.25],[b,-16.71,17.25],
           [b,-16.348,18.63],[a,-16.348,18.63]]))
    return np.concatenate(r)
def cell(x,y,z,Z,h,w,theta,small=False):
    n=np.array([np.sin(theta),-np.cos(theta),0.])
    horizontal=np.array([np.cos(theta),np.sin(theta),0.])
    a=np.array([x,y,z])-w*horizontal;b=a+2*w*horizontal
    l=a.copy();l[2]=h
    r=b.copy();r[2]=h
    u=np.array([x,y,Z])
    p=[*panel([a,b,r,l]),[u,l,r]]
    if small:
        # Let the back vertex run into the pitch of the measured roof.
        # The outer gable retains its five measured corners.
        t=u-1.855*n;t[2]=18.93
        p.extend([[a,l,t],[l,u,t],[r,b,t],[u,r,t],[a,t,b]])
    else:
        L=l-1.66*n;R=r-1.66*n;U=u-1.66*n
        p.extend([[a,l,L],[r,b,R],*panel([l,u,U,L]),*panel([u,r,R,U]),[U,R,L]])
    return np.asarray(p)
def spire(cx,cy,z,Z,n):
    a=np.arange(n)*2.*np.pi/n;d=.161
    p=np.array([cx+d*np.cos(a),cy+d*np.sin(a),a*0.+z]).T
    return finish(p,[cx,cy,Z])
def keep_shell(t):
    # Convex containment in the opaque central gable. Require the
    # complete triangle to be behind its masonry and below both pitches.
    x,y,z=t.transpose(2,0,1)
    ceiling=26.638-abs(x)*(26.638-17.20)/7.6
    internal=(abs(x)<7.499)&(y>-18.624)&(y<-4.626)&(z<ceiling-.020)
    west=t[(~internal.all(1))&(x.mean(1)<0)]
    east=west[:,::-1]*[-1.,1.,1.]
    return np.concatenate([west,east])
def tips():
    # The rear is independent of the front. The source mouldings
    # extend to both sides of each ridge, with the rear inset from it.
    out=[]
    for n in [-1.,1.]:
        y=(-18.725 if n<0 else 19.475)-.122*n
        for x in [-35.,35.]:
            a=x-.308*n;b=x+.308*n
            out.append(panel([[a,y,23.21],[b,y,23.21],[b,y,24.57],[a,y,24.57]]))
    out.append(panel([[29.,-16.991,20.54],[-29.,-16.991,20.54],[-29.,-16.991,21.98],[29.,-16.991,21.98]]))
    return np.concatenate(out)
def build(root):
    c=fbx(root,K,2)[1];g=groups(c)
    assert len(c.t)==2338
    t,e=base();out=dict(grade=t,screen=e,seat=skin2(),steps=stairs())
    r=np.concatenate([c.tri[g[i]] for i in [6,50,128]]).round(4)
    # The near and middle ridge members add 16 cm above the pitch
    # and an eave trim at the gable. Carry the upper silhouette and
    # extend the two end charts through the planted ridge trim.
    z=r[:,:,2];x=r[:,:,0];y=r[:,:,1]
    ridge=abs(z-23.3)<.00001
    z[ridge]=23.438
    z[abs(z-26.5)<.00001]=26.638
    z[abs(z-22.1)<.00001]=22.238
    out['roof']=r
    towers=[shaft(c,g,i)for i in (133,162)]
    for j,name in enumerate(['stone','rim','cone']):out[name]=np.concatenate([u[j]for u in towers]).round(6)
    for key in ['stone','rim']:out[key]=keep_shell(out[key])
    assert len(out['stone'])+len(out['rim'])==54
    out['backs']=tips()
    out['tracery']=lights();out['transom']=transoms();out['band']=bands()
    out['finial']=np.concatenate([spire(s*7.35,-17.725,22.72,24.55,4)for s in [-1.,1.]]+[spire(0.,-18.725,26.29,27.75,4)])
    out['dormer']=np.concatenate([cell(s*x,-17.1,16.,20.7,17.24,1.90,0.)
            for s in [-1.,1.] for x in [13.85,21.25,28.65]])
    out['sides']=np.concatenate([cell(s*40.525,y,16.10,20.9,17.34,1.75,s*np.pi/2)
            for s in [-1.,1.]for y in [-8.625,2.375,13.375]])
    out['small']=np.concatenate([cell(s*x,-16.35,17.30,20.,18.54,.85,0.,True)
            for s in [-1.,1.]for x in [10.15,17.55,24.95,32.35]])
    return out
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    record(root,K,out,build(root),win=1)
