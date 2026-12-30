from building_parts import *
from visibility_street import exposure
K='Chicago/HenryCrownFieldHouse'
def trim(m,idx):
    l,h=bounds(m.tri[m.group(idx)])
    s=np.sign(l[0]);x=max(abs(l[0]),abs(h[0]))
    a,b=np.sort(np.abs([l[0],h[0]]))
    assert abs(a-56.06)<.0001 and abs(x-56.31)<.0001
    rings=[]
    for y,base,edge,ridge in [(l[1]+.038326,13.799,13.8,13.91898),(0.,21.799,21.9,h[2]),(h[1]-.038326,13.799,13.8,13.91898)]:
        rings.append([[s*a,y,base],[s*x,y,edge],[s*(x+a)*.5,y+np.sign(y)*.038326,ridge]])
    return frame3(rings)
def caps(a,ids):
    p=a.tri[a.group(*ids)].copy()
    # Only the buried bottom vertex of the diamond at each end is inset. Keep the visible tip.
    for g in ids:
        lo,hi=bounds(a.tri[a.group(g)])
        for x,dx in ((lo[0],.002),(hi[0],-.002)):
            use=(np.abs(p[:,:,0]-x)<.0001)&(np.abs(p[:,:,2]-lo[2])<.0001)
            assert 2<=use.sum()<=7,use.sum()
            p[use,0]+=dx
    return p
def build(root,out):
    a,b=[asset(root,K,x)for x in [1,2]]
    n=normal(b.tri)
    layers={};records={}
    t=b.tri.copy()
    vents=b.group(22,33,44,55)
    remove=vents[np.abs(n[vents,2])>.98]
    assert len(remove)==16
    for u in remove:
        y=np.abs(t[u,:,1]);z=t[u,:,2]
        if z.mean()>22:assert (z>22.4).all() and (z<23.-y*.6/1.575).all()
        else:assert (z>13.45).all()and (z<21.6-y*8.15/25.295).all()
    front,back=exposure(soup(t),remove,n=9,num=48,drop=set(remove))
    assert not front.any()and not back.any()
    records['buried']={'faces':remove.tolist(),'front':front.tolist(),'back':back.tolist(),'samples_per_face':45,'angles':48*14}
    top=[1,4,67,70]
    t[top,:,0]=np.sign(t[top,:,0])*55.665
    rec={}
    for s in (-1,1):
        x=s*55.65;ys=np.linspace(-23.94,23.94,241)
        pts=np.c_[ys*0+x,ys,ys*0+32]
        rec[str(s)]=[]
        for p in [a,b]:
            i,d,r=Mesh(p.p,p.t).cast(pts,np.tile([0.,0.,-1.],(len(pts),1)))
            rec[str(s)].append([round(v,6)for v in (32-d.max(),32-d.min())])
    records['seams_before_mid_far']=rec
    layers['front']=t[[2,5,68,71]]
    layers['long']=t[[0,3,66,69]]
    layers['base']=t[[21,81]]
    patches=[]
    for s in [-1,1]:
        q=np.array([[55.635,-23.945],[55.665,-23.945],[55.665,23.945],[55.635,23.945]])*[s,1]
        patches.append(planar(q[[0,1,2,0,2,3]],13.8))
    layers['ledge']=np.concatenate([t[top],*patches])
    rp=b.group(6)
    layers['roof']=t[rp[n[rp,2]>.2]]
    layers['under']=t[rp[n[rp,2]<=.2]]
    layers['ends']=t[b.group(11,16)]
    layers['vent']=t[np.setdiff1d(vents,remove)]
    layers['hood']=t[b.group(28,39,50,61)]
    assert sum(len(p)for p in layers.values())==len(b.tri)-len(remove)+4
    ridges=[29479,29534,29578,29622,29666]
    layers['ridge']=caps(a,ridges)
    layers['edge']=np.concatenate([trim(a,g)for g in [29490,29507]])
    pilasters=[g for g,ix in a.groups.items()if (lambda lo,hi:max(abs(lo[0]),abs(hi[0]))>56.5 and 11.4<hi[2]<12.4 and lo[2]<.02)(*bounds(a.tri[ix]))]
    assert len(pilasters)==12
    layers['columns']=np.vstack([box(np.maximum(bounds(a.tri[a.group(g)])[0],[-1e4,-1e4,.598]),bounds(a.tri[a.group(g)])[1])for g in pilasters])
    pars=[9299,9313,23857,23871]
    def parapet(g):
        l,h=bounds(a.tri[a.group(g)])
        assert abs(l[2]-13.8)<.0001 and abs(h[2]-15.4)<.0001
        l[2]-=.002
        return box(l,h)
    layers['parapet']=np.vstack([parapet(g)for g in pars])
    steps=[]
    for first in [29696,29714,29732,29750]:
        l,h=bounds(a.tri[a.group(first,first+6,first+12)])
        s=np.sign(l[0])
        real=[]
        for i in (0,1,2):
            q=a.tri[a.group(first+i*6)];real.append([q[:,:,2].max(),abs(q[:,:,0]).max()])
        assert np.allclose(real,[[.6,56.635],[.4,56.855],[.2,57.075]],atol=.0001)
        steps.append(solid([[z,s*x]for z,x in [(0,abs(b.tri[0,0,0])),(0,57.075),(.2,57.075),(.2,56.855),(.4,56.855),(.4,56.635),(.6,56.635),(.6,56.084)]],l[1],h[1],1))
    layers['steps']=np.vstack(steps)
    t=store(out,K,layers)
    hit=check(soup(t))
    records.update(anchors=dict(steps=[29696,29714,29732,29750],ridges=ridges,edges=[29490,29507],columns=pilasters,parapets=pars),planar=hit)
    tg=tags(t,(.0005,))[0]
    records['separate']=[desc(t[tg==i])for i in np.unique(tg)if t[tg==i,:,2].min()>.01]
    savej(out/'control.json',records)
    print('check',records['separate'],hit,flush=True)
    assert not records['separate'] and not hit['same']['count']
class Field(Bake):
    density=dict(front=1.82,long=1.48,base=.13,roof=.65,under=.18,ends=1.12,ledge=.4,columns=.65,parapet=.72,ridge=.5,edge=.62,vent=1.75,hood=.72,steps=.54)
    reach=dict(front=(.8,1.62,.13),long=(.46,1.29,.09),roof=(.11,.32,.2),ends=(.35,.67,.12),vent=(.19,.32,.3),hood=(.22,.41,.2),base=(.016,.07,.3),steps=(.051,.16,.3),columns=(.04,.16,.3),parapet=(.04,.16,.3),ridge=(.02,.06,.3),edge=(.15,.31,.18))
    def touch(self,role,v):
        if role=='Normal':
            v[np.isin(self.part,['base','ledge','ridge','edge','under']),:3]=[128,128,255]
        if role=='BaseColor':
            sel=np.isin(self.part,['front','long','ends','vent'])
            p=blend3(self.mid.tri[self.idx[sel]],self.b[sel])
            f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(p))
            for a in np.arange(12)*2*np.pi/12:
                ray=unit(.47*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(p+.003*f,ray)
                shade+=np.maximum(0.,1.-d/.48)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/28)[:,None])
def run(root,out,grid=4,size=1024):
    build(root,out)
    Field(root,out/'geo',out,K,size,5).apply(grid)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
