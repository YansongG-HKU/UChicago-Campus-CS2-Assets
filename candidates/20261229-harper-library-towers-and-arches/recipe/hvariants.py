from hfar import *
def make_side(x,g,body,ys=True,rear=True,xs=2,taper=.82,half=False):
    t,b,p=frame(x,g)
    backing={};units=by_group(g)
    for axis in (0,1):
        for sign in (-1,1):
            plane=b(21588)[0][axis]*(-sign)
            where=(abs(body[:,:,axis]-plane)<1.e-6).all(1)&(normal(body)[:,axis]*sign>.999999)
            backing[axis,sign]=sh.union_all(sh.polygons(np.delete(body[where],axis,axis=2)))
    def contact(tri,ax,sign,plane):
        nearest=(abs(tri[:,:,ax]-plane)<1.e-6).all(1)
        back=sh.union_all(sh.polygons(np.delete(tri[nearest],ax,axis=2)))
        assert back.area>0 and (back-backing[ax,sign]).area<1.e-6,(ax,plane,back.area)
        return tri[~nearest]
    cuts=[]
    if ys:
        for i in [26670,26720,26770,32813,32863,32913,48670,48720,48770,54813,54863,54913]:
            u,v=b(i)
            if i in (32863,54863):continue
            tail=1 if u[1]>0 else -1
            high=np.max(abs(t(i)[:,:,1]));end=np.max(abs(t(i)[t(i)[:,:,2]>26.,1]))
            start=abs(b(21588)[0][1])
            end=taper*end+(1.-taper)*high
            shape=[(tail*y,z)for y,z in [(start,0.),(high,0.),(end,v[2]),(start,v[2])]]
            f=extract(prism(shape,u[0],v[0],0))
            cuts.append(contact(f,1,tail,start*tail))
    if rear:
        for i in (32863,54863):
            u,v=b(i)
            _,top=b(i+10)
            top1,p2=b(36964)
            end=p2[1];low=top1[2]
            z=extract(prism([(end,low),(v[1],low),(b(i+26)[1][1]-.06,p2[2]),(end,p2[2])],u[0],v[0],0))
            eq=(abs(z[:,:,1]-end)<1.e-6).all(1)
            assert eq.sum()==2
            cuts.append(z[~eq])
    a,b1=b(21588)
    for side in (41370,63370):
        ids={0:[],1:[2],2:[0,4],3:[0,2,4],4:[0,1,3,4],5:[0,1,2,3,4]}[xs]
        for i in ids:
            lo,hi=b(side+i*6);s=-1 if lo[0]<0 else 1
            plane=abs(a[0])*s
            if s>0:lo[0]=plane
            else:hi[0]=plane
            cuts.append(contact(extract(cub(*lo,*hi)),0,s,plane))
    return np.vstack(cuts)if cuts else np.empty((0,3,3))
