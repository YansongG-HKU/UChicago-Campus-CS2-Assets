from m_probes import *
def sidewall(d,l):
 out=[]
 for s in [-1,1]:
    y,z=np.meshgrid(np.linspace(8.191,27.974,702),np.linspace(.316,3.479,233))
    q=np.c_[np.full(y.size,s*3.),y.ravel(),z.ravel()]
    h,t=cast(q,[-s,0.,0.],(d,l))
    r=(h>1.25)
    out.append(dict(count=len(r),down=int(r.sum()),open=int((r&~np.isfinite(h)).sum()),glass=int(t.sum()),by_z=[int(k)for k in np.histogram(q[r,2],bins=[0.,.41,3.22,3.322,3.41,4.])[0]]))
 return out
def frontdoor(d,l):
 x,z=np.meshgrid(np.linspace(-2.043,2.043,376),np.linspace(.321,3.418,248))
 q=np.c_[x.ravel(),np.full(z.size,29.),z.ravel()]
 h,t=cast(q,[0.,-1.,0.],(d,l));r=(h>1.25)
 out=dict(count=len(r),down=int(r.sum()),glass=int(t.sum()),open=int((r&~np.isfinite(h)).sum()),by_z=[int(k)for k in np.histogram(q[r,2],bins=[0.,.41,3.14,3.245,3.41,4.])[0]])
 return out
if __name__=='__main__':
 for d in sys.argv[1:]:
    for l in (0,1,2):
      print(d,l,'side',sidewall(d,l)[0],'end',frontdoor(d,l))
def slopes(d,l):
    # Fire from the nominal one-decimetre interior, not the global footprint.
    # Also report grazing openings at the original steel/glass edge; a missing
    # surface is a possible leak and not a conclusion that the whole pane is absent.
    x,y=np.meshgrid(np.linspace(-1.714,1.714,117),np.linspace(5.896,8.226,149))
    x=x.ravel();y=y.ravel()
    h=np.maximum(3.4425,4.2122+(2.50399-4.21220)*(y-5.9143)/(7.7358-5.9143))
    q=np.c_[x,y,h-.14]
    out=[]
    for v in [(.44,0.,1.),(-.44,0.,1.),(0.,.27,1.),(0.,-.27,1.),(.33,.24,1.),(-.33,-.24,1.)]:
        dv=np.asarray(v)/np.linalg.norm(v)
        z,_=cast(q,dv,(d,l))
        out.append(dict(direction=list(v),samples=len(q),beyond_40cm=int((z>.40).sum()),no_hit=int(np.isinf(z).sum())))
    return out
def attachment(d,l):
    body=readmesh(d,K,l)
    glass=readmesh(d,K,l,'_Gls')
    all_t=np.vstack([body.tri,glass.tri]) if glass else body.tri
    connected=clusters(all_t)
    c=[]
    if l==0:
        for x in [-.24,.24]:
            for z in [1.06,1.54]:
                ui,vj=np.meshgrid(np.linspace(-.009,.009,20),np.linspace(-.009,.009,20))
                foot=np.c_[x+ui.ravel(),np.full(ui.size,27.997),z+vj.ravel()]
                a,b,_=body.cast(foot,np.broadcast_to([0.,1.,0.],foot.shape))
                g,t,_=glass.cast(foot,np.broadcast_to([0.,-1.,0.],foot.shape))
                # Probe the two end planes from the interior and along the grip axis.
                hand=foot.copy();hand[:,1]=27.9620
                i,h,_=body.cast(hand,np.broadcast_to([0.,1.,0.],hand.shape))
                gap=h+hand[:,1]-foot[:,1]+t
                live=(i>=0)&(g>=0)&(abs(ui.ravel())+abs(vj.ravel())<.011)
                c.append(dict(x=x,z=z,live=int(live.sum()),bad=int((abs(gap[live])>.0001).sum()),mean_gap_m=round(float(np.mean(gap[live])),7)))
    xx,yy=np.meshgrid(np.linspace(-.008,.008,27),np.linspace(-8.732,-8.717,19))
    q=np.c_[xx.ravel(),yy.ravel(),np.full(xx.size,11.)]
    a,v,_=body.cast(q,np.broadcast_to([0.,0.,-1.],q.shape))
    return dict(all_layers=connected,door=c,cap_points=len(a),cap_height_misses=int((abs(v-.2395)>.0005).sum()))
def targets(d):
    return [dict(roof=entry(d,l),sole=bottom(d,l),sides=sidewall(d,l),doors=frontdoor(d,l),diagonal=slopes(d,l),contact=attachment(d,l))for l in range(3)]
