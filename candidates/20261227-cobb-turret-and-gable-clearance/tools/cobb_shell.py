"""Distant Cobb in model metres. Preserve the side wings, light positions and ridgeline."""
from cobb_plan import *
from morningside_shell import groups,record,panel,finish
def quad(axis,d,a,b,z,Z,s=1):
    k=(axis+1)%3
    p=np.roll(np.array([[a,z,d],[b,z,d],[b,Z,d],[a,Z,d]]),axis-2,axis=1)
    if axis==1:
        p[:,[0,2]]=p[:,[2,0]]
        p=p[::-1]
    return panel(list(p if s>0 else p[::-1]))
def wall(x,X,y,Y,z,Z):
    return box(x,X,y,Y,z,Z,(False,False))
def faces():
    out=[]
    for s in [-1.,1.]:
        out.append(quad(0,s*15.,-5.,5.,0.,(22.386 if s>0 else 21.8),s))
        out.append(quad(1,s*5.,-15.,15.,0.,21.8,s))
        for t in [-1.,1.]:
            y,Y=sorted([t*5.,t*11.046])
            out.append(quad(0,s*11.,y,Y,0.,17.5,s))
    return np.concatenate(out)
def courses():
    body=[];backs=[]
    for s in [-1.,1.]:
        body.append(quad(1,11.046*s,-15.,15.,0.,17.5,-s))
        v=quad(1,30.*s,-15.,15.,0.,17.5,s)
        v[:,:,1]+=v[:,:,2]*.21*s/17.5
        v[:,:,0]+=np.sign(v[:,:,0])*v[:,:,2]*.31/17.5
        body.append(v)
        backs.append(quad(1,29.792*s,-15.,15.,0.,17.5,s))
        for l in [-1.,1.]:
            y,Y=sorted([11.046*l,30.*l])
            v=quad(0,s*15.,y,Y,0.,17.5,s)
            h=abs(v[:,:,1])>29.
            v[:,:,0]+=s*v[:,:,2]*.31/17.5
            v[:,:,1][h]+=l*v[:,:,2][h]*.21/17.5
            body.append(v)
            y,Y=sorted([13.79*l,27.21*l])
            backs.append(quad(0,s*14.817,y,Y,0.,17.5,s))
    return np.concatenate(body),np.concatenate(backs)
def gables():
    g=[]
    for y in [-20.5,20.5]:
        g.append(prism([(y-6.8,17.5),(y+6.8,17.5),(y,29.9)],0,-15.5,15.5))
    g.append(prism([(-5.15,21.8),(5.15,21.8),(0.,31.)],0,-15.5,13.85))
    for y in [-8.1,8.1]:
        g.append(prism([(y-2.7,17.5),(y+2.7,17.5),(y,26.2)],0,-11.53,11.53))
    g.append(prism([(17.5,-11.5),(17.5,11.5),(29.5,0.)],1,-30.53,30.53))
    v=np.concatenate(g);n=normal(v)
    # The longitudinal cap takes over the underside of the five lower gables.
    return v[~((n[:,2]<-.99)&(v[:,:,2].mean(1)<18.))]
def headrests():
    s=[]
    for sign in [-1.,1.]:
        for y in [-20.5,20.5]:
            s.append(quad(0,15.517*sign,y-5.06,y+5.06,18.235,21.111,sign))
        for y in [-8.1,8.1]:
            s.append(quad(0,11.547*sign,y-1.79,y+1.79,18.24,21.115,sign))
        s.append(quad(0,13.867 if sign>0 else -15.517,-1.244,1.244,26.992,28.911,sign))
        s.append(quad(1,30.547*sign,-8.53,8.53,18.234,21.119,sign))
    v=np.concatenate(s);n=normal(v)
    h=v[:,:,2];top=h.max(1)[:,None]
    # Splay the seat into the backing below the opening.
    v-=np.where((h<top-.5)[:,:,None],.024,.0)*n[:,None,:]
    # Only the upper corners of the two central lights extend past
    # the pitch. Their seat tapers back into the solid gable.
    keep=np.where(top[:,0]<28.7)[0]
    heads=[]
    for s,x in [(1.,13.85),(-1.,-15.50)]:
        p=np.array([[x+s*.016,1.34,28.922],[x+s*.016,-1.34,28.922],[x-s*.014,0.,26.42]])
        heads.append(p if s>0 else p[::-1])
    return np.concatenate([v[keep],heads])
def hip():
    d=11.517
    z=28.8-11.2*d/15.3
    half=21.145+9.155*d/15.3
    t=[]
    for s in [-1.,1.]:
        h=[(0.,-21.145,28.8),(d*s,-half,z),(d*s,half,z),(0.,21.145,28.8)]
        t.append(panel(h if s>0 else h[::-1]))
        for l in [-1.,1.]:
            y,Y=sorted([l*5.,l*10.982])
            q=[(11.632*s,y,20.242),(15.30*s,y,17.6),(15.30*s,Y,17.6),(11.632*s,Y,20.242)]
            t.append(panel(q if s>0 else q[::-1]))
            q=[(d*s,11.01*l,z),(13.25*s,11.01*l,28.8-11.2*13.25/15.3),(13.25*s,(21.145+9.155*13.25/15.3)*l,28.8-11.2*13.25/15.3),(d*s,half*l,z)]
            t.append(panel(q if s*l>0 else q[::-1]))
        a=np.array([[0.,21.145*s,28.8],[-15.3,30.30*s,17.60],[15.3,30.30*s,17.6]])
        if normal(a[None])[0,2]<0:a=a[::-1]
        t.append(a[None])
    return np.concatenate(t)
