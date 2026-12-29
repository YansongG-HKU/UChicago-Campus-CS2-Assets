"""Local contact and elevation checks on actual reimported Blender triangles."""
from rk_bottom import *
from rk_ties import clusters
from edge_class import classify
from uv_match import canonical
from PIL import Image
from palette import sample
def trace(m,p,n):
    return m.cast(p,np.broadcast_to(np.asarray(n,'f8'),p.shape))
def grid(a,b,c,d,n=111,m=31):
    X,Y=np.meshgrid(a+(b-a)*(np.arange(n)+.373)/n,c+(d-c)*(np.arange(m)+.529)/m)
    return X.ravel(),Y.ravel()
def check(m,p,n,goal,dmax=None):
    f,h,_=trace(m,p,n)
    if goal is None:return dict(n=len(p),blocked=int(((h<dmax)&(f>=0)).sum()))
    err=abs(h-goal)
    valid=f>=0
    return dict(n=len(p),miss=int((~valid).sum()),wrong=int(((err>.00005)&valid).sum()),
        max_delta_mm=round(float(np.max(err[valid],initial=0.))*1000.,6))
def backing(d,k,l,b,w):
    tex=d/'staged'/k/(k.split('/')[1]+('_LOD2'if l==2 else '')+'_BaseColor.png')
    buf=np.asarray(Image.open(tex))
    loc=np.array([[1-(i+j+.635)/11,(i+.398)/11,(j+.237)/11]for i in range(11)for j in range(11-i)])
    p=(loc@w.tri).reshape(-1,3)
    n=np.repeat(w.n,len(loc),axis=0)
    i,h,z=b.cast(p,-n)
    good=(i>=0)&(abs(h-.018)<.00006)&((b.n[i]*n).sum(1)>.9999)
    out=dict(n=len(i),miss=int((i<0).sum()),offset_or_normal=int((~good).sum()),span_m=np.round(np.percentile(h[i>=0],[0,50,100]),7).tolist())
    for dt in ['f4','f2']:
        uv=(b.uv.astype(dt).astype('f8')[i[good]]*z[good,:,None]).sum(1)
        pix=sample(buf,uv,'BaseColor',False)[:,:3]
        d=np.linalg.norm(pix-[29.,35.,35.],axis=1)
        out[dt]=dict(beyond_4=int((d>4.).sum()),peak_error=round(float(d.max(initial=0)),6),
             median_rgb=np.round(np.median(pix,axis=0),3).tolist() if len(d)else None)
    return out
def contact(m,x,y,z,Z):
    upward=soup(m.tri[m.n[:,2]>.02])
    i,h,_=trace(upward,np.c_[x,y,y*0+Z+.001],[0,0,-1])
    ok=(i>=0)&(Z+.001-h>=z-.00005)
    return dict(n=len(x),contact=int(ok.sum()),overhang=int((~ok).sum()))
def R_checks(m,l):
    r={}
    ys=[-23.784,-23.394,-23.004,-22.614,-22.224,-21.834,-20.734]
    top=[.18,.33,.48,.63,.78,.93]
    upward=soup(m.tri[m.n[:,2]>.9999])
    forward=soup(m.tri[m.n[:,1]<-.9999])
    for j,(y,Y,z)in enumerate(zip(ys,ys[1:],top)):
        a,b=grid(-2.30,2.30,y,Y,101,26)
        r['tread'+str(j)]=check(upward,np.c_[a,b,b*0+1.015],[0.,0.,-1.],1.015-z)
        a,b=grid(-2.30,2.30,0 if not j else top[j-1],z,93,9)
        r['riser'+str(j)]=check(forward,np.c_[a,b*0-24.,b],[0.,1.,0.],24.+y)
    if l!=2:
        x,y=grid(-1.499,1.499,-20.734,-20.314,90,20)
        r['threshold']=check(upward,np.c_[x,y,y*0+1.015],[0,0,-1],.085)
    if l==2:
        # Original: a panel 24 mm ahead of the wall. Current: the same
        # X/Z opening and timber material sampled directly on the wall.
        dy=-20.758 if np.any(np.max(abs(forward.tri[:,:,1]+20.758),axis=1)<.00004)else -20.734
    else:dy=-20.314
    mask=np.max(abs(forward.tri[:,:,1]-dy),axis=1)<.00004
    x,z=grid(-1.48,1.48,1.03,3.28,85,57)
    r['door_plane']=check(soup(forward.tri[mask]),np.c_[x,z*0-23.86,z],[0.,1.,0.],23.86+dy)
    for x in [-21.,0.,21.]:
        Z,h=(5.63,4.1)if x else(6.88,3.6)
        a,b=grid(x-h,x+h,-22.334,-20.734,87,25)
        r['balcony'+str(x)]=check(upward,np.c_[a,b,b*0+Z+.19],[0,0,-1],.19)
    for j in range(8):
        t=np.pi/4*(j+.5);x=4.8+1.35*np.cos(t);y=-20.134+1.35*np.sin(t)
        a,b=grid(x-.198,x+.198,y-.198,y+.198,24,24)
        r['turret'+str(j)]=check(upward,np.c_[a,b,b*0+29.4],[0,0,-1],.475)
        # Each cap overhangs the octagon. Compare the supported part at
        # its own bottom (28.175 m), including the existing 25 mm seat.
        a,b=grid(x-.1998,x+.1998,y-.1998,y+.1998,40,40)
        r['seat'+str(j)]=contact(m,a,b,28.175,28.201)
    for x in [-21.,21.]:
        for y in [-20.734,3.266]:
            tag='cross%.2f/%.3f'%(x,y)
            cy=y+np.sign(y)*(.05 if l==2 else .15)
            x0,y0=grid(x-.1,x+.1,cy-.1,cy+.1,40,40)
            r[tag]=contact(m,x0,y0,23.01 if l==2 else 23.2,23.39)
            if l==2:
                # The near and middle FBX have a projecting moulding here.
                a,b=grid(-.088,.088,.014,.046,51,11)
                sloping=soup(m.tri[(m.n[:,2]>.46)&(m.n[:,2]<.85)])
                r['slope'+tag]=check(sloping,np.c_[a+x,y-b*np.sign(y),a*0+23.29],[0,0,-1],.09+abs(a)*7.9/6.)
    return r
