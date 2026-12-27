"""Independent probes of the actual reopened FBX. All coordinates in local metres."""
from replay_probes import cast,measure,down
from window_match import data,support,measures
from mesh_choice import mesh,combine
from rays import Mesh,points
from trim import check_points
from review import j,save
from pathlib import Path
import sys,numpy as np
def stairs(geo,mid,k):
    kent=k.endswith('KentHall')
    h,n,y=(4.4,26,-11.)if kent else (6.4,38,-10.)
    x=1.5+.28*(np.arange(n)+.5)
    x=np.r_[-x,x]
    levels=np.tile((n-np.arange(n))*h/n,2)
    a,b=[down(m,x,y-1.54,h+.3)for m in (mid,geo)]
    assert np.max(abs(a-levels))<.001
    r=measure(b,a)
    assert r['miss']==0 and r['max_m']<.086,r
    panel=measure(down(geo,np.linspace(-1.49,1.49,93),y-1.42,h+1.),h)
    assert not panel['miss'] and panel['max_m']<.001
    Y=(-8 if kent else -6.2)+.33*(np.arange(6)+.48)
    X=np.linspace(-1.3,1.3,67)
    q=np.array(np.meshgrid(X,Y)).reshape(2,-1)
    a,b=[down(m,*q,h+1.15)for m in (mid,geo)]
    approach=measure(b,a)
    s=dict(side_treads=r,landing=panel,original_per_side=n,far_per_side=int(len(np.unique(np.round(down(geo,x,y-1.54,h+.3),4)))),
           upper_flight=approach,upper_tread_middle_z_m=np.round(a.reshape(6,-1)[:,33],4).tolist(),upper_tread_far_z_m=np.round(b.reshape(6,-1)[:,33],4).tolist())
    if kent:
        xx=np.array([-5.9,-2.4,2.4,5.9])
        # Horizontal rays at 200 elevations across the shaft. The support is
        # continuous from deck to beam on all four column centre lines.
        pos=np.array(np.meshgrid(xx,np.linspace(4.404,15.546,200))).reshape(2,-1).T
        hit=cast(geo,np.column_stack([pos[:,0],np.full(len(pos),-9.),pos[:,1]]),[0,1,0])
        seen=np.isfinite(hit[:,1])&(hit[:,1]<-7.7)
        assert seen.all()
        s['columns_between_platform_and_beam']=dict(samples=len(hit),hits=int(seen.sum()),z_range_m=[4.404,15.546])
    return s
def ring_test(mid,far):
    out={}
    for x in (-5.,5.):
        angle=(np.arange(144)+.5)*2*np.pi/144
        radius=np.linspace(.001,2.62,32)
        a,r=np.meshgrid(angle,radius)
        X=x+r*np.cos(a);Y=-1.+r*np.sin(a)
        a1,a2=[down(m,X,Y,57.0)for m in (mid,far)]
        out[str(x)]=dict(relative=measure(a2,a1),peak=measure(down(far,x,-1.,57.),56.65))
        assert not out[str(x)]['relative']['miss']
    y=-11.80+np.arange(6)*.35+.13
    X,Y=np.meshgrid(np.linspace(-2.7,2.7,52),y)
    step=measure(down(far,X,Y,1.04),down(mid,X,Y,1.04))
    assert not step['miss'] and step['max_m']<.0001
    out['six_treads']=step
    return out
def mansueto(old,new,k,name):
    def body(src,suffix):return mesh(src/'cache'/k/(name+suffix+'.fbx.npz'))
    mid=Mesh(*combine([body(old,'_LOD1'),body(old,'_LOD1_Gls')]))
    prior=Mesh(*body(old,'_LOD2'));final=Mesh(*body(new,'_LOD2'))
    # Measure inside the glass line and separately the full elliptical foundation.
    center=np.array([0.,-8.71975]);a,b=np.meshgrid(np.arange(-38.,38.,.12)+.029,np.arange(-20,20.,.12)+.056)
    off=np.column_stack([a.ravel(),b.ravel()])
    under=off[np.linalg.norm(off/[36.576,18.288],axis=1)<.998]+center
    base=np.column_stack([under,np.full(len(under),-1.)])
    lo=[cast(m,base,[0.,0.,1.])[:,2] for m in (mid,prior,final)]
    scores=[]
    for z in lo:scores.append(dict(contacts=int((abs(z)<.001).sum()),samples=len(z)))
    assert scores[-1]['contacts']==scores[-1]['samples']
    z=[down(m,*under.T,15.)for m in (mid,prior,final)]
    radii=(np.arange(1440)+.47)*np.pi*2/1440
    pos=np.stack([np.cos(radii),np.sin(radii)],1)*[37.726,19.438]
    start=np.c_[pos*1.25+center,np.full(len(pos),.014)]
    ray=np.c_[-pos,np.zeros(len(pos))]
    pts=[cast(m,start,ray) for m in [mid,final]]
    e=np.linalg.norm(pts[1]-pts[0],axis=1)
    assert np.isfinite(e).all()
    def profile(arr):
        good=np.isfinite(arr)&np.isfinite(z[0])
        return dict(samples=len(arr),unpaired=int((~good).sum()),z_abs_p50_p90_p99_m=np.percentile(abs(arr[good]-z[0][good]),[50,90,99]).round(5).tolist())
    return dict(contacts_mid_old_new=scores,top_before=profile(z[1]),top_after=profile(z[2]),outer_wall_rays=len(radii),
         outer_wall_delta_p95_max_m=np.percentile(e,[95,100]).round(6).tolist())
def run(old,root,out):
    for k,r in j(root/'index.json').items():
        name=r['base'];unit=k.split('/')[-1]
        if unit=='MansuetoLibrary':s=mansueto(old,root,k,name)
        elif unit in ('PupinHall','KentHall','PhilosophyHall'):
            near,wn=data(root/'cache',k,name,0)
            mid,wm=data(root/'cache',k,name,1)
            far,w=data(root/'cache',k,name,2)
            prior,wp=data(old/'cache',k,name,2)
            s=ring_test(mid,far) if unit=='PupinHall' else stairs(far,mid,k)
            s.update(old_to_near=measures(wp,wn),far_to_near=measures(w,wn),near_to_far=measures(wn,w),
                     support=support(w,far))
            p,n,mass=points(w,check_points());idx,d,_=far.closest(p,n,cutoff=2.,angle=.7)
            s.update(window_detail=dict(samples=len(d),unmatched=int((idx<0).sum()),behind_by_1cm=int(((idx>=0)&(d>.01)).sum()),
                     backing_distance_p05_p50_p95_m=np.percentile(-d[idx>=0],[5,50,95]).round(6).tolist()))
        else:continue
        save(out/(k+'.json'),s)
        print(k,str(s)[:490],s.get('window_detail',''),flush=True)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