def towers():
    sides=[];arches=[]
    for x,y in TOWERS:
        # Hide a single inner corner facing the centre of each wing.
        r=1.3555;h=r*np.tan(np.pi/8.)
        p=np.array([[-r+.172,-r+.172],[h,-r],[r,-h],[r,h],[h,r],[-h,r],[-r,h]])
        if (abs(y)<20.5)^(y<0):p=p[::-1]*[1.,-1.]
        if x<0:p=p[::-1]*[-1.,1.]
        p+=[x,y]
        sides.append(prism(p,2,6.,24.3,(False,False)))
        arches.append(finish(np.c_[p,np.full(len(p),24.3)],np.array([x,y,29.4])))
    return np.concatenate(sides),np.concatenate(arches)
def gate():
    p=[];cone=[]
    for y in [-5.,5.]:
        a=rim(15.,y,.79,5)
        p.append(prism(a,2,0.,24.1,(False,False)))
        cone.append(finish(np.c_[a,np.full(len(a),24.1)],np.array([15.,y,27.])))
    return np.concatenate(p),np.concatenate(cone)
def stair():
    q=[(15.,0.),(17.76,0.),(17.76,.24),(17.44,.24),(17.44,.36),(17.12,.36),(17.12,.48),(16.8,.48),(16.8,.60),(15.,.60)]
    t=prism([v[::-1]for v in q],1,-1.,1.)
    N=normal(t)
    v=t[(N[:,0]>-.99)&(N[:,2]>-.99)]
    v[:,:,1]*=3.15+.45*(v[:,:,0]-15.)/2.76
    return v
def bottom():
    p=sh.Polygon([(15.,-3.15),(17.76,-3.6),(17.76,3.6),(15.,3.15)])
    a=yard(5).union(p).simplify(.000001)
    v=polygon(a,0.,False)
    y=v[:,:,1];h=abs(abs(y)-11.)<.001
    y[h]=np.sign(y[h])*11.046
    return v
def flues():
    return np.concatenate([box(x-.95,x+.95,y-.84,y+.84,25.8,31.17,(False,True))for x,y in [(-4.,-21.),(-4.,3.),(-4.,21.)]])
def high():
    a=[]
    heads=[(13.4,0.,31.75),(-15.05,0.,31.75)]
    heads.extend((x,y,30.65)for x in [-15.05,15.05]for y in [-20.5,20.5])
    heads.extend((x,y,26.95)for x in [-11.08,11.08]for y in [-8.1,8.1])
    heads.extend((0.,y,30.25)for y in [-30.08,30.08])
    for x,y,z in heads:
        v=np.array([[x-.107,y-.061,z-1.025],[x+.107,y-.061,z-1.025],[x,y+.115,z-1.025]])
        a.append(finish(v,np.array([x,y,z])))
    return np.concatenate(a)
def deck():
    p=[]
    for s in [-1.,1.]:
        y,Y=sorted([s*5.,s*30.])
        v=quad(2,17.5,-15.31,15.31,y,Y)
        h=abs(v[:,:,1])>29.
        v[:,:,1][h]+=s*.21
        p.append(v)
    v=quad(2,21.8,13.848,15.53,-5.,5.)
    v[:,:,2]+=(v[:,:,0]-13.848)*.50
    p.append(v)
    return np.concatenate(p)
def masks():
    entry=[];sash=[];gable=[];tower=[]
    for s in [-1.,1.]:
        V=quad(0,s*(15.519 if s>0 else 15.22),-4.96,4.96,0.,22.61,s)
        entry.append(V)
        for t in [-1.,1.]:
            a,b=sorted([5.09*t,10.89*t])
            v=quad(0,s*11.287,a,b,0.,22.68,s)
            v[:,:,0]+=s*v[:,:,2]*.021
            # The skirt below the first projecting surround stays transparent.
            sash.append(v)
            a,b=sorted([15.25*t,25.75*t])
            v=quad(0,s*15.487,a,b,17.785,29.77,s)
            v[:,:,0]+=s*(29.77-v[:,:,2])*.03
            gable.append(v)
        t=quad(1,30.515*s,-8.72,8.72,17.8,29.42,s)
        t[:,:,1]+=s*(29.42-t[:,:,2])*.031
        gable.append(t)
    for x,y in TOWERS:
        s=np.sign(x)
        v=quad(0,s*16.004,y-.535,y+.535,6.,24.21,s)
        v[:,:,0]+=s*(v[:,:,2]-6.)*.0198
        tower.append(v)
    return dict(entry=np.concatenate(entry),sash=np.concatenate(sash),lights=np.concatenate(gable),turret=np.concatenate(tower))
def build(root):
    p,q=courses();s,t=towers();j,f=gate()
    return dict(main=faces(),stone=p,backs=q,gables=gables(),seat=headrests(),hip=hip(),shaft=s,spire=t,gate=j,
        cone=f,flight=stair(),ground=bottom(),flue=flues(),deck=deck(),peak=high(),**masks())
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    record(root,K,out,build(root),win=1)
