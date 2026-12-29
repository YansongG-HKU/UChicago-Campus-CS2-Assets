"""Jones Laboratory far tier. Use the measured entrance profile and terminal caps of the middle model."""
from building_parts import *
from jones_frames import K,steps,win,panel_vertices,publish_win,wall_depth,R,M,group
from geo import P,readmesh,savej,key
from window_match import support
from vertex_move import pierce
from support_scan import clusters
from edge_class import classify
from visibility import cover
from panel_see import rays
def gable(x0,x1,y0,y1,low,eaves,ridge):
    return solid([[low,x0],[low,x1],[eaves,x1],[ridge,(x1+x0)/2],[eaves,x0]],y0,y1,1)
def stack(x,y,z):
    # Both rings of the cap use the measured cap width. The lower end of the
    # chimney remains inside the pitched roof. The buried base is not sampled as a roof.
    t=[]
    def ring(a,b,h):
        return np.array([[x-a,y-b,h],[x+a,y-b,h],[x+a,y+b,h],[x-a,y+b,h]])
    base=ring(.575,.775,18.55)
    lip=ring(.575,.775,z-.46)
    upper=ring(.70,.90,z)
    for a,b in ([(base,lip),(lip,upper)]if z>25 else [(base,upper)]):
        for i in range(4):
            j=(i+1)%4;t.extend([[a[i],a[j],b[j]],[b[j],b[i],a[i]]])
    return np.vstack([t,upper[[[0,1,2],[2,3,0]]]])
