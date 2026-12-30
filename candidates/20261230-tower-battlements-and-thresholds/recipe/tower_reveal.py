"""Reverse lining for the far masks on three connected roof parapets.
All dimensional inputs are read from the preceding FBX in its existing frame.
"""
from free_tile import *
from frames_rebate import raw
from panel_alpha import alpha
from surface import topology
from precision import overlap
from planeaudit import test
SHELL={key('HutchinsonCommons'):[20,22,168,170],key('MandelHall'):[186,190,198,202],key('MitchellTower'):[224,226,450,452,458,460,466,468]}
BARS={key('HutchinsonCommons'):[314,318,454,458],key('MandelHall'):[314,328,404,428],key('MitchellTower'):[]}
def inside(d,a):
    i=np.asarray(a.groups[0])
    g=a.tri[i];n=normal(g)
    assert not any(topology(a.p,a.t[i]).values())
    assert len(g)==60 and alpha(d,a.k,2)[1][i].min()==1.
    # Verify every wall and the cap from 18m upwards. No internal opening can reach this interval.
    lo,hi=bounds(g)
    counts=[]
    for s in range(2):
        for sign,edge in ((-1,lo[s]),(1,hi[s])):
            f=(n[:,s]*sign>.99999)&(abs(g[:,:,s]-edge).max(1)<.00002)
            proj=sh.union_all(sh.polygons(g[f][:,:,[1-s,2]]))
            slab=sh.box(lo[1-s]+.00004,18.,hi[1-s]-.00004,hi[2]-.00004)
            assert proj.covers(slab),(s,sign,slab.difference(proj).area)
            counts.append(i[f].tolist())
    f=(n[:,2]>.99999)&(abs(g[:,:,2]-hi[2]).max(1)<.00002)
    proj=sh.union_all(sh.polygons(g[f][:,:,:2]))
    assert proj.covers(sh.box(*(lo[:2]+.00004),*(hi[:2]-.00004)))
    counts.append(i[f].tolist())
    exposed=g[:,:,2].max(1)>18.
    for t in g[exposed]:
        assert any((abs(t[:,s]-x)<.00003).all()for s in range(3)for x in [lo[s],hi[s]]),(a.k,t)
    # Use only one horizontal triangle at the buried foot of each spire.
    ids=[275,303,331,359];c=a.tri[ids]
    assert np.all(normal(c)[:,2]<-.99999)
    z=np.minimum(c-np.r_[lo[:2],18.],hi-c).min((1,2))
    assert np.min(z)>.44
    return ids,dict(outer=i.tolist(),cap_and_walls=counts,enclosure_min_m=z.round(7).tolist(),slab_min_m=18.)
class Sheet(Spare):
    def align(self,options):
        p=self.pad;g=getattr(self,"margin",p)
        Z=np.pad(self.bit.cumsum(0,dtype='i4').cumsum(1,dtype='i4'),((1,0),(1,0)))
        for W,H,offX,offY,rate,style in options:
            w,h=W+2*p,H+2*p
            busy=Z[h:,w:]+Z[:-h,:-w]-Z[:-h,w:]-Z[h:,:-w]
            x0=(offX-p)%rate;y0=(offY-p)%rate
            free=busy[y0::rate,x0::rate]==0
            for u,v in zip(*np.where(free)):
                y=int(u*rate+y0);x=int(v*rate+x0)
                if self.tree.query(sh.box(x-g,y-g,x+w+g,y+h+g),predicate='intersects').size:continue
                self.bit[y:y+h,x:x+w]=True
                return x,y,int(W),int(H),style,rate
        raise ValueError(('no usable site',options[0]))
    def find(self,choices):
        x,y,w,h,t,r=self.align([(w,h,0,0,8,'bars')for w,h in choices])
        return x,y,w,h
def lining(a,s,i,step):
    ids=np.array([i,i+1])
    orig=a.tri[ids];ns=normal(orig)
    assert (ns[0]@ns[1])>.99999 and abs(ns[0,2])<.00001
    t=orig[:,::-1,:]-step*ns[:,None,:]
    old=a.q[ids,::-1,:]*s.size
    assert np.array_equal(old,np.rint(old))
    X,Y=map(int,old.min((0,1)));L,T=map(int,np.ptp(old,(0,1)))
    assert L>95 and 14<T<25
    def options():
        for r in (8,4):
            yield L,T,-X-L,Y,r,'mirror_x'
            yield L,T,X,-Y-T,r,'mirror_y'
            yield T,L,Y,X,r,'swap'
            yield T,L,-Y-T,-X-L,r,'swap_both'
    x,y,w,h,style,rate=s.align(list(options()))
    p=s.pad;block={}
    a0,b0=(old-[X,Y]).transpose(2,0,1)
    if style=='mirror_x':u,v=L-a0,b0
    if style=='mirror_y':u,v=a0,T-b0
    if style=='swap':u,v=b0,a0
    if style=='swap_both':u,v=T-b0,L-a0
    q=(np.stack([u,v],2)+[x+p,y+p])/s.size
    assert not np.any(unsafe(q))
    for role in ROLES:
        src=np.asarray(Image.open(texture(a,role)))[::-1]
        from_x,from_y=np.meshgrid(np.arange(X-p,X+L+p),np.arange(Y-p,Y+T+p))
        D=src[from_y%s.size,from_x%s.size].copy()
        if style=='mirror_x':D=D[:,::-1]
        if style=='mirror_y':D=D[::-1]
        if style.startswith('swap'):D=D.transpose(1,0,2)
        if style=='swap_both':D=D[::-1,::-1]
        if role=='Normal':
            if style=='mirror_x':D[:,:,0]=255-D[:,:,0]
            if style=='mirror_y':D[:,:,1]=255-D[:,:,1]
            if style.startswith('swap'):D[:,:,:2]=D[:,:,1::-1].copy()
            if style=='swap_both':D[:,:,:2]=255-D[:,:,:2]
        assert D.shape[:2]==(h+2*p,w+2*p)
        block[role]=D.reshape(-1,D.shape[2])
    rec=dict(label='inside-'+str(i),x=x,y=y,side=[w,h],pad=p,style=style,alignment=rate,source=[X,Y,L,T])
    s.entries.append((rec,block))
    return t,q
