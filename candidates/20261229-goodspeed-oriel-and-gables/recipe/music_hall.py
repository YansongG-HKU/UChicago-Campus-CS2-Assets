"""Goodspeed Hall. Fit the ten gables to a common ridge, six reveals and a three-plane bay."""
from building_parts import *
from geo import readmesh,group,key
from anchor_faces import shift
from vertex_move import pierce
from window_match import support
K=key('GoodspeedHall')
def triang(poly):
    assert poly.is_valid and poly.area>0
    tri=sh.get_parts(sh.constrained_delaunay_triangles(poly))
    assert sh.symmetric_difference(sh.union_all(tri),poly).area<1e-8
    return sh.get_coordinates(tri).reshape(-1,4,2)[:,:3]
def winding(tri,n):
    t=np.array(tri,'f8')
    cos=normal(t)@np.array(n)
    assert np.all(abs(cos)>.01)
    t[cos<0]=t[cos<0,::-1]
    return t
def finial(mid,x0,y0):
    # Four extrema and the tip of the existing eight-sided finial.
    ids=np.where((abs(mid.tri[:,:,1].mean(1)-y0)<.24)&(mid.tri[:,:,2].max(1)>22.5))[0]
    p=mid.tri[ids]
    lo,hi=bounds(p)
    assert abs(hi[2]-23.18)<.0001
    ring=np.array([[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]])*.22+np.array([x0,y0,22.9])
    bottom=ring.copy();bottom[:,:2]=(bottom[:,:2]-[x0,y0])*(.14/.22)+[x0,y0]
    bottom[:,2]=22.298
    q=[];peak=[x0,y0,hi[2]]
    for i in range(4):
        j=(i+1)%4
        q.extend([[ring[i],ring[j],peak],[bottom[i],bottom[j],ring[j]],[ring[j],ring[i],bottom[i]]])
    q.extend([bottom[[2,1,0]],bottom[[3,2,0]]])
    return np.array(q)
def refine_edges(items,anchors):
    # Use the same vertices on the two sides of every T-junction of the bay and reveal.
    result=[]
    for tri in items:
        for i in range(3):
            a,b,c=np.roll(tri,-i,axis=0);ab=b-a
            t=(anchors-a)@ab/np.dot(ab,ab)
            inc=(t>.000001)&(t<.999999)&(np.linalg.norm(anchors-a-t[:,None]*ab,axis=1)<1.e-8)
            if not inc.any():continue
            seq=np.vstack([a,anchors[inc][np.argsort(t[inc])],b])
            result.extend([[u,v,c]for u,v in zip(seq,seq[1:])])
            break
        else:result.append(tri)
    return np.array(result)
