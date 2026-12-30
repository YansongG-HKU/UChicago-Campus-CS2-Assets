"""Fit the two existing Swift corner bays into the actual shared east wall span.
Do not move the outer footprints, common pivot or the party walls at the cloister."""
from cloister_detail import *
from surface import normal
from components import components
from collections import Counter
# Same six faces of glass in all tiers, including corresponding backing and framing.
JOIN=6.205
B0,B1,B2=4.105,6.505,5.745
A0,A1,A2=5.78833333,8.28833333,6.665
def scale_y(y,main):
    if main:return A1+(y-A1)*(A1-A2)/(A1-A0)
    return B0+(y-B0)*(B2-B0)/(B1-B0)
def eq(x,y,tol=.00005):return abs(x-y)<tol
def cut_junction(a,t,cut,st):
    # The side return (south) and the first bay of the long block (north)
    # share an exact plane for 3 m. Split it halfway. Retain the eastern pier.
    for i in (0,13370 if a.level else 28070):
        q=a.groups[i];v=t[q];x=v[:,:,0];y=v[:,:,1]
        north=i==0
        if north:
            # Shorten internal end panels behind the return.
            hit=((x>22.504)&(y<5.356))&((x.min(1)<21.5)|(y.max(1)<5.356)&(y.min(1)<4.71))[:,None]
            x[hit]=21.855
            sel=(x.min(1)>21.85)&(y.max(1)>5.354)&(y.min(1)<8.30)
            hit=(x>21.85)&sel[:,None]&~eq(y,4.705)
            y[hit&eq(y,5.355)]=JOIN
            y[hit&eq(y,A0)]=A2
        else:
            # Only the exterior end of the return. Its internal leaf and
            # L-shaped roof still run into the spine.
            sel=(x.min(1)>21.85)&(y.max(1)>4.10)&(y.min(1)<7.706)
            hit=sel[:,None]&(x>=21.854)
            y[hit&eq(y,7.705)]=JOIN
            hit=hit&(y>=B0-.0001)&(y<B1+.0001)&~eq(y,JOIN)
            y[hit]=scale_y(y[hit],False)
        t[q]=v
        st['wall_faces']+=int(sel.sum())
    for i,g in sorted(a.groups.items()):
        v=t[g];lo=v.min((0,1));hi=v.max((0,1));w=hi-lo
        x,y,z=lo;dx,dy,dz=w
        if x<21.99 or z>16.65:continue
        if eq(y,3.605) and len(g)==72 or eq(y,3.640) and eq(dy,1.15) and x<22.40:
            cut[g]=True;st['buried_pier_parts']+=1;continue
        if (eq(y,7.465) and len(g)==72) or (eq(y,7.385) and eq(dy,.64)):
            t[g,:,1]-=1.5;st['east_pier_parts']+=1;continue
        if eq(x,22.435) and eq(dx,.30) and dy>12.:
            if y>4.5:
                t[g,:,1]+=np.maximum(JOIN-v[:,:,1],0.)
            else:
                t[g,:,1]-=np.maximum(v[:,:,1]-JOIN,0.)
            st['cornice_ends']+=1;continue
        if not (3.70<y<8.56 and hi[1]<8.62 and hi[2]<15.75):continue
        if dy>3.21:continue
        # Source component ordering separates arch work from the end-wing trim.
        north=i<(13370 if a.level else 28070)
        t[g,:,1]=scale_y(v[:,:,1],north)
        st['north' if north else 'south']+=1
def windows(root,out,l):
    a=Asset(root/'staged',root/'cache',SW,j(root/'index.json')[SW]['base'],l,'_Win')
    t=a.tri.copy();st=Counter()
    for i,g in a.groups.items():
        p=t[g];lo=p.min((0,1));hi=p.max((0,1))
        if not eq(lo[0],22.271):continue
        if not (eq(lo[1],B0) or eq(lo[1],A0)):continue
        t[g,:,1]=scale_y(p[:,:,1],eq(lo[1],A0))
        st['bays']+=1
    assert st['bays']==6
    return finish(a,out,t,np.zeros(len(t),bool),st)
