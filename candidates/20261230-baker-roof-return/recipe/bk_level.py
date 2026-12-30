"""Entrance grid follows the December 28 Baker frame. All coordinates are local metres."""
from bk_joinery import *
from club_stations import opaque
from masked_views import texture_a
from actual_foot import alpha_grade
from rock_survey import xy
def door(d):
    v=raw(d,K,0)
    a,b,_=v.tri[266]
    n=(b-a)/np.linalg.norm(b-a)
    t=np.array([-n[1],n[0],0.])
    s=np.array([t[1],-t[0],0.])
    p=(a+b)*.5;p[2]=0.
    assert abs(t@t-1.)<.000001
    return p,t,s
def meshgrid(a,b,o,t,s):
    x,y=np.meshgrid(a,b)
    return o+x.reshape(-1,1)*t+y.reshape(-1,1)*s
def compare(a,b):
    hit=(np.isfinite(a)&np.isfinite(b))
    diff=abs(a[hit]-b[hit])
    return dict(both=int(hit.sum()),lost=int((np.isfinite(a)&~hit).sum()),gained=int((np.isfinite(b)&~hit).sum()),
            gt1cm=int((diff>.01).sum()),gt5cm=int((diff>.05).sum()),max_m=round(float(diff.max(initial=0.)),8))
def local(d,source):
    o,t,s=door(source)
    step=meshgrid(-.149+(np.arange(300)+.323)*3.498/300,-.079+(np.arange(29)+.532)*.198/29,o,t,s)
    vertical=np.array([0.,0.,1.])
    portal=meshgrid(-2.736+(np.arange(151)+.721)*8.673/151,.237+(np.arange(97)+.317)*5.795/97,o+.204*s,t,vertical)
    windows=[xy(x+.02,x+2.98,y+.02,y+3.98,15.,139,161)for x,y in [(-24.5,-7.),(-17.5,2.)]]
    top=xy(-39.53,39.53,-29.41,29.41,15.,917,675)
    results=[];previous=None
    for l in range(3):
        m=readmesh(d,K,l);w=readmesh(d,K,l,'_Win')
        mask=texture_a(d,K,l)
        _,foot=opaque(m,mask,step-.117*vertical,vertical,.221,False)
        _,v=opaque(m,mask,step+.147*vertical,-vertical,.149)
        r=dict(n=len(step),missing=int((~np.isfinite(v)).sum()),off_grade=int((abs(foot-.117)>.00008).sum()),
                high_m=round(float((.147-v).max()),8))
        look,dst,_=w.cast(portal,np.broadcast_to(-s,portal.shape))
        ok=(look>=0)&(dst<.39)
        points=portal[ok]-dst[ok,None]*s
        _,rear=opaque(m,mask,points,-s,.208,False)
        _,front=opaque(m,mask,points,s,.342,False)
        field=dict(n=len(portal),hits=len(points),screened=int(np.isfinite(front).sum()),front_lt3mm=int((front<.003).sum()),
                   rear_lt3mm_or_lost=int((~np.isfinite(rear)|(rear<.003)).sum()),least_rear_m=round(float(rear.min()),7),
                   nearest_frame_m=round(float(front.min()),7))
        h={};sky=[]
        for p,name in zip(windows+[top],['west','east','roof']):
            _,z=opaque(m,mask,p,-vertical,20.)
            h[name]=z
            hit=np.isfinite(z)
            sky.append(dict(zone=name,n=len(z),hits=int(hit.sum()),top_m=(15.-np.percentile(z[hit],[100,50,0])).round(6).tolist()))
        h['tread']=v
        if previous is None:previous=h
        tests={k:compare(previous[k],h[k])for k in h}
        print(d,l,'door',r,'compare',tests['tread'],'window',field,'roof',tests['roof'],flush=True)
        results.append(dict(step=r,portal=field,top=sky,vs_near=tests))
    return results
if __name__=='__main__':
    for f in map(P,sys.argv[1:]):
        r=local(f,P('v210c'))
        print(r[2]['vs_near'])
