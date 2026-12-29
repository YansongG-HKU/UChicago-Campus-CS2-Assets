"""Use the existing contact strips, stair returns and the measured tower heights. Units in metres."""
from st_cut import *
from building_parts import box,solid,store,planar
from sharp_shell import sharp
from collections import OrderedDict
from plane_clip import triangulate
import shapely as sh
def buttress(x,side,y,height=24.895):
    # The far profile follows the measured projecting foot and coping in one run.
    v=solid([(0.,x),(0.,x+.70*side),(height,x+.28*side),(height,x)],y-.33,y+.33,axis=1)
    mask=(abs(v[:,:,0]-x).max(1)<.000001)
    assert mask.sum()==2
    # Only the cap above the eave is exposed on the inner side.
    p=v[mask].copy();p[:,:,2]=np.maximum(23.9,p[:,:,2])
    v[mask]=p
    return v
def tower(m,i,c,bottom):
    x,y=c;t=m.tri[m.groups[i]].copy();high=t[t[:,:,2].min(1)>27.299]
    assert len(high)==24
    upper=np.unique(high[abs(high[:,:,2]-27.30)<.0001],axis=0)
    assert len(upper)==8
    phi=np.arange(8)*np.pi/4.
    dirs=np.c_[np.cos(phi),np.sin(phi)]
    bottom_ring=np.c_[c+1.14*dirs,np.zeros(8)].round(6)
    roof=np.c_[c+1.34*dirs,np.full(8,27.3)]
    idx=np.linalg.norm(upper[:,None,:]-roof,axis=2).argmin(1)
    assert len(set(idx))==8 and abs(upper-roof[idx]).max()<.00006
    for p,q in zip(upper,roof[idx]):high[(high==p).all(2)]=q
    # Preserve the existing spire above the octagonal shoulder.
    ring=[]
    for j in range(8):
        k=(j+1)%8
        ring.extend([[bottom_ring[j],bottom_ring[k],roof[k]],[roof[k],roof[j],bottom_ring[j]]])
    foot=sh.Polygon(bottom_ring[:,:2])-bottom
    footprint=planar(triangulate(foot),0.,2,-1)
    return footprint,ring,high
def parts(d):
    m=raw(d,2)
    hall=m.tri[np.setdiff1d(m.groups[0],[5,125])].round(4)
    floor=hall[:,:,2].max(1)<.0001;roof=normal(hall)[:,2]>.5
    bottom=sh.box(-10.295,-23.515,11.405,29.825)
    steps=m.tri[m.group(258,263,268,273,278)].round(4)
    steps=steps[~((normal(steps)[:,2]<-.99)&(steps[:,:,2].min(1)>.01))]
    # Lower backs were entirely inside the step below. Shorten the bottom at the wall plane.
    steps[steps[:,:,0]>-10.295,0]=-10.295
    front=m.tri[m.groups[308]].round(5)
    support=np.vstack([buttress(x,sign,-23.515+53.34*i/9.)for x,sign in [(11.405,1.),(-10.295,-1.)]for i in range(1,9)])
    adit=solid([(-30.515,0),(-29.515,0),(-29.515,4.1),(-28.8451,4.9949),(-27.015,5.65),(-25.1849,4.9949),
                (-24.515,4.1),(-24.515,0),(-23.515,0),(-23.515,12.225),(-30.515,12.225)],-2.645,3.755,axis=0)
    adit=adit[abs(adit[:,:,1]+23.515).max(1)>.00001]
    towers=[tower(m,i,c,bottom)for i,c in zip([316,362,408,454],TOWERS)]
    base,sides,spires=map(np.vstack,zip(*towers))
    areas=np.sum([area(t)for t in [hall[floor],base]])
    assert areas>bottom.area
    ground=[hall[floor],base]
    others=[]
    for T in (steps,support,adit):
        mask=T[:,:,2].max(1)<.0001
        ground.append(T[mask]);others.append(T[~mask])
    trims=[]
    for x,X in ((11.405,11.655),(-10.545,-10.295)):
        cornice=box((x,-23.515,23.71),(X,29.825,23.89))
        # The terminal faces fall inside the body of each tower.
        keep=(abs(normal(cornice)[:,1])<.9)&(abs(cornice[:,:,0]-(x if x>0 else X)).max(1)>.00001)
        trims.append(cornice[keep])
    seat=29.-5.1*.095/10.85
    ridge=solid([(seat,.46),(29.,.555),(seat,.65),(29.155,.555)],-23.515,29.825,axis=1)
    ridge=ridge[normal(ridge)[:,2]>-.1]
    return OrderedDict(ground=np.vstack(ground),roof=hall[roof],stone=hall[~(floor|roof)],piers=others[1],
          arcade=others[2],tower=sides,spire=spires,steps=others[0],door=front[2:],eaves=np.vstack(trims),ridge=ridge,wood=front[:2])
if __name__=='__main__':
 out=P(sys.argv[2]);B=parts(P(sys.argv[1]));t=store(out,K,B);sharp(out,K)
