"""Distant Neubauer entrance sections in the original FBX frame."""
from neubauer_plan import *
from morningside_shell import record,groups
def blank(x,X,y,H,z,Z):
    return box(x,X,y,H,z,Z,(False,False))
def walls():
    t=[]
    for k,(x,X,y,H,z) in enumerate(MAIN+PORCH+[CROWN]):
        v=blank(x,X,y,H,0. if z<17. else 13.9,z)
        if k==0:v=v[abs(normal(v)[:,0])>.99]
        if k==3:v=v[normal(v)[:,0]>-.99]
        if k in (4,5):v=v[normal(v)[:,0]<.99]
        t.append(v)
    return np.concatenate(t)
def rails():
    p=[]
    for y in Y:
        for s in [-1.,1.]:
            u=y+1.32*s
            D=np.array([1.1,0.,.45]);e=np.cross(D,[0.,1.,0.]);e=e/np.linalg.norm(e)
            axis=np.array([0.,1.,0.])
            a=np.arange(3)*np.pi*2./3.+(np.pi if s<0. else 0.)
            q=np.array([-9.80,u,.65])+.0365*(np.cos(a[:,None])*axis+np.sin(a[:,None])*e)
            p.append(np.concatenate([link(q,q+D),q[None,::-1],(q+D)[None]]))
    return np.concatenate(p)
def legs():
    p=[]
    for y in Y:
        for s in [-1.,1.]:
            u=y+s*1.306
            for x,h in [(-9.74,.21),(-8.78,.42)]:
                v=[(x-.019,u-.018),(x+.017,u-.018),(x,u+.018)]
                p.append(prism(v,2,h,.65+(x+9.80)*.45/1.1,(False,False)))
    return np.concatenate(p)
def rises():
    q=[]
    for y,s,e,z in [(11.895,-8.544,7.544,17.06),(-14.605,-8.544,7.544,18.36),(2.445,-4.894,-1.906,18.86)]:
        q.append(prism([(y-.11,z-.11),(y,z),(y+.11,z-.11),(y,z-.22)],0,s,e))
    for x,s,e,z in [(-.5,-10.899,8.189,16.06),(7.,-6.099,.989,14.66)]:
        q.append(prism([(z-.11,x-.11),(z,x),(z-.11,x+.11),(z-.22,x)],1,s,e))
    return np.concatenate(q)
def balcony():
    return np.concatenate([box(x-.06,x+.06,18.235,18.355,0.,3.5,(True,False))for x in [-4.35,-.05]])
def surround():
    q=[]
    for y in Y:
        for s in [1.,-1.]:
            v=y+1.4*s
            q.append(box(-8.46,-8.24,v-.115,v+.115,.25,5.35))
    v=np.concatenate(q)
    # The backs lie 60 mm inside solid walls.
    return v[normal(v)[:,0]<.99]
def visible_back():
    t=skin();n=normal(t);x,y,z=t.mean(1).T
    # Only occupied window elevations require lining. The four blank
    # faces at the inner block and the turret remain solid on the outside.
    X=np.array([-8.252,-8.052,-6.252,-4.552,5.252,7.252,8.252])
    Y0=np.array([-18.107,-11.103,8.393,15.397])
    return t[((abs(n[:,0])>.99)&(abs(x[:,None]-X).min(1)<.001))|((abs(n[:,1])>.99)&(abs(y[:,None]-Y0).min(1)<.001))]
def eaves():
    # Projecting 180 mm stone courses across the outer edges beside
    # the canopy. Keep the top and soffit. Returns are in the masonry.
    q=[]
    for y,s,top in [(15.645,1.,13.64),(-18.355,-1.,14.74),(8.145,-1.,13.64),(-10.855,1.,14.74)]:
        a,b=sorted([y-s*.025,y+s*.175])
        t=box(-8.532,7.532,a,b,top-.18,top)
        n=normal(t)
        # The inner edge returns to x=-8.49 / 7.49 in the original
        # course, rather than extending beyond the gable ends.
        mask=(t[:,:,1]-y)*s<0
        t[:,:,0][mask]-=.042*np.sign(t[:,:,0][mask])
        q.append(t if abs(y)<12. else t[n[:,1]*s>-.99])

    return np.concatenate(q)
def portals():
    t=[]
    for y in Y:
        x=-8.442
        l,h=y-1.346,y+1.346
        t.append(np.array([[[x,h,.435],[x,l,.435],[x,l,5.236]],[[x,h,.435],[x,l,5.236],[x,h,5.236]]]))
    return np.concatenate(t)
def roof_edge(p):
    # Preserve the span and slope of the original crown bargeboards,
    # including their end overhang above the main pitch.
    x,y,z=p.transpose(2,0,1)
    ux=(x<-1.85)&(x>-5.)&(y>.541)&(y<4.349)&(z>17.)
    x[ux]+=np.sign(x[ux]+3.4)*.094
    y[ux]+=np.sign(y[ux]-2.445)*.046
    z[ux&(z>18.)]+=.037
    return p
def build(root):
    m=fbx(root,K,2)[1];G=groups(m)
    assert len(m.t)==445
    def pick(ids):
        return np.concatenate([m.tri[G[i]]for i in ids]).round(4)
    out=dict(ground=floor(),walls=walls(),backing=visible_back(),treads=stairs(),
       rail=rails(),leg=legs(),roof=pick([6,17,28,62,73]),parapet=pick([39,51]),
       peaks=rises(),canopy=pick([78]),piers=balcony(),jamb=surround())
    v=out['parapet'];out['parapet']=v[normal(v)[:,0]<.99]
    out['roof']=roof_edge(out['roof']);out['eaves']=eaves();out['relief']=portals()
    # Retain the parallax between stone and sash by placing the latter
    # at the depth of the principal transverse bar.
    g=out['backing'];out['muntin']=g+.157*normal(g)[:,None,:]
    return out
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    record(root,K,out,build(root),win=1)