def recut_shaft(a,g):
    """Add only flat reveals below existing panels. Preserve every diagonal
    vertex of the octagon and split its original UV charts by interpolation."""
    u=np.array([11.005,4.605]);d=1.7/np.sqrt(2.)
    ratio=.242/d
    def label(v):
        p=v[:2]-u;return 1 if np.max(abs(p))>1.5 else 0
    def moved(v):
        r=v.copy()
        if label(v):
            i=int(np.argmax(abs(v[:2]-u)))
            r[i]=u[i]+np.sign(v[i]-u[i])*1.7604
        return r
    def tie(v,w):
        if not label(v):v,w=w,v
        assert label(v) and not label(w)
        i=int(np.argmax(abs(v[:2]-u)))
        q=v*(1-ratio)+w*ratio
        q[i]=u[i]+np.sign(v[i]-u[i])*1.751
        return q
    new=[]
    for tri,uv in zip(a.tri[g],a.q[g]):
        q=np.c_[tri,uv];m=list(map(moved,q))
        cap=np.ptp(tri[:,2])<1.e-5
        if cap:
            # Split boundary edges only. Preserve every original cap diagonal.
            faces=[m]
            for j in range(3):
                v,w=q[j-1],q[j]
                if abs(np.linalg.norm(v[:2]-w[:2])-2*1.7*np.sin(np.pi/8))>.00004:continue
                p=tie(v,w)
                for i,f in enumerate(faces):
                    ok=False
                    for k in range(3):
                        if f[k-1] is m[j-1] and f[k] is m[j]:
                            faces[i:i+1]=[[f[k-1],p,f[k-2]],[p,f[k],f[k-2]]]
                            ok=True;break
                    if ok:break
                assert ok
            new.extend(faces)
        else:
            for j in range(3):
                if label(q[j-1])==label(q[j-2])!=label(q[j]):break
            u1,v1,w1=m[j],m[j-2],m[j-1]
            s0,s1=tie(q[j],q[j-2]),tie(q[j],q[j-1])
            new.extend([[u1,s0,s1],[s0,v1,w1],[s0,w1,s1]])
    r=np.asarray(new)
    assert (np.linalg.norm(np.cross(r[:,1,:3]-r[:,0,:3],r[:,2,:3]-r[:,0,:3]),axis=1)>1e-6).all()
    return r[:,:,:3],r[:,:,3:]

