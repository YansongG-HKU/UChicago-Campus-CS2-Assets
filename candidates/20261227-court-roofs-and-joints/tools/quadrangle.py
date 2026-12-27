"""Women's Quadrangle. Preserve authored relative placement, party lines and facade lights."""
from court_roof import *
from course_seat import seat
from roof_joint import crest,green_seat
from native_palette import transfer,mesh
from ida_join import tri4
from replace_mesh import rewrite
from planar_screen import check as screen
from trim import check_points
from rays import points
from surface import flat
import shapely
specs={
 'GreenHall':(-2.,11.5,18.5,[(-7.3,-1.),(32.9,1.)]),
 'BeecherHall':(-2.55,10.45,16.55,[(32.9,-1.)]),
 'KellyHall':(-1.,11.5,16.55,[(-32.9,-1.),(-7.3,1.)]),
 'FosterHall':(-1.75,14.25,19.5,[])}
def caps(name):
    l,r,h,ends=specs[name]
    if not ends:return np.zeros((0,3,3)),np.zeros((0,3,2))
    tris=[];uv=[]
    for y,sign in ends:
        # 20 mm behind the original seam. Two abutters can coexist with
        # no doubly occupied coplanar patch and no change to either origin.
        x=y-.020*sign
        F=tri4([l,x,0],[r,x,0],[r,x,h],[l,x,h],[0.,sign,0.])
        tris.extend(F)
        q=np.stack([(F[:,:,0]-l)/(r-l),F[:,:,2]/h],2)
        if sign>0:q[:,:,0]=1.-q[:,:,0]
        uv.extend(.006+.488*q)
    return np.array(tris),np.array(uv)
def seal(root,k,out,extra=None):
    name=k.split('/')[-1];row=j(root/'index.json')[k]
    add,q=caps(name)
    if extra is not None:
        add=np.concatenate([add,extra])
        uv=[]
        for f0 in extra:
            coords=np.delete(f0,abs(normal(f0[None])[0]).argmax(),axis=1)
            uv.append([.225,.196]+(coords-coords.mean(0))*np.minimum(.034,.160/np.maximum(np.ptp(coords,axis=0),.001)))
        q=np.concatenate([q,np.array(uv)])
    if not len(q):return
    rec=[]
    for level in [0,1]:
        nm=row['base']+('_LOD1'if level else '')+'.fbx'
        path=root/'cache'/k/(nm+'.npz');m=Mesh.read(path);shade=np.load(path)['n']
        m,shade,proof=seat(name,m,shade)
        l,r,h,ends=specs[name]
        for y,sg in ends:
            assert abs(m.p[:,1]*sg).max()>=abs(y)-.001
            assert abs((m.p[:,1]*sg).max()-y*sg)<.0001
            for u in (l,r):
                assert np.min(np.linalg.norm(m.p-[u,y,0.],axis=1))<.0003
            assert np.min(abs(m.p[:,2]-h))<.0003
        if name=='GreenHall':
            f=m.tri
            bye=(f[:,:,0].min(1)<-2.01)&(abs(f[:,:,1]-32.9).max(1)<.0002)&(m.n[:,1]<-.99)
            assert bye.sum()==6 and abs(m.area[bye].sum()-9.185)<.00012
            v,t=subset(m.p,m.t,~bye)
            m=Mesh(v,t,m.uv[~bye]);shade=shade[~bye]
        p=np.vstack([m.p,add.reshape(-1,3)])
        t=np.vstack([m.t,len(m.p)+np.arange(len(add)*3).reshape(-1,3)])
        q0=np.concatenate([m.uv,q]);n=np.concatenate([shade,flat(add)])
        rec.append(rewrite(root/'staged'/k/nm,path,out/'edits'/k/nm,p,t,q0,n))
        rec[-1].update(course_evidence=proof)
    save(out/'records'/(k+'-party.json'),dict(seam=specs[name],setback_m=.02,appended_faces=len(q),levels=rec))