def bars(a,s,start):
    ids=a.group(start,start+2)
    assert len(ids)==4
    t=a.tri[ids]
    H=a.k.endswith('HutchinsonCommons')
    i=0 if H else 1
    W,V,band=(184,32,24)if H else (164,56,16)
    lo,hi=bounds(t);L=hi[i]-lo[i]
    assert hi[1-i]-lo[1-i]<.00001 and abs((hi[2]-lo[2])-(2.532 if H else 6.59))<.01
    assert np.min(normal(t)@normal(t)[0])>.999999
    assert abs(t[:2,:,i].min()-lo[i])<.00002
    width=np.ptp(t[:2,:,i])/L
    assert abs(width*W-band)<.05 and abs(np.ptp(t[2:,:,i])/L-width)<.00006
    new=t[:2].copy()
    new[:,:,i][new[:,:,i]>lo[i]+.06]=hi[i]
    param=(new[:,:,[i,2]]-lo[[i,2]])/(hi-lo)[[i,2]]
    flip=np.linalg.det(param[0,1:]-param[0,0])<0.
    uv=param.copy()
    if flip:uv[:,:,0]=1.-uv[:,:,0]
    def shade(u,v,M,w,h):
        z=1.-u if flip else u
        ix=np.where(z<.5,0,1)
        x=np.clip(np.where(ix==0,z/width,1.-(1.-z)/width),.0005,.9995)
        y=np.clip(v,.0005,.9995)
        index=np.zeros(len(ix),int)-1
        bary=np.zeros((len(ix),3))
        for num in range(4):
            basis=(t[num][:,[i,2]]-t[(num//2)*2:(num//2)*2+2][:,:,[i,2]].min((0,1)))/[np.ptp(t[(num//2)*2:(num//2)*2+2,:,i]),hi[2]-lo[2]]
            q=(np.stack((x,y),1)-basis[0])@np.linalg.inv(basis[1:]-basis[0])
            b=np.c_[1.-q.sum(1),q]
            ok=(ix==num//2)&(np.min(b,1)>-.000015)
            index[ok]=ids[num];bary[ok]=b[ok]
        assert min(index)>=0
        data=material(a,index,bary,M)
        assert data['BaseColor'][:,3].min()>=250
        data['BaseColor'][:,3]=encode(255.*(np.minimum(u,1.-u)*w<band))
        return data
    q=s.add('pair-'+str(start),new,uv,[(W,V)],shade)
    return new,q,dict(face_ids=ids.tolist(),range_m=rounded([lo,hi]),fraction=float(width),pixels=band)
def make(d,k,out,step=.000038,pad=None):
    a=raw(d,k,2)
    trace=dict(bars=[],offset_m=step)
    removed=[int(i)for g in BARS[k]for i in a.group(g,g+2)]
    if not removed:removed,trace['host']=inside(d,a)
    keep=~np.isin(np.arange(len(a.t)),removed)
    if pad is None:pad=5 if k.endswith("HutchinsonCommons")else 6
    guard=4 if k.endswith("HutchinsonCommons")else pad
    sheet=Sheet(a,a.q[keep],1024,guard)
    sheet.margin=guard;sheet.pad=pad
    tri=[];uv=[];sections=[]
    for i in SHELL[k]:
        t,q=lining(a,sheet,i,step)
        tri.extend(t);uv.extend(q);sections.extend([i]*2)
    for g in BARS[k]:
        t,q,r=bars(a,sheet,g)
        trace['bars'].append(r)
        tri.extend(t);uv.extend(q);sections.extend([g]*2)
    trace.update(removed=removed)
    t=np.array(tri);q=np.array(uv)
    coord=np.vstack([a.q[keep],q])
    assert len(coord)<=500
    for u in ['f2','f4']:
        n=overlap(coord.astype(u).astype('f8'))['pairs_gt_1e_minus_9']
        assert not n,(n,k)
    print(k,len(coord),[(r['label'],r['side'],r.get('alignment'))for r,h in sheet.entries],flush=True)
    if out is None:return
    trace['output']=a.write(out/'edits',removed,t,q,flat(t),sections=sections,eps=1.e-8)
    trace['material']=sheet.save(out/'edits')
    savej(out/'records'/k/'inside.json',trace)
if __name__=='__main__':
 for k in sys.argv[3:]or SHELL:make(P(sys.argv[1]),key(k),P(sys.argv[2])if sys.argv[2]!='-' else None)