def E_checks(m,l):
    r={}
    x,y=grid(-24.83,-21.10,-8.915,-5.585,80,64)
    r['head']=check(m,np.c_[x,y,y*0+.07],[0,0,1],4.13)
    y,z=grid(-8.915,-5.585,.015,4.18,65,63)
    r['under']=check(m,np.c_[y*0-25.,y,z],[1,0,0],None,3.84)
    for j in range(5):
        x=-8.85+5*j
        a,z=grid(-.045,.045,.011,4.491,15,23)
        c=.287 if j==0 else -.287 if j==4 else 0
        r['pier'+str(j)]=check(m,np.c_[x+a+c,a*0-1.60,z],[0,-1,0],1.05)
        if j==4:continue
        a,z=grid(x+.36,x+4.64,.011,2.961,51,23)
        r['bay'+str(j)]=check(m,np.c_[a,a*0-1.60,z],[0,-1,0],None,2.37)
    x,y=grid(-6.872,-2.828,-18.472,-18.283,127,19)
    r['threshold']=check(m,np.c_[x,y,x*0+.362],[0,0,-1],.012)
    for j,(a,b) in enumerate([(-19.1,-10.6),(-6.35,2.65),(11.65,20.65)]):
        x,y=grid(a+.03,b-.03,-18.28,-18.25,227,13)
        pts=np.c_[x,y,x*0+15.95]
        i,h,_=trace(m,pts,[0,0,1])
        front,_,_=trace(m,pts,[0,-1,0])
        back=(i>=0)&(m.n[i,2]>.001)
        r['gable'+str(j)]=dict(n=len(i),miss=int((i<0).sum()),reversed=int(back.sum()),open_front_reverse=int((back&(front<0)).sum()),
                flush=int(np.sum((i>=0)&(abs(h-.05)<.00005)&(m.n[i,2]<-.999))))
    for j,v in enumerate(np.array([[0,-1,0],[0,1,0],[-1,0,0],[1,0,0]])):
        u=np.array([-v[1],v[0],0])
        a=np.repeat((np.arange(700)+.417)/100-3.5,3)
        b=np.tile([3.31,3.50,3.69],700)
        p=[21.15,-4.25,26.]+u*a[:,None]+v*b[:,None]
        top=np.where(abs((a+3.5)%1.75-.875)<.375,25.45,24.80)
        r['crest'+str(j)]=check(m,p,[0,0,-1],26.-top)
        # Inside the inner arris (3.28 or 3.29 m) the roof is lower.
        inner=np.linspace(-3.24,3.24,647)
        p=[21.15,-4.25,26.]+u*inner[:,None]+v*3.241
        r['inset'+str(j)]=check(m,p,[0,0,-1],1.90)
    return r
def report(d,k,plan):
    x,y=grid(-27.,27.,-23.8,21.6,769,643)
    cells=sh.contains_xy(plan,x,y);x,y=x[cells],y[cells]
    ref=canonical(readmesh(d,k,0,'_Win').uv)
    rows=[]
    for l,m in enumerate(meshes(d,k)):
        w=readmesh(d,k,l,'_Win')
        ix,g=ground(m)
        feet=check(m,np.c_[x,y,y*0-.04],[0,0,1],.04)
        i,h,_=trace(m,np.c_[x,y,y*0+.02],[0,0,1])
        rows.append(dict(ground_m2=round(g.area,6),ground_delta_m2=round((g^plan).area,6),ground=feet,
          unroofed=int((i<0).sum()),checks=(R_checks if k==R else E_checks)(m,l),
          trim_above_mm=clusters(m.tri,(.001,))[0]['above'],window=backing(d,k,l,m,w),
          triangles=[len(m.t),len(w.t)],uv_equal=ref==canonical(w.uv),edges=classify(m,w)))
    return rows
def compare(old,new):
    x={}
    for k in both:
        plan=outline(old,k)
        x[k]={s:report(f,k,plan) for s,f in [('before',old),('after',new)]}
    return x
if __name__=='__main__':
    res=compare(P(sys.argv[1]),P(sys.argv[2]))
    for k,z in res.items():
        for name,rows in z.items():
            for l,t in enumerate(rows):
                r=t['checks'];print(k,name,l,{i:(s.get('miss',0),s.get('wrong',0),s.get('blocked',0))for i,s in r.items() if any(s.get(g)for g in ('miss','wrong','blocked'))},flush=True)
                print({a:c for a,c in t.items()if a!='checks'})
    savej(sys.argv[3],res)
