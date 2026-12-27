"""Bond Chapel. Nave, torus, both gables, 12 buttresses and measured entrance steps.
Far windows are the projected opaque tracery of this asset. No artificial pane submesh.
"""
from cloister_detail import BC
from morningside_shell import *
from collections import defaultdict
X,Y=-7.995,-14.105
def pier(x,sg):
    # Keep both the 4.376 m offset and the 9.031 m upper setback.
    q=[(0.,-.031),(0.,1.),(4.376,1.),(4.376,.70),(9.031,.43),(13.42,.43),(13.42,-.031)]

    v=prism(q,0,x-.335,x+.335)[:,:, [0,2,1]][:,::-sg]
    keep=~(np.all(v[:,:,1]<-.02,1))
    return v[keep]*[1,sg,1]+[0,5.75*sg,0]
def peak(x,y,b,h,w):
    r=footprint_ring([(x-w,y-w),(x+w,y-w),(x+w,y+w),(x-w,y+w)],b)
    return np.concatenate([fill_ring(r,False),finish(r,[x,y,h])])
def build():
    m=defaultdict(list)
    m['foot'].append(box(-14.85,14.85,-6.15,6.15,0.,.52))
    q=[(-5.75,.4),(5.75,.4),(5.75,13.401),(5.45,13.55),(0,16.25),(-5.45,13.55),(-5.75,13.401)]
    v=prism(q,0,-14.5,14.5)
    m['nave'].append(v[~np.all(v[:,:,2]<.41,1)])
    for sg in [-1,1]:
        x=14.50*sg
        # Gable has its own thick end, corbelled coping and crest.
        q=[(-5.766,13.18),(5.766,13.18),(5.766,14.9),(0.,17.17),(-5.766,14.9)]
        m['gable'].append(prism(q,0,14.08,14.64)[:,::sg]*[sg,1,1])
        m['spire'].append(peak(x,0,17.02,18.71,.237))
        for y in [-5.75,5.75]:
            m['spire'].append(peak(x,y,14.875,17.1,.266))
        for xx in [-14.05,-8.1,-2.7,2.7,8.1,14.05]:
            m['pier'].append(pier(xx,sg))
        t=box(-14.825,14.825,5.392,5.953,12.905,14.295)
        m['eave'].append(t[:,::sg]*[1,sg,1])
    # The lower sacristy overlaps the nave, as in both source tiers.
    q=[(-6.9,.0),(-2.1,.0),(-2.1,9.),(-4.5,11.1),(-6.9,9.)]
    m['vestry'].append(prism(q,0,9.5,14.35))
    # Span the existing steps, including the 0.125 m return on both sides.
    for i in range(4):
        z=.12*i
        q=box(14.4,16.6-.3*i,-2.45+.125*i,2.45-.125*i,z,z+.24)
        m['stairs'].append(q)
    for y in [-2.2,2.2]:
        v=box(14.46,15.13,y-.17,y+.17,.5,4.9)
        m['post'].append(v[~np.all(v[:,:,0]<14.47,1)])
        m['post'].append(peak(14.82,y,4.878,6.26,.215))
    m['top'].append(box(14.485,15.135,-2.30,2.30,4.18,4.42))
    return {k:np.concatenate(v)+[X,Y,0] for k,v in m.items()}
if __name__=='__main__':record(Path(sys.argv[1]),BC,Path(sys.argv[2]),build(),win=None)
