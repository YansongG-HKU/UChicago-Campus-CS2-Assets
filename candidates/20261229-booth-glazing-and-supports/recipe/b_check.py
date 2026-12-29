from geo import *
from b_posts import K,clusters,topology,classify,soup,test
from uv_match import canonical
from visibility import cover
from palette import sample
from PIL import Image
def flatdir(d):return np.array(d,float)
def trace(obj,p,n):
    return obj.cast(p,np.broadcast_to(n,p.shape))
def grid(x0,x1,y0,y1,n,m,a=.385,b=.422):
    x,y=np.meshgrid(x0+(x1-x0)*(np.arange(n)+a)/n,y0+(y1-y0)*(np.arange(m)+b)/m)
    return x.ravel(),y.ravel()
def backing(d,l,body,w,bands=11):
    tex=P(d)/'staged'/K/('BoothHarperCenter'+('_LOD2'if l==2 else '')+'_BaseColor.png')
    atlas=np.asarray(Image.open(tex))
    loc=np.array([[1-(i+j+.635)/bands,(i+.398)/bands,(j+.237)/bands]for i in range(bands)for j in range(bands-i)])
    p=(loc@w.tri).reshape(-1,3)
    n=np.repeat(w.n,len(loc),axis=0)
    i,h,z=body.cast(p,-n)
    ok=(i>=0)&(h<.15)&((n*body.n[i]).sum(1)>.88)
    out=dict(count=len(p),no_backing=int((~ok).sum()),too_far=int((h>.04).sum()),distance_m=np.round(np.percentile(h[ok],[0,50,100]),7).tolist())
    for key,dt in [('native','f4'),('half','f2')]:
        q=body.uv.astype(dt).astype('f8')[i[ok]]
        uv=(q*z[ok,:,None]).sum(1)
        pix=sample(atlas,uv,'BaseColor',False)
        dv=np.linalg.norm(pix-[56.,64.,68.,255.],axis=1)
        out[key]=dict(non_dark=int((dv>.3).sum()),max_error=round(float(dv.max()),5))
    return out
def steps(m):
    web=(m.n[:,2]>.94)&(m.area>=.15)&(m.tri[:,0,2]<1.56)&(m.tri[:,0,2]>-.004)
    floors=soup(m.tri[web]);result=[]
    for spec in [(-45.72,-44.93,13.2592,19.6592,79,320),(-45.72,-44.87,7.4592,25.4592,43,147),(-50.72,-45.72,7.4592,25.4592,247,49)]:
        x,y=grid(*spec);p=np.c_[x,y,np.full(len(x),2.35)]
        i,h,t=trace(floors,p,[0.,0.,-1.])
        assert np.all((i>=0)&(h<3.))
        result.append(2.35-h)
    return result
def returns(m):
    result={}
    for name,n,k,d in [('south',33,53,[0,-1,0]),('north',33,53,[0,1,0]),('head',27,119,[0,0,1]),('wall',265,43,[1,0,0])]:
        s,t=grid(0.,1.,0.,1.,n,k,.419,.333)
        p={'south':np.c_[-45.72+.85*s,s*0.+13.4092,1.54+2.5*t],
           'north':np.c_[-45.72+.85*s,s*0.+19.5092,1.54+2.5*t],
           'head':np.c_[-45.72+.85*s,13.2342+6.45*t,s*0.+3.875],
           'wall':np.c_[s*0.-46.,-11.2608+39.72*s,4.12+1.47*t]}[name]
        axis=int(np.argmax(np.abs(d)))
        ix,h,_=trace(soup(m.tri[m.n@flatdir(d)<-.99]),p,d)
        ok=(ix>=0)&(h<=1.35)
        result[name]=dict(n=len(ix),miss=int((~ok).sum()),span=np.round(np.percentile(p[ok,axis]+d[axis]*h[ok],[0,50,100]),6).tolist())
    return result
def rails(m):
    group(m)
    upward=(m.n[:,2]>.9999)&(m.area>=.15)&(m.tri[:,0,2]<1.6)&(m.tri[:,0,2]>0)
    floors=soup(m.tri[upward]);r=[]
    for y in [7.4852,16.4592,25.4332]:
        posts=[];rod=[]
        for i,q in m.groups.items():
            if len(q)!=12:continue
            t=m.tri[q];lo,hi=bounds(t)
            if lo[0]>=-45.62 or abs((lo[1]+hi[1])*.5-y)>.078:continue
            if hi[0]-lo[0]>4.9 and hi[2]>2.48 and lo[2]>.924:rod.append(t)
            if hi[0]-lo[0]<.042 and hi[2]-lo[2]>.5:posts.append([*((lo[:2]+hi[:2])*.5),lo[2],hi[2]])
        assert len(rod)==1 and len(posts)==6,(y,len(rod),len(posts))
        top=soup(rod[0])
        x,y0,z0,z1=np.repeat(posts,9,axis=0).T
        a,b=np.tile([[0,0],[.017,0],[-.017,0],[0,.017],[0,-.017],[.008,.008],[-.008,.008],[.008,-.008],[-.008,-.008]],(6,1)).T
        xy=np.c_[x+a,y0+b]
        j,h,_=trace(top,np.c_[xy,z1-.2],[0,0,1])
        k,u,_=trace(top,np.c_[xy,z1+.15],[0,0,-1])
        f,c,_=trace(floors,np.c_[xy,z0+.45],[0,0,-1])
        r.append(dict(centre=y,checks=len(f),head_miss=int(((j<0)|(k<0)|(h>.2001)|(u>.1501)).sum()),base_miss=int(((f<0)|(c>.4501)).sum()),
            max_seat_mm=round(float((.45-c).max()*1000),5)))
    return r
