"""Check supporting strips on the inclined planes as rendered, plus clean spaces and physical tread sides."""
from bart_control import *
from section_targets import grid
def ribbons(d,l=2,scale=1):
    m=readmesh(d,K,l);A=texture_a(d,K,l)
    if scale>1 and A is not None:
        q=len(A)//scale;A=np.rint(A.reshape(q,scale,q,scale).mean((1,3))).astype('u1')
    res={}
    slope=(abs(m.n[:,0])>.99)&(m.n[:,2]>.037)&(m.n[:,2]<.038)
    panels=Mesh(m.p,m.t[slope],m.uv[slope])
    assert len(panels.t) in (40,8)
    def probe(p,v,target,eps=.00004,air=False,rays=m):
        i,h=opaque(rays,A,p,v,.25)
        hit=i>=0
        good=(abs(h-target)<eps)if not air else ~hit
        return dict(samples=len(p),miss=int((~hit).sum()),outside=int((~good).sum()),
          max_offset_um=round(float(np.max(abs(h[hit]-target))*1.e6),5)if hit.any()else None)
    ribs=[-27.68,-22.23,-16.73,-11.23,-5.73,8.57,14.07,19.57,25.07,30.52]
    for s in (-1.,1.):
        for label,u in (('centre',.245),('width',.332),('inner',.349)):
            y=np.add.outer(ribs,np.linspace(-u,u,23)).ravel()
            p=grid([s],y,np.linspace(.04,16.734,73));p[:,0]=s*(12.822+.04-p[:,2]*.630/16.8)
            res['slope %s %d'%(label,s)]=probe(p,[-s,0.,0.],.04,rays=panels)
        # Test the angled stringers just inside and outside each nosing.
        for side in (-1.,1.):
            n=np.array([-.075*s,.28*side,0.]);n/=np.linalg.norm(n)
            for j,(a,b,h)in enumerate([(15.125,15.405,.48),(15.405,15.685,.36),(15.685,15.965,.24)]):
                for label,L,R in [('material',.022,h-.03),('air',h+.03,.53)]:
                    q=grid(s*np.linspace(a+.025,b-.025,19),[0.],np.linspace(L,R,23))
                    q[:,1]=1.42+side*(2.8+(abs(q[:,0])-15.125)*.075/.28)
                    res['step %s %d %d %d'%(label,s,side,j)]=probe(q+.013*n,-n,.013,air=label=='air')
    # Interior deck: this must also be physically open with the cutout texture disabled.
    x,y=np.mgrid[-.99:1.:43j,-.99:1.:43j]
    pts=np.vstack([np.c_[x.ravel()+X,y.ravel()+Y,np.full(x.size,24.)]for X,Y in centres])
    ids,h,_=m.cast(pts,np.broadcast_to([0.,0.,-1.],pts.shape))
    res['deck_without_cutouts']=dict(samples=len(h),outside=int((abs(h-1.8)>.00003).sum()))
    return res
if __name__=='__main__':
 for d in sys.argv[1:]:
    for scale in (1,2,4,8):
        rec=ribbons(P(d),2,scale)
        print(d,scale,[(w,sum(v['outside']for k,v in rec.items()if w in k),sum(v['samples']for k,v in rec.items()if w in k))for w in ('centre','width','inner','material','air','deck')],flush=True)

def returns(d):
    # Independent measurements, with no backface acceptance, of the two mitred planes.
    m=readmesh(d,K,2)
    a=texture_a(d,K,2)
    c,n,u=roots()
    x,z=np.meshgrid(np.linspace(-.474,.474,19),np.linspace(.04,.96,21))
    z=z.ravel()
    p=c[:,None]+u[:,None]*x.ravel()[None,:,None]
    p[:,:,2]=22.2+z
    front=1.68*np.cos(np.pi/8)
    back=front-.016*(1-z)
    info={}
    for label,station,r,v in [('back',1.2,back,1.),('front',1.99,front,-1.)]:
        i,h=opaque(m,a,(p+station*n[:,None]).reshape(-1,3),np.broadcast_to(v*n[:,None],p.shape).reshape(-1,3),.5)
        loc=station+v*h.reshape(32,-1)
        error=np.abs(loc-r)
        hit=i.reshape(32,-1)>=0
        info[label]=dict(points=i.size,miss=int((i<0).sum()),off=int((error>.00004).sum()),max_um=round(float(error[hit].max())*1.e6,6)if hit.any()else None)
    return info
