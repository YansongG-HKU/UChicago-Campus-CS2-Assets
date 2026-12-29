from geo import *
from visibility import cover
from support_scan import clusters
from precision import overlap
from edge_class import impacts
from components import topology
K=key('MansuetoLibrary')
def cast(q,ori,d):
    obj=readmesh(d[0],K,d[1]);glass=readmesh(d[0],K,d[1],'_Gls')
    D=np.broadcast_to(ori,q.shape)
    i,z,u=obj.cast(q,D)
    if not glass:return z,np.zeros(len(q),bool)
    j,h,v=glass.cast(q,D)
    return np.minimum(z,h),h<z
def entry(d,l,debug=False):
    at=d,l
    xs,ys=np.meshgrid(np.linspace(-1.818,1.818,303),np.linspace(5.893,8.278,487))
    x=xs.ravel();y=ys.ravel();p=np.c_[x,y,y*0+8.]
    goal=np.maximum(3.4425,4.2122+(2.50399-4.21220)*(y-5.9143)/(7.7358-5.9143))
    h,g=cast(p,[0.,0.,-1.],at)
    z=8.-h;delta=(z-goal)
    def rel(axis,where):
        return np.round([axis[where].min(),axis[where].max()],5).tolist() if where.any()else []
    def audit(i):
        return dict(n=int(i.sum()),glass=int(g[i].sum()),low_10cm=int((i&(delta<-.1)).sum()),high_20cm=int((i&(delta>.20)).sum()),
            missed=int((i&~np.isfinite(z)).sum()),max_abs_m=round(float(np.abs(delta[i&np.isfinite(z)]).max(initial=0)),6),
            p99_abs_m=round(float(np.quantile(abs(delta[i]),.99)),6))
    low=delta<-.10
    info=dict(total=audit(x<10),untrimmed_x_range=rel(x,low),untrimmed_y_range=rel(y,low),
      inside=audit((abs(x)<1.75)&(y>6.)&(y<8.1)))
    if debug:
        print(l,info['total'],info['untrimmed_x_range'],info['untrimmed_y_range'],flush=True)
        print('y',Counter(y[low].round(2)).most_common(4))
    info['side']=[]
    for sign in [-1,1]:
        yy,zz=np.meshgrid(np.linspace(6.868,8.21,263),np.linspace(2.028,3.36,207))
        inside=zz>4.21220+(2.50399-4.21220)*(yy-5.9143)/(7.7358-5.9143)+.025
        q=np.c_[np.full(inside.sum(),sign*4.),yy[inside],zz[inside]]
        hh,gg=cast(q,[-sign,0.,0.],at)
        bad=hh>2.25
        rr=dict(n=len(q),glass=int(gg.sum()),past_inside=int(bad.sum()),miss=int(np.isinf(hh).sum()),y=rel(q[:,1],bad),z=rel(q[:,2],bad))
        if debug:print('side',rr,'y',Counter(q[bad,1].round(2)).most_common(3))
        info['side'].append(rr)
    return info
def bottom(d,l):
    x,y=np.meshgrid(np.linspace(-2.271,2.271,173),np.linspace(8.21,27.97,243))
    p=np.c_[x.ravel(),y.ravel(),np.full(x.size,-1.)];m=readmesh(d,K,l)
    v,h,_=m.cast(p,np.broadcast_to([0.,0.,1.],p.shape))
    return dict(n=len(p),miss=int((v<0).sum()),not_ground=int((abs(h-1.)>.0005).sum()))
if __name__=='__main__':
 for d in sys.argv[1:]:
   for l in range(3):
      print(d,l,bottom(d,l));entry(d,l,True)
