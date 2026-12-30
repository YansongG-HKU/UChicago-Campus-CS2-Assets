"""Swift Hall LOD2 in the same local frame. Preserve the 117 glazing fields,
four stacks, two oriels, portal, five risers and the octagonal stair corner."""
from cloister_detail import SW
from morningside_shell import *
from collections import defaultdict
X=1.005
def sweep(m,t,profile,ax,lo,hi,time=None):
    m[t].append(prism(profile,ax,lo,hi))
def ring(x,y,phase,w,z):
    pts=np.asarray([[w,w],[-w,w],[-w,-w],[w,-w]])
    return footprint_ring(pts+[x,y],z)
def pier(x,y,h,gx,gy,ax,s):
    # A single tapered pier from the same corner footprint.
    bounds=np.array([(x,y),(x+gx,y),(x+gx,y+gy),(x,y+gy)])
    low=footprint_ring(bounds,.0)
    high=footprint_ring(bounds,h)
    front=(bounds[:,ax]-bounds[:,ax].mean())*s>0
    high[front,ax]-=.52*s
    return np.concatenate([link(low,high),fill_ring(high),fill_ring(low,False)])
def dorm(ax,s,horiz,value):
    # Each exposed attic light has its own return down to the tile surface.
    # The far plane is at the actual middle tier recessed glass, +0.006 to _Win.
    path=[(-1.13,17.256),(1.13,17.256),(1.13,19.2),(0.,20.472),(-1.13,19.2)]
    deep=np.array([.30,.30,2.945,4.645,2.945])
    front=footprint_ring(path,value*s);rear=front.copy();rear[:,2]-=deep
    # Slope the side faces into the main roof and omit the buried end.
    front[3,2]+=.48
    t=np.concatenate([front[[[4,0,1],[4,1,2],[4,2,3]]],link(rear,front,True)[[0,1,4,5,6,7,8,9]]])
    t[:,:,0]+=horiz;t[:,:,2]*=s
    if ax==1:return t[:,:, [0,2,1]][:,::-s]
    return t[:,:, [2,0,1]][:,::s]
def shaft():
    # Keep flat seats for the narrow glazing panels on the cardinal faces.
    x,y=11.005,4.605
    a=1.757;w=.245;d=1.7/np.sqrt(2.)
    xy=np.array([(a,-w),(a,w),(d,d), (w,a),(-w,a),(-d,d),
                 (-a,w),(-a,-w),(-d,-d),(-w,-a),(w,-a),(d,-d)])
    base=footprint_ring(xy+[x,y],0.)
    top=footprint_ring(xy*1.003+[x,y],21.70)
    peak=[x,y,24.13]
    return np.concatenate([link(base,top),finish(top,peak)])
def build():
    out=defaultdict(list)
    def lplan(d):
        return [(-20.495-d,4.705-d),(10.505-d,4.705-d),(10.505-d,-16.295-d),
            (22.505+d,-16.295-d),(22.505+d,18.705+d),(-20.495-d,18.705+d)]
    # Preserve the 650 mm foot of the exterior stone leaf. The
    # source has a hollow undercroft. Do not fill it with a 760 m² plane.
    foot=footprint_ring(lplan(0),0.)
    inner=footprint_ring(lplan(-.65),0.)
    sill=footprint_ring(lplan(-.24),1.89)
    out['base'].append(np.concatenate([link(inner,foot),link(foot,sill)]))
    out['wall'].append(link(sill,footprint_ring(lplan(-.24),16.98)))
    out['eave'].append(prism(lplan(.235),2,16.968,17.555))
    for ax,c,w,z,a,b in [(0,11.705,7.075,22.30,-20.71,22.72),(1,16.505,6.075,21.1,-16.46,7.66)]:
        q=np.array([(c-w,17.-.1*ax),(c+w,17.-.1*ax),(c,z)])
        if ax==1:q=q[:,::-1]
        sweep(out,'tiles',q,ax,a,b)
    for s in (-1,1):
        for x in ([-13.185,-3.725,5.735,15.195] if s>0 else [-13.185,-3.725,5.735]):
            out['attic'].append(dorm(1,s,x,11.705+s*6.47))
        for y in ([-12.215,-6.935,-1.655,3.625] if s>0 else [-12.215,-6.935,-1.655]):
            out['attic'].append(dorm(0,s,y,16.505+s*5.47))
        x,X1=sorted([X+s*21.21,X+s*22.045])
        t=box(x,X1,9.405,14.005,6.25,15.55)
        out['bay'].append(t[~np.all((t[:,:,0]-X)*s<21.22,1)])
    # Portal and rear of the oriel follow the retained panes.
    q=[(-2.345,6.3),(4.355,6.3),(4.355,17.72),(2.355,17.72),(1.005,19.73),(-.345,17.72),(-2.345,17.72)]
    sweep(out,'porch',np.array(q)[:,::-1],1,18.455,19.215)
    for x in [-2.045,4.055]:
        out['lintel'].append(box(x-.31,x+.31,18.45,19.705,0.,17.49))
        out['crest'].append(finish(ring(x,19.105,0,.206,17.45),[x,19.105,20.5]))
    out['crest'].append(finish(ring(X,19.105,0,.231,18.915),[X,19.105,22.42]))
    for i in range(5):
        out['steps'].append(box(-2.495+.15*i,4.505-.15*i,18.444,21.005-.225*i,.10*i,.20+.1*i))
    for i,t in enumerate(out['steps']):
        keep=~(np.all(t[:,:,1]<18.445,1))
        if i>0:keep&=~(np.all(t[:,:,2]<.10*i+.01,1))
        out['steps'][i]=t[keep]
    out['tower'].append(shaft())
    for s in [-1,1]:
        out['buttress'].append(pier(X+s*21.50-.24,18.385,16.62,.48,1.36,1,1))
        out['buttress'].append(pier((10.505 if s<0 else 22.505)+(-1.04 if s<0 else -.32),-16.535,16.62,1.36,.48,0,s))
    out['buttress'].append(pier(-20.735,3.665,16.62,.48,1.36,1,-1))
    out['buttress'].append(pier(22.185,5.965,16.62,1.36,.48,0,1))
    out['crest'].append(finish(ring(11.005,4.605,0,.201,23.633),[11.005,4.605,25.3752]))
    for cx,cy in [(-15.995,10.205),(18.005,10.205),(18.005,-9.795),(17.005,-.295)]:
        out['stack'].append(box(cx-.59,cx+.59,cy-.47,cy+.47,19.43,23.46,(False,True)))
    return {k:np.concatenate(v) for k,v in out.items()}
if __name__=='__main__':record(Path(sys.argv[1]),SW,Path(sys.argv[2]),build(),win=1)