def main(root,out,l):
    a=src(root,SW,l);t=a.tri.copy();cut=np.zeros(len(t),bool)
    stat=Counter()
    # Former extra backers: all locations have an opaque coloured leaf
    # already and a dynamic window 6 mm beyond. Prove support on reimport.
    cut[-370:]=True
    stat['extra_backing_triangles']=370
    cut_junction(a,t,cut,stat)
    add=None
    for i,g in sorted(a.groups.items()):
        if cut[g].all():continue
        p=t[g];lo=p.min((0,1));hi=p.max((0,1));w=hi-lo
        x,y,z=lo;dx,dy,dz=w
        if len(g)==28 and eq(dz,20.8):
            cut[g]=True;add=recut_shaft(a,g);stat['shaft']=len(add[0]);continue
        if len(g)==12 and any(eq(dz,v)for v in [1.62,3.52,3.32,4.02]) and (eq(dx,.24)or eq(dy,.24)) and min(dx,dy)<.21:
            ax=int(eq(dx,.24))
            t[g,:,ax]+=np.sign(p[:,:,ax]-(lo[ax]+hi[ax])*.5)*.006
            stat['jambs']+=1
        if len(g)==12 and eq(y,18.505) and eq(dz,.55):
            t[g,:,1]+=.008*eq(p[:,:,1],19.705);stat['oriel_moulding']+=1
        if len(g)==36 and eq(x,22.325) and eq(dz,.15):
            t[g,:,2]+=.007;stat['lip']+=1
        if eq(y,7.635) and dx>11.9 and eq(dz,.18):
            t[g,:,2]-=.007;stat['band']+=1
        if len(g)==72 and eq(dz,16.62):
            for k in (2,4):
                f=np.sort(g);h=np.r_[f[6*k:6*k+6],f[36+6*k:42+6*k]]
                q=t[h];u=q[:,:,2];u[eq(u,u.min())]+=.12;t[h]=q
            stat['piers']+=1
        if len(g)==36 and eq(dz,1.6) and eq(z,17.6) and eq(max(dx,dy),2.5):
            # Close each dormer flank against its own front wall, 0.65 m deep.
            ax=int(dx<dy)
            s=1. if (lo[ax]+w[ax]/2>[16.5,11.7][ax]) else -1.
            u=p[:,:,ax];mask=eq(u,(hi if s>0 else lo)[ax])
            t[g,:,ax]-=s*.64*mask
            z0=lo[ax] if s>0 else hi[ax]
            side=np.sort(g);side=np.r_[side[:12],side[18:30]]
            t[side,:,ax]+=s*.20*eq(t[side,:,ax],z0)
            stat['dormers']+=1
        if len(g)==8 and eq(dz,1.15) and eq(max(dx,dy),2.4):
            ax=int(dx<dy);s=1 if lo[ax]>[16.505,11.705][ax] else -1
            # A shallow return on the roof tile keeps it recessed from
            # the stone pediment end. No slope change at the ridge.
            t[g,:,ax]+=s*.008*eq(p[:,:,ax],(lo if s>0 else hi)[ax])
            stat['dormer_roof']+=1
        if len(g)==8 and eq(dz,1.15) and eq(max(dx,dy),2.2):
            # Dormer pediment over the tiled return.
            ax=int(dx>dy);s=1 if lo[ax]>[16.505,11.705][ax]else -1
            t[g,:,ax]+=s*.34*eq(p[:,:,ax],(lo if s>0 else hi)[ax])
            stat['pediment']+=1
        if len(g)==(156 if l else 228) and eq(dy,.045) and y>18.5 and hi[2]<4.49:
            t[g,:,1]-=.0645;stat['doors']+=1
        if len(g)==12 and eq(x,.96) and eq(z,.50) and eq(dy,.09):
            t[g,:,1]-=.022;stat['door_stile']+=1
        if i==(21458 if l else 44854) or (len(g)==12 and y>17.83 and hi[1]<17.93 and hi[2]<3.41):
            # Redundant casement shadows sit entirely behind the full paired door.
            cut[g]=True;stat['inner_overlay']+=1
        if len(g)==(120 if l else 192) and eq(y,19.45) and z>16.70:
            t[g,:,1]-=.022;stat['rosettes']+=1
        if len(g)==12 and eq(z,18.525) and eq(y,18.735):
            t[g,:,0]+=.20*np.sign(p[:,:,0]-1.005)
            t[g,:,2]+=.025*eq(p[:,:,2],19.475)
            stat['crown']+=1
        if len(g)==12 and eq(y,19.38) and eq(dy,.23) and eq(dx,.105):
            t[g,:,1]-=.174*eq(p[:,:,1],19.38)
            stat['oriel_bars']+=1
        if len(g)==16 and ((18.5<z<18.72 and y>18.86) or (20.71<z<20.8 and y>18.90)):
            # The second tier of crocket faces is entirely contained inside
            # its solid shaft. Verify all vertices against the convex solid.
            from scipy.spatial import ConvexHull
            pts=p.reshape(-1,3)
            for h in a.groups.values():
                if len(h)!=28:continue
                body=a.tri[h].reshape(-1,3)
                if not ((pts.mean(0)>body.min(0))&(pts.mean(0)<body.max(0))).all():continue
                c=ConvexHull(body).equations
                if (pts@c[:,:3].T+c[:,3]).max()<-.004:
                    cut[g]=True;stat['inside_solid']+=1;break
            assert cut[g].all()
        if len(g)==16 and z>25.:
            t[g,:,2]-=(hi[2]-p[:,:,2])/dz*.202
            stat['tips']+=1
        if len(g)==228 and (eq(dx,.13) or eq(dy,.13)) and eq(max(dx,dy),3.07):
            ax=int(dy<dx)
            s=1 if (lo[ax]+hi[ax])/2>[16.505,11.705][ax] else -1
            v=s*p[:,:,ax]
            t[g,:,ax]-=s*.112*(v.max()-v)/w[ax]
            stat['hoods']+=1
        if (8.9<x<9.24 and 4.44<y<4.69 and z<16. and dx<3.1 and (len(g) in (228,156,12))):
            # Hide the jambs of the blocked internal bay within the stair tower.
            t[g,:,0]+=(9.32-x)*np.clip((10.-p[:,:,0])/(10.-x),0.,1.)
            stat['occluded_trim']+=1
    assert add is not None
    return finish(a,out,t,cut,stat,add)
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    save(out/'swift.json',[dict(body=main(root,out,l),win=windows(root,out,l)) for l in (1,0)])