def build(d,out):
    near,mid,far=[asset(d,K,l)for l in range(3)]
    src,w=fbx(d,K,2,'_Win');g=group(w)
    assert len(w.t)==228 and len(w.groups)==114 and len(far.t)==428
    s=np.unique(near.tri[near.group(12593)].reshape(-1,3),axis=0)
    top=round(float(s[:,2].max()),3)
    assert top==23.735
    c=-.0125;west=-6.6625;east=6.6375;a=-12.65;b=12.65;h=16.8;peak=22.30;dormer=21.
    # A continuous shell, including the returns of the west window jambs.
    xnew=w.p.copy();adjust=[]
    for i,ids in w.groups.items():
        if i>=198:continue
        u=np.unique(w.t[ids])
        side=np.sign(w.n[i,0]);assert abs(w.n[i,0])>.9999
        x=east if side>0 else west
        delta=x+.018*side-w.p[u,0].mean()
        assert abs(delta)<.059
        xnew[u,0]+=delta
        adjust.append([i,float(delta)])
    panel=Mesh(xnew,w.t)
    layers=OrderedDict()
    layers['sole']=planar(triang(sh.box(west,a,east,b)),0,sign=-1)
    ends=sh.Polygon([(0,west),(0,east),(h,east),(peak,c),(h,west)])
    layers['ends']=np.vstack([planar(triang(ends),a,1,-1),planar(triang(ends),b,1,1)])
    chambers=[];returns=[]
    for i in [216,218,220,222,224,226]:
        lo,hi=bounds(w.tri[w.groups[i]])
        assert abs(lo[0]+6.4125)<.0001
        y0,z0=np.round(lo[1:],3)-.006;y1,z1=np.round(hi[1:],3)+.006
        chambers.append(sh.box(y0,z0,y1,z1))
        wall=solid([[y0,z0],[y1,z0],[y1,z1],[y0,z1]],west,-6.3945,0)
        returns.append(wall[normal(wall)[:,0]>-.999999,::-1])
    layers['reveals']=np.vstack(returns)
    # All nine oriel windows retain their existing position, UV and normal.
    face=-7.3495
    def line(i,x):
        n=w.n[i];return round(float((w.tri[i,0]@n-.018-x*n[0])/n[1]),6)
    y0,y1=line(198,west),line(210,west)
    y2,y3=line(198,face),line(210,face)
    bay=solid([[west,y0],[face,y2],[face,y3],[west,y1]],1.2,12.9)
    contact=sh.box(y0,1.2,y1,12.9)
    jambs=sh.union_all(chambers)
    layers['bay']=bay[normal(bay)[:,0]<.9999]
    # Return only the parts that face the adjoining reveal voids.
    layers['seats']=planar(triang(sh.intersection(jambs,contact)),west,0,1)
    roof=[];fronts=[];walls=[]
    for side,x in [(-1,west),(1,east)]:
        notch=[];rim=[]
        for y in (-10.12,-5.06,0.,5.06,10.12):
            lo=np.array([x,y-2.25,h]);hi=np.array([x,y+2.25,h])
            center=np.array([x,y,dormer])
            foot=lo[0]+(dormer-h)/(peak-h)*(c-x)
            apex=np.array([foot,y,dormer])
            notch.extend([lo[:2],apex[:2],hi[:2]]);rim.extend([lo[1:],hi[1:]])
            roof.append(winding([[lo,center,apex],[hi,center,apex]],[0,0,1]))
            fronts.append(winding([[lo,hi,center]],[side,0,0]))
        slope=triang(sh.Polygon([[c,a],[x,a],*notch,[x,b],[c,b]]))
        t=np.dstack([slope,h+(peak-h)*(slope[:,:,0]-x)/(c-x)])
        roof.append(winding(t,[0,0,1]))
        outline=sh.Polygon([[a,0],[a,h],*rim,[b,h],[b,0]])
        if side<0:outline=sh.difference(outline,sh.union(jambs,contact))
        walls.append(planar(triang(outline),x,0,side))
    layers['fronts']=np.vstack(fronts);layers['elevations']=np.vstack(walls);layers['tiles']=np.vstack(roof)
    for layer in ('reveals','bay'):
        layers[layer]=refine_edges(layers[layer],np.unique(layers['seats'].reshape(-1,3),axis=0))
    shell=np.vstack(list(layers.values()))
    # Project the chimney back to the measured ridge location and retain the projecting cap.
    span=[np.array(bounds(mid.tri[mid.group(i)])).round(4) for i in (5529,5539)]
    (lo,hi),(cap,topside)=span
    assert abs(lo[1]-6.356)<.0001 and abs(hi[1]-7.306)<.0001
    hi[2]=cap[2];topside[2]=top
    # Crop the small return under the cap to a bevel. The four outside arrises,
    # shaft width and chimney centre still come directly from the two middle pieces.
    hi[2]-=.042
    shaft=box(lo,hi)
    def corners(l,u,z):
        return np.array([[l[0],l[1],z],[u[0],l[1],z],[u[0],u[1],z],[l[0],u[1],z]])
    r=corners(lo,hi,hi[2]);t=corners(cap,topside,cap[2])
    bead=[]
    for i in range(4):
        z=(i+1)%4
        bead.extend([[r[i],r[z],t[z]],[t[z],t[i],r[i]]])
    layers['tips']=np.vstack([finial(mid,c,v)for v in (a,b)])
    # Share the actual cap width at the base of the sloping top. Keep a
    # shorter square stack, with the measured upper corners and one tapered ring.
    layers['stack']=np.vstack([shaft[normal(shaft)[:,2]<.9999],bead,planar(triang(sh.box(*cap[:2],*topside[:2])),top)])
    layers['stack'][abs(layers['stack'][:,:,2]-cap[2])<.000001,2]=top
    tri=store(out,K,layers)
    mesh=soup(tri);back=support(panel,mesh)
    window=pierce(tri,panel)
    info=dict(triangles=len(tri),aggregate=len(tri)+len(w.t),windows=window,band=back,planes=check(mesh),
        shell=topology(shell.reshape(-1,3),np.arange(shell.size//3).reshape(-1,3)),
        front_y=[y0,y1,y2,y3],adjust=adjust,chimney=np.array(span).tolist())
    print({k:v for k,v in info.items() if k not in ('adjust','chimney')},flush=True)
    assert not any(topology(tri.reshape(-1,3),np.arange(tri.size//3).reshape(-1,3)).values())
    assert len(tri)+len(w.t)<=500
    assert not window['coord_unique'] and not any(back[k]for k in ('no_match_m2','deeper_than_20cm_m2','behind_by_1cm_m2','coplanar_within_1mm_m2'))
    assert not info['planes']['same']['count']
    anchored=tags(tri,(.0005,))[0]
    assert len(np.unique(anchored))==1
    info['change']=shift(src,w,out/'edits'/K/src.name,xnew,True)
    savej(out/'sections.json',info)
class Facade(Bake):
    density={'sole':.23,'ends':.83,'elevations':1.3,'fronts':.9,'reveals':.65,'tiles':1.,'bay':1.1,'seats':.42,'tips':.68,'stack':1.1}
    reach={'elevations':(.34,.74,.20),'fronts':(.25,.63,.13),'reveals':(.084,.24,.32),'ends':(.22,.49,.30),'tiles':(.086,.32,.15),
           'sole':(.014,.16,.45),'tabs':(.35,.72,.22),'stack':(.18,.48,.16),'tips':(.085,.42,.15),'bay':(.34,.67,.16),'seats':(.15,.55,.16)}
def run(d,out,grid=4,side=1024):
    build(d,out)
    if grid:Facade(d,out/'geo',out,K,side,6).apply(grid)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
