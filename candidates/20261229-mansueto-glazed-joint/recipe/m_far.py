"""Exterior only. Reuse the native dome UV projection and bake the bridge at its real terminal position."""
from m_dome import *
from PIL import Image
from building_parts import planar
import shapely as sh
YMAX=27.98025
YSTART=6.28
def zup(t,axis,sign):
    a=np.array(t,float)
    flip=normal(a)[:,axis]*sign<0
    a[flip]=a[flip,::-1]
    return a
def banner(t,dim,min0,extent,uv0,pixels):
    return np.array(uv0)[None,None]/1024.+(t[:,:,dim]-min0)/extent*pixels/1024.
def crop(k):
    return {'right':([24,824],[348,51]),'left':([24,914],[348,51]),
       'roof':([401,824],[348,68]),'end':([405,917],[76,58])}[k]
def connect(a):
    # Re-use the two measured intersection points on the old footprint. The centre
    # point is 64 mm farther forward than the ends of the contact line.
    at=a.tri[a.group(0)].copy()
    assert len(at)==470 and abs(at[:,:,2].max()-10.668)<.0001
    at[abs(at[:,:,2])<.0001,2]=0.
    p=np.unique(at.reshape(-1,3),axis=0)
    base=p[p[:,2]==0.]
    vertex=base[base[:,1].argmax()]
    end=base[(base[:,0]>1.)&(base[:,1]>10.5)]
    assert len(end)==1
    e=vertex[1]+2.275*(end[0,1]-vertex[1])/end[0,0]
    def pt(x,y,z):return [x,y,z]
    f=YMAX
    # The five-sided bottom connects along both straight segments of the dome rim.
    A=[-2.275,e,0.];B=vertex.tolist();D=[2.275,e,0.];E=[2.275,f,0.];F=[-2.275,f,0.]
    floor=zup([[A,F,B],[F,E,B],[E,D,B]],2,-1)
    # Keep the width of the 4.55 m plinth, the 4.10 m window plane at its base
    # and the 4.26 m frame at the upper edge. The buried end has no cap.
    gi=[floor]
    # Taper the least visible edge of the plinth and spend the four free triangles
    # on the 3.63 m insertion and its repeated offsets behind the wide front.
    for s in [-1,1]:
        a0=[s*2.275,e,0.];b0=[s*2.275,f,0.]
        g0=[s*2.05,f,.32];h0=[s*2.05,Y-.049,.32]
        gi.append(zup([[a0,b0,g0],[a0,g0,h0]],0,s))
    bb=np.vstack(gi)
    modules={}
    step=Y-.049
    for s,k in [(-1,'left'),(1,'right')]:
        a0=[s*2.05,step,.32];b0=[s*2.05,f,.32];c0=[s*2.13,f,3.48];d0=[s*2.13,step,3.48]
        u0=[s*1.8148,step,3.48];v0=[s*1.8148,YSTART,3.48]
        v=zup([[a0,b0,c0],[a0,c0,d0],[a0,u0,v0]],0,s)
        # The transom return faces the inside (-Y) of the step.
        shoulder=zup([[a0,d0,u0]],1,-1)
        uv=banner(v,[1,2],[YSTART,.32],[f-YSTART,3.16],*crop(k))
        q0=(np.array([858.,543.])+np.array([0.,38.])*(s>0)+np.array([[0.,0.],[24.,1.],[0.,26.]]))/1024.
        modules[k]=(np.vstack([v,shoulder]),np.vstack([uv,q0[None]]))
    roof=[]
    for x,low,high in [(1.8148,YSTART,step),(2.13,step,f)]:
        pulse=np.array([[-x,low,3.48],[x,low,3.48],[x,high,3.48],[-x,high,3.48]])
        roof.extend(pulse[[[0,1,2],[0,2,3]]])
    roof=np.array(roof)
    modules['roof']=(roof,banner(roof,[1,0],[YSTART,-2.13],[f-YSTART,4.26],*crop('roof')))
    outline=[(-2.275,0.),(2.275,0.),(2.05,.32),(2.13,3.48),(-2.13,3.48),(-2.05,.32)]
    pieces=sh.get_coordinates(sh.get_parts(sh.constrained_delaunay_triangles(sh.Polygon(outline)))).reshape(-1,4,2)[:,:3]
    endcap=planar(pieces[:,:,::-1],f,1,1)
    modules['end']=(endcap,banner(endcap,[0,2],[-2.275,0.],[4.55,3.48],*crop('end')))
    p=solid([[-.0225,C-.0225],[.0225,C-.0225],[0.,C+.0225]],10.654,10.7605)
    crown=p[normal(p)[:,2]>-.95]
    assert len(crown)==7
    allnew=np.vstack([bb,*[v[0]for v in modules.values()],crown])
    assert len(allnew)==30
    t=np.vstack([at,allnew])
    q=a.q.copy();n=a.n.copy()
    q[470+len(bb):493]=np.vstack([v[1]for v in modules.values()])
    n[470:]=flat(allnew)
    # Repack only the base and the trim which previously shared repeated full swatches.
    rim=np.flatnonzero(q[:470].mean(1)[:,0]>.80)
    ii=np.r_[rim,470+np.arange(len(bb))]
    assert len(ii)==217
    slots=np.arange(len(ii))
    ll=np.c_[slots%15,slots//15]*10+[847.,265.]
    q[ii]=(ll[:,None]+6.*project_uv(t[ii]))/1024.
    q[493:]=([848.,720.]+np.arange(7)[:,None,None]*[20.,0.]+14.*project_uv(crown))/1024.
    for dt in ('f4','f2'):
        testq=q.astype('f4').astype(dt).astype('f8')
        ar=np.linalg.det(testq[:,1:]-testq[:,:1])
        assert abs(ar).min()>2.e-9 and (ar*np.linalg.det(q[:,1:]-q[:,:1])>0).all()
        assert overlap(testq)['pairs_gt_1e_minus_9']==0,overlap(testq)
    return t,q,n,modules
def bake(d,a,out,modules,grid):
    start={m:np.asarray(Image.open(a.f.parent/(a.stem+'_'+m+'.png'))).copy()for m in ('BaseColor','ControlMask','Emissive','MaskMap','Normal')}
    b=readmesh(d,K,1);g=readmesh(d,K,1,'_Gls')
    logs={}
    for k in modules:
        (x,y),(w,h)=crop(k)
        U,V=np.meshgrid(np.arange(-7,w+7),np.arange(-7,h+7))
        store=np.zeros((*U.shape,3))
        for i in range(grid):
            for j in range(grid):
                u=np.clip((U.ravel()+(i+.5)/grid)/w,0.,1.)
                v=np.clip((V.ravel()+(j+.5)/grid)/h,0.,1.)
                yy=YSTART+u*(YMAX-YSTART)
                if k in ('right','left'):
                    sign=1. if k=='right'else -1.
                    pts=np.c_[u*0+sign*2.38,yy,.32+v*3.16];dr=[-sign,0.,0.]
                elif k=='roof':
                    pts=np.c_[4.26*v-2.13,yy,u*0+3.69];dr=[0.,0.,-1.]
                else:
                    pts=np.c_[u*4.55-2.275,u*0+YMAX+.37,3.48*v];dr=[0.,-1.,0.]
                r=np.broadcast_to(dr,pts.shape);ix,z,wt=b.cast(pts,r);ig,dz,_=g.cast(pts,r)
                steel=(z<dz)&(z<.49)
                beton=steel&(pts[:,2]<=.32)
                glass=~steel
                store+=np.stack((steel&~beton,beton,glass),1).reshape(*U.shape,3)
        blend=store/grid**2
        logs[k]=dict(steel_base_glass=store.sum((0,1)).astype(int).tolist(),pixels=[w,h],border=7)
        for m,img in start.items():
            tile=img[1023-np.array([123,337,568]),920].astype(float)
            color=blend@tile
            img[1023-(y+V),x+U]=np.rint(color).clip(0,255).astype('u1')
    for name,img in start.items():
        f=out/'edits'/K/(a.stem+'_'+name+'.png')
        prev=np.asarray(Image.open(a.f.parent/f.name))
        assert np.array_equal(prev[219:],img[219:])
        if np.array_equal(prev,img):continue
        Image.fromarray(img).save(f,compress_level=9)
    return logs
def far(d,out,grid=4):
    d=P(d);out=P(out)
    a=asset(d,K,2);t,q,n,mods=connect(a)
    v=soup(t)
    r=topology(v.p,v.t)
    p=test(v);cs=clusters(t)
    H,b,pk=cover(v,N=480,num=18,el=(.5,6,18,36,60,84))
    print(r,'contact',cs[0]['above'],'overlap',p['same']['count'],'back',b.sum(),np.nonzero(b)[0][:15],flush=True)
    rec=a.write(out/'edits',np.arange(len(a.t)),t,q,n,eps=1.e-9)
    log=bake(d,a,out,mods,grid)
    savej(out/'records'/'joint-2.json',dict(export=rec,facade=log,contact=cs,topology=r,planes=p,back_pixels=int(b.sum()),grid=grid))
if __name__=='__main__':far(*sys.argv[1:3])