class Form:
    def __init__(self,root,n):
        self.n=n;self.k='Chicago/'+n;self.root=root;self.row=j(root/'index.json')[self.k]
        s,m=clean(root,self.k,self.row)
        self.w=Mesh.read(root/"cache"/self.k/(self.row["base"]+"_LOD2_Win.fbx.npz"));self.m=Mesh(*m);self.G={min(g):g for g in components(*m,1.e-4)};self.h=impacts(m,self.w)
        self.p,self.t=m;self.raw=self.p[self.t];self.ns=self.m.n
        self.blocks={}
    def take(self,keys,where=None):
        ix=np.concatenate([self.G[k]for k in keys])
        if where is not None:ix=ix[where[ix]]
        return self.raw[ix].copy()
    def base(self,keys,roof,gables):
        blocks=self.blocks
        blocks['masonry']=self.take(keys)
        blocks['roof']=self.take(roof)
        parts=[]
        for i in gables:
            a=self.take([i]);b=self.take([i+5])
            assert len(a)==8 and len(b)==3
            # The old three-triangle dormer saddle continued through a
            # short triangulated gable, double-covering both roof slopes.
            # Continue its two slopes to the measured leading edge.
            ax=int(np.argmax(abs(normal(a)[0,:2])))
            front=a[(abs(normal(a)[:,ax])>.999)]
            assert len(front)==2
            peak=front[:,0,ax]
            last=b.reshape(-1,3)
            inside=last[np.argmax(abs(last[:,ax]-peak.mean()))]
            sign=np.sign(peak.mean()-inside[ax])
            side=front[np.argmax(peak*sign)]
            assert normal(side[None])[0,ax]*sign>.99
            parts.append(side)
            b=b[normal(b)[:,2]>.01].copy();assert len(b)==2
            outer=np.max(b[:,:,ax]*sign)
            b[abs(b[:,:,ax]*sign-outer)<.0003,ax]=side[0,ax]
            parts.extend(b)
        blocks['gables']=np.array(parts)
    def light_returns(self,margin=.060):
        # Keep the actual authored recesses where a plain wall cannot support a light.
        P,N,A=points(self.w,check_points())
        ids,dist,_=self.m.closest(P,N,cutoff=2.,angle=.7)
        v,t=tris(list(self.blocks.values()))
        b,h,_=Mesh(v,t).closest(P,N,cutoff=2.,angle=.7)
        fault=(b<0)|(h< -margin)|(h>-.001)
        restore=np.unique(ids[fault&(ids>=0)])
        patches=[k for k,g in self.G.items()if len(g)==2 and np.intersect1d(restore,g).size]
        if patches:self.blocks['backing']=self.take(patches)
    def finish(self,dest,optim=0):
        caps0,cap_uv=caps(self.n)
        if len(caps0):self.blocks['inset']=caps0
        blocks=self.blocks
        split=np.cumsum([0]+[len(f)for f in blocks.values()])
        v,t=tris(list(blocks.values()));assert len(t)==split[-1],(len(t),split)
        print('pre',self.n,len(t),dict(zip(blocks,map(int,np.diff(split)))),flush=True)
        keep=np.ones(len(t),bool)
        if optim:
            x,b,c,u=exterior((v,t),896)
            samples=impacts((v,t),self.w)
            ok=(x+c+samples)>.00005
            if optim==1:ok|=u>.00005
            keep=ok
            for k,v0,v1 in zip(blocks,split,split[1:]):
                if k in ('masonry','inset','roof','gables','backing','pier','truss','rim','steps','eaves','ties','butt','headers','bracket'):keep[v0:v1]=True
            v,t=subset(v,t,keep)
        kept=dict(zip(blocks,map(int,[sum(keep[x:y])for x,y in zip(split,split[1:])])))
        body=Mesh(v,t);contact=support(self.w,body)
        print(len(t),kept,topology(v,t),contact,flush=True)
        rec=dict(kept=kept,planar=screen(body),support=contact)
        write_geo((v,t),dest/(self.k+'.npz'));save(dest/(self.k+'.json'),rec)
    def bake(self,dest,out):
        seal(self.root,self.k,out,getattr(self,"attached",None))
        v,t=mesh(dest/(self.k+'.npz'))
        inset,q=caps(self.n)
        def project(m,uv,old):
            if len(q):
                assert np.allclose(m.tri[-len(q):],inset,atol=.00012)
                uv[-len(q):]=q
            from gable_light import openings
            return openings(self.root,self.k,out,m,uv,old)
        def swatch(original,face,n):
            a=original.uv.mean(1)
            if .20<n[2]<.95 and face[:,:,].min(0)[2]>15.99 and np.ptp(face[:,2])>1.:
                return (a[:,0]>.5)&(a[:,1]<.5)
            return (a[:,0]<.5)&(a[:,1]<.5)
        transfer(self.root,self.k,v,t,out,swatch,project)
def green(root,dest,mode=0):
    model=Form(root,'GreenHall')
    model.base([0],[124],[129,137,145,154,162,170])
    blocks=model.blocks
    blocks['stacks']=model.take([192,198])
    c=blocks['stacks'];c[abs(c[:,:,2]-28.7)<.0002,2]=28.84
    blocks['entry']=model.take([1516,1528,1541,1547,1552,1557,1561,1567,1573,1579,1585,1591,1597])
    # Preserve each projecting dormer and cross with the original mass and apex.
    ids=[376,661,946,1231];selected=[]
    for i in ids:selected.extend([i,i+31,i+33+3,i+48,i+54])
    blocks['lanterns']=model.take(selected)
    model.light_returns()
    from oriel import lights
    lights(model)
    green_seat(model)
    crest(model)
    model.finish(dest,mode)
    return model
if __name__=='__main__':
    root,dest=map(Path,sys.argv[1:3]);g=green(root,dest,int(sys.argv[3]))
    if len(sys.argv)>4:g.bake(dest,Path(sys.argv[4]))