def skylight(m):
    x,y=grid(-14.6304,14.6304,1.8288,31.0896,573,577,.313,.427)
    p=np.c_[x,y,x*0.+25.62]
    i,h,_=trace(m,p,[0,0,-1])
    return np.where(i>=0,25.62-h,np.nan)
def roof_details(d,l,body,glass):
    over=test(glass)
    data={k:dict(count=v["count"],pairwise_m2=v["pairwise_m2"])for k,v in over.items()}
    data['topology']=topology(glass.p,glass.t)
    group(glass)
    data['parts']=len(glass.groups)
    data['grounded_with_body']=clusters(np.vstack([body.tri,glass.tri]))[0]['above']
    if l!=2:return data
    # From four square caps, test the narrow edge where the glass hole ends
    # and the support begins. A roof-only centre spike would fail these.
    supports=[]
    for x in [-7.3152,7.3152]:
        for y in [9.144,23.7744]:
            u=np.linspace(-.401,.401,151)
            perimeter=np.vstack([np.c_[u,u*0+k]for k in (-.4025,.4025)]+[np.c_[u*0+k,u]for k in (-.4025,.4025)])
            p=np.c_[perimeter+[x,y],np.full(len(perimeter),14.45)]
            a,h,_=trace(body,p,[0,0,-1]);b,r,_=trace(glass,p,[0,0,-1])
            # At the lip, the glazing is 40 mm thick in Z.
            ok=(a>=0)&(b>=0)&(abs(h-r)<.04)&(abs(14.45-h-14.1584)<.00004)
            supports.append(dict(x=x,y=y,n=len(p),lost=int((~ok).sum()),peak_delta_m=round(float(abs(h[ok]-r[ok]).max(initial=0)),7)))
    data['supports']=supports
    q=[]
    for axis in [0,1]:
        for pos in [-1.,1.]:
            u=np.linspace(-14.53,14.53,665)
            p=np.zeros((len(u),3));p[:,axis]=pos*14.572;p[:,1-axis]=u;p[:,1]+=16.4592;p[:,2]=25.66
            a,h,_=trace(body,p,[0,0,-1]);b,r,_=trace(glass,p,[0,0,-1])
            good=(a>=0)&(b>=0)&(abs(h-r)<.04)
            q.append(dict(axis=axis,side=pos,n=len(a),lost=int((~good).sum())))
    data['ridge']=q
    return data
def recovery(d):
    record=[];profiles=[];routes=[]
    q=readmesh(d,K,0,'_Win')
    for l in range(3):
        b=readmesh(d,K,l);w=readmesh(d,K,l,'_Win');g=readmesh(d,K,l,'_Gls')
        s=steps(b);routes.append(s)
        profiles.append(skylight(g))
        result=dict(placements=returns(b),entrance=[int(len(t))for t in s],
             unsupported_landing=[int((abs(x-1.53)>.0001).sum())for x in s[:2]],
             stair_max_m=round(float(abs(s[2]-routes[0][2]).max()),7),
             stair_mean_m=round(float(abs(s[2]-routes[0][2]).mean()),7),
             backing=backing(d,l,b,w),edges=classify(b,w),shared_uv=canonical(w.uv)==canonical(q.uv),
             vault=roof_details(d,l,b,g))
        if l<2:result['rails']=rails(b)
        bb=soup(np.vstack([b.tri,w.tri,g.tri]))
        _,z,_=cover(bb,N=480,num=18,el=(.5,6,18,36,60,84))
        result['backs']=[int(x.sum())for x in np.split(z,[len(b.t),len(b.t)+len(w.t)])]
        record.append(result)
        print(d.name,l,result['backing'],result['backs'],result['edges']['interior'],result['vault']['grounded_with_body'],flush=True)
    return record,profiles
def compare(before,after):
    runs,old=recovery(before)
    r,new=recovery(after)
    checks=[]
    x,y=grid(-14.6304,14.6304,1.8288,31.0896,573,577,.313,.427)
    middle=(abs(x)<14.5704)&(abs(y-16.4592)<14.5704)
    for a,b in zip(old,new):
        same=np.isfinite(a)&np.isfinite(b)
        checks.append(dict(n=len(a),valid=int(same.sum()),mismatch=int((np.isnan(a)!=np.isnan(b)).sum()),
            clear_peak_m=round(float(abs(a[same&middle]-b[same&middle]).max()),8),peak_m=round(float(abs(a[same]-b[same]).max()),8),over_1mm=int((abs(a[same]-b[same])>.001).sum())))
    return dict(before=runs,after=r,upper_glass=checks)
