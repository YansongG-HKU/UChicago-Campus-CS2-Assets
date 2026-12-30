"""Measure the five Kent gable faces and the crown from their real middle tier and bake the opaque far shell."""
from mid_surface import *
from panelatlas import Tiles
from types import SimpleNamespace
from roof_atlas import asset
from support_scan import tags
from geo import bounds,desc,savej
from surface import flat
from components import topology
from png_lossless import compact as png_compact
from shapely import polygons
from pathlib import Path
K='Chicago/KentChemicalLaboratory'
def tri_arm(t):
    lo,hi=bounds(t)
    axis=np.argmax(hi-lo)
    assert axis in (0,1) and abs(hi[axis]-lo[axis]-.72)<.0001
    # Inscribed diamond's upper and two lateral vertices. Keep both visible slopes.
    cx=(lo+hi)*.5
    e=1-axis
    ay=hi[e]-cx[e];az=hi[2]-cx[2]
    ring=[]
    for a in [lo[axis],hi[axis]]:
        p=np.tile(cx,(3,1));p[:,axis]=a
        p[:,e]+=[-ay,ay,0];p[:,2]+=[-az,-az,az]
        ring.append(p)
    l,h=ring;cells=[l,h]
    for i in range(3):
        j=(i+1)%3;cells.extend([[l[i],l[j],h[j]],[h[j],h[i],l[i]]])
    t=np.array(cells)
    neg=np.einsum('ij,ij->i',flat(t)[:,0],t.mean(1)-cx)<0
    t[neg]=t[neg,::-1]
    assert not any(topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3)).values())
    return t
def build(root,dest):
    a,b=[asset(root,K,i)for i in (1,2)]
    q=b.q
    cards=((q[:,:,0].min(1)>.249)&(q[:,:,0].max(1)<.75)&(q[:,:,1].min(1)>.50))
    assert cards.sum()==222
    cards[b.group(18)]=True
    t=b.tri[~cards];n=flat(t)[:,0]
    names=np.full(len(t),'roof',dtype='U18')
    for ih,(points,f) in enumerate(zip(t,n)):
        lo,hi=bounds(points)
        if lo[2]<.005 and hi[2]<.005:names[ih]='foot'
        elif lo[2]>28.34:names[ih]='post'
        elif abs(f[2])<.002:
            if hi[2]<11 and lo[2]<.005:names[ih]='join'
            elif hi[2]<16 and lo[2]<.005:names[ih]='wall'
            elif lo[2]<.005:names[ih]='tower'
            elif lo[2]>15.69 and hi[2]<22 and f[1]<-.99:names[ih]='gable'
            elif lo[2]>15.69 and hi[2]>23:names[ih]='pediment'
            else:names[ih]='cap'
        elif hi[2]>28.399:names[ih]='cone'
        elif lo[2]>15.6 and np.ptp(points[:,0])<.3:names[ih]='rake'
    layers={name:t[names==name] for name in np.unique(names)}
    additions=[];anchors=[]
    for st in [3429,3496,5509,5576,7589,7656,7735,7812,7889,7966,8043]:
        s=a.tri[a.group(st)].copy();arm=tri_arm(a.tri[a.group(st+6)])
        low,high=bounds(s);center=(low+high)*.5
        shift=np.zeros(3)
        if st<3500:
            shift[0]=np.sign(center[0])*16.492-center[0]
        else:
            seat=(-15.785299 if st>=7700 else (-18.7453 if center[1]<0 else 4.2547))
            shift[1]=seat-np.sign(-1 if center[1]<0 else 1)*.018-center[1]
        s+=shift;arm+=shift
        s[s[:,:,2]<low[2]+.005,2]-=.125
        additions.append(np.r_[s,arm])
        anchors.append(dict(source=st,crossbar=st+6,centre=center.tolist(),moved=shift.tolist(),embed=.125))
    layers['detail']=np.concatenate(additions)
    T=np.concatenate(list(layers.values()))
    assert len(T)==491
    # Keep each metal and stone element separate in FBX. Weld exact shared edges within each section.
    pp=[];ff=[];count=0
    for cell in [T[:-220]]+additions:
        v,i=np.unique(cell.reshape(-1,3),axis=0,return_inverse=True)
        pp.append(v);ff.append(i.reshape(-1,3)+count);count+=len(v)
    p=np.vstack(pp);f=np.vstack(ff)
    conn=tags(T,(.0005,))[0]
    for i in np.unique(conn[-220:]):
        assert T[i==conn,:,2].min()<.01,('loose',desc(T[i==conn]))
    names=np.concatenate([np.repeat(k,len(v))for k,v in layers.items()])
    h=dest/'geo'/(K+'.npz');h.parent.mkdir(parents=True)
    np.savez(h,p=p,t=f,names=names)
    savej(dest/'bars.json',dict(extracted_cards=np.flatnonzero(cards).tolist(),seats=anchors))
    print({k:len(v)for k,v in layers.items()},flush=True)
class Kent(Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        def density(c):
            return dict(foot=.24,join=.45,roof=.59,cone=1.8,wall=1.22,tower=1.56,gable=2.5,pediment=1.48,cap=.86,rake=.58,post=.65,detail=.47)[c.key]
        tiles=Tiles([body],self.s,self.pad,4,density)
        return tiles.q,tiles.stat
    def project(self):
        p,n=self.pos,self.normal
        for name,src,limit in [('wall',.46,1.26),('tower',.37,.96),('gable',.41,1.28),('pediment',.42,1.35),('cap',.32,.74),('cone',.2,.38),('roof',.13,.27),('rake',.25,.48),('foot',.012,.033),('post',.04,.1)]:
            mask=self.part==name;self.trace(mask,p[mask],n[mask],src,limit,.03,2)
        super().project()
    def touch(self,role,v):
        if role=='Normal':
            v[np.isin(self.part,['detail','foot','join','post','rake']),:3]=[128,128,255]
        m=np.isin(self.part,['detail','post','rake'])
        if role!='Normal':
            # Anchors sit inside the roof. Derive the small features from the original cap material.
            values=v[self.part=='post']
            if len(values):v[m]=np.rint(np.median(values,axis=0)).astype('u1')
        if role=='BaseColor':
            sel=np.isin(self.part,['wall','gable','tower','pediment','cap','cone'])
            at=blend3(self.mid.tri[self.idx[sel]],self.b[sel])
            f=self.mid.n[self.idx[sel]]
            x=unit(np.cross(f,np.eye(3)[np.argmin(abs(f),axis=1)]));y=np.cross(f,x)
            shade=np.zeros(len(at))
            for a in np.arange(14)*2*np.pi/14:
                ray=unit(.53*f+np.cos(a)*x+np.sin(a)*y)
                h,d,_=self.mid.cast(at+.003*f,ray)
                shade+=np.maximum(0.,1.-d/.35)
            v[sel,:3]=encode(v[sel,:3]*(1-shade/33)[:,None])
def main(root,out,size=512,pad=4):
    build(root,out)
    t=Kent(root,out/'geo',out,K,size,pad)
    t.unwrap();t.project();t.export();t.report()
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