def build(d,out,previous):
    m=asset(d,K,1);w=win(d,1)
    assert len(w.t)==323
    q=w.tri.copy()
    for i,s in w.groups.items():
        p=q[s];n=normal(p)[0];c=p.mean((0,1))
        dep=wall_depth(n,c)+.018
        p+=(dep-p@n)[...,None]*n
        q[s]=p
    # Original FBX meshes are used to check all reference coordinates, including all three finials.
    for z in [(-12.2,6.10,25.14),(5.,8.1,23.14),(13.9,8.1,23.14)]:
        assert np.linalg.norm(m.p-z,axis=1).min()<.0001,z
    # Approximate the 18.225 m eave and the alternating 18.975/19.205 m parapet by a
    # tapered cornice. Resume the source roof pitch at its inset meeting with the lip.
    edge=19.08
    d0=(edge-18.4)/4.76*8.1-.1
    line=[(-18.5,0.),(-2.5,0.),(-2.5,18.225),(-2.27,edge),(-2.5-d0,edge),(-10.5,23.16),(-18.5+d0,edge),(-18.73,edge),(-18.5,18.225)]
    main=solid([(z,x)for x,z in line],-16.,16.,1)
    wing=solid([[2.,0.],[16.,0.],[16.,15.30],[9.,20.16],[2.,15.30]],-2.5,18.5,0)
    diag=solid([(-2.5,-5),(4.5,2),(-2.5,2)],0,16.6)
    diag[(abs(diag[:,:,0]+2.5)<.001)&(abs(diag[:,:,1]-2)<.001)&(diag[:,:,2]>1.),2]=19.
    sections=OrderedDict()
    # The west end of this roof is flush with the full-height east wall of
    # the main range. Only the triangle above its 18.4 m eave is exposed.
    side=normal(wing)[:,0]<-.99
    assert side.sum()==3
    distance=7.*(20.16-18.4)/(20.16-15.3)
    last=planar([[(9.-distance,18.4),(9.+distance,18.4),(9.,20.16)]],-2.5,0,-1)
    wing=np.vstack([wing[~side],last])
    blocks=np.vstack([main,wing,diag])
    for name,mask in [('bottom',normal(blocks)[:,2]<-.99),('eaves',(normal(blocks)[:,2]<-.03)&(normal(blocks)[:,2]>-.99)),('slopes',normal(blocks)[:,2]>.03),
        ('corner',normal(blocks)[:,0]*normal(blocks)[:,1]<-.4),
        ('fronts',(abs(normal(blocks)[:,2])<.03)&(np.max(abs(normal(blocks)[:,:2]),axis=1)>.99))]:
        sections[name]=blocks[mask]
    assert sum(map(len,sections.values()))==len(blocks)
    sections['fins']=np.vstack([stack(*p)for p in [(-11.5,7.,25.14),(5.7,9.,23.14),(14.6,9.,23.14)]])
    sections['west']=box([-19.8,-2.65,5.2],[-18.485,2.65,17.41])
    sections['sides']=np.vstack([box([x-.95,-16.555,14.2],[x+.95,-15.99,17.8])for x in [-17.5,-3.5]])
    closed=[]
    for name,axis,level in [('west',0,-18.485),('sides',1,-15.99)]:
        rear=sections[name]
        inner=(abs(rear[:,:,axis]-level)<1e-6).all(1)
        assert int(inner.sum())==(2 if axis==0 else 4)
        inside=rear[inner]
        # Each cap is entirely inside a single closed opaque gable.
        assert (inside[:,:,0]>-18.5).all()and (inside[:,:,0]<-2.5).all()
        assert (inside[:,:,1]>-16.).all()and (inside[:,:,1]<16.).all()
        assert (inside[:,:,2]>0).all()and (inside[:,:,2]<18.4).all()
        closed.append(inside)
        sections[name]=rear[~inner]
    sections['gable']=np.vstack([gable(x-2.3,x+2.3,1.72,2.32,14.5,16.5,18.8)for x in (5.7,14.6)])
    # Anchor the bottom and rear of each south dormer within the original roof and wall.
    # The simple stair uses the same landing, first step, entry width and 1.6 m height.
    step,ix,info=steps(asset(previous,K,1),True)
    sections['stairs']=step
    assert sum(map(len,sections.values()))+len(w.t)<=500
    print('full',sum(map(len,sections.values())),len(w.t),flush=True)
    t=store(out,K,sections)
    body=soup(t);layer=soup(q);band=support(layer,body)
    ids=tags(t,(.001,))[0];contacts=clusters(t)
    sheets=check(body);e=classify(body,layer)
    print('CONTACT',len(np.unique(ids)),contacts[0]['above'],'PLANAR',sheets['same']['count'],'EDGES',e,flush=True)
    print(band,flush=True)
    h,b,_=cover(body,N=480,num=18,el=(.5,6,18,36,60,84))
    print('back',b.sum(),np.flatnonzero(b)[:15],flush=True)
    ranges=dict();offset=0
    for key0,v in sections.items():ranges[key0]=[offset,offset+len(v)];offset+=len(v)
    rec=dict(internal=np.vstack(closed).tolist(),wing_cut=last.tolist(),triangles=int(len(t)),combined=int(len(t)+len(q)),parts=ranges,steps=info,contact=contacts,sheets=sheets,panels=band,edges=e,back_pixels=int(b.sum()),back_faces=np.flatnonzero(b).tolist())
    rec['layer']=publish_win(d,w,out,2,q,np.array([],int))
    savej(out/'sections.json',rec)
class Facade(Bake):
    density={'eaves':1.,'bottom':.25,'slopes':.90,'sides':1.0,'corner':1.43,'fronts':1.2,'fins':.75,'stairs':.95,'gable':1.1,'west':1.05}
    reach={'eaves':(.27,.42,.22),'fronts':(.39,.94,.20),'corner':(.63,.9,.19),'sides':(.32,.28,.19),'slopes':(.25,.5,.18),'fins':(.19,.29,.28),
           'gable':(.39,.2,.25),'west':(.32,.34,.26),'stairs':(.32,.36,.32),'bottom':(.02,.16,.49)}
def run(d,previous,out,grid=4,side=1024):
    build(d,out,previous)
    if grid:Facade(d,out/'geo',out,K,side,6).apply(grid)
if __name__=='__main__':run(*map(P,sys.argv[1:4]),*map(int,sys.argv[4:]))
