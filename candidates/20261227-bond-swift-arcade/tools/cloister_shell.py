"""Stone arcade. Centre bay through and through, eight side reveals behind cutout skins."""
from cloister_detail import CLO,X,Y
from morningside_shell import *
from collections import defaultdict
def arch(h,c=0.):
    # Six chords on the same curve, at the measured near tier samples.
    q=np.array([[-1.125,3.10],[-.9893,3.6213],[-.5986,4.0797],[0.,4.42]])
    sect=np.vstack((q,q[-2::-1]*[-1,1]))
    return np.vstack(([-1.125,h],sect,[1.125,h]))+[c,0.]
def side(j):
    c=3.048*j
    return np.array([[-1.125,.9],[-1.125,3.10],[-.93,3.86],[0.,4.42],[.93,3.86],[1.125,3.10],[1.125,.9]])+[c,0.]
def wall(s):
    q=np.vstack(([[-7.62,.20]],arch(.20),[[7.62,.20],[7.62,5.50],[-7.62,5.50]]))
    p=prism(q,0,3.26,3.81)
    # Both downward faces meet the solid 20 cm deck exactly.
    # Transfer their triangle budget to the two exposed roof end returns.
    return p[~np.all(p[:,:,2]<.201,1)][:,::s]*[s,1,1]
def jamb(s,j):
    q=side(j)
    t=link(footprint_ring(q,3.26),footprint_ring(q,3.81))
    return np.roll(t,1,axis=2)[:,::s]*[s,1,1]
def terminal(s,y):
    q=[(0,3.81),(0,4.81),(1.608,4.81),(1.608,4.51),(3.2355,4.51),
         (3.2355,4.24),(4.77,4.24),(4.77,3.786)]
    return prism(q,1,y-.21,y+.21)[:,::s]*[s,1,1]
def buttress(sign,y,end):
    # Project the two setbacks to an inclined nose. Rear surfaces of the
    # four inner piers on each side are wholly embedded 24 mm into masonry.
    rear=3.786
    def rect(h,z):
        return footprint_ring([(rear,y-.21),(3.81+h,y-.21),(3.81+h,y+.21),(rear,y+.21)],z)
    low=rect(1.,0.)
    low[[0,3],0]=3.81
    high=rect(.43,4.77)
    G=link(low,high)
    if not end:G=G[2:]
    return np.concatenate([G,fill_ring(high),fill_ring(low,False)])[:,::sign]*[sign,1,1]
def finial(x,y):
    w=.241
    ring=footprint_ring([(x-w,y-w),(x+w,y-w),(x+w,y+w),(x-w,y+w)],5.385)
    return finish(ring,np.array([x,y,6.778]))
def traceries(s,half,front):
    # Each field covers two complete side bays. Centre bay is untouched.
    a,b=sorted((half*1.45,half*7.332))
    x=(3.81-(.028 if front==1 else .076))*s
    t=panel([[x,a,.867],[x,b,.867],[x,b,4.48],[x,a,4.48]])
    return t[:,::s*front]
def build():
    out=defaultdict(list)
    for s in (-1,1):
        out['wall'].append(wall(s))
        q=3.81*s
        out['eave'].append(box(q-.36,q+.36,-7.72,7.72,5.26,5.54))
        for j in range(6):
            y=7.62-j*3.048
            out['pier'].append(terminal(s,y) if j in (0,5) else buttress(s,y,False))
            out['finial'].append(finial(q,y))
        for j in (-2,-1,1,2):
            out['reveal'].append(jamb(s,j))
        for half in (-1,1):out['screen'].append(traceries(s,half,-1))
    vault=box(-3.332,3.332,-7.749,7.614,4.76,5.04)
    out['vault'].append(vault)
    # One continuous sole meets both walls at the original threshold.
    out['floor'].append(box(-3.81,3.81,-7.62,7.62,.0,.2))
    return {k:np.concatenate(v)+[X,Y,0]for k,v in out.items()}
if __name__=='__main__':record(Path(sys.argv[1]),CLO,Path(sys.argv[2]),build(),win=None)
