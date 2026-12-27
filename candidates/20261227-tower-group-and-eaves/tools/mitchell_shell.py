"""Distant four-sided Mitchell tower. Coordinates are in the original group frame."""
from morningside_shell import *
from mitchell_detail import K,C
import shapely as sh
from collections import defaultdict
def around(a,k):
    return np.concatenate([np.roll(a[...,:2],k%2,axis=-1)*np.array([[1,1],[-1,1],[-1,-1],[1,-1]])[k],a[...,2:]],axis=-1)
def facade(glass):
    corners=[(-5,0),(5,0),(5,32.9),(-5,32.9)]
    opening=[(-.645,13.177),(.645,13.177),(.645,17.318),(-.645,17.318)]
    poly=sh.Polygon(corners,[opening] if glass else [])
    rows=[]
    for t in sh.get_parts(sh.constrained_delaunay_triangles(poly)):
        q=sh.get_coordinates(sh.orient_polygons(t))[:3]
        rows.append(np.c_[q[:,0],np.full(3,-5.),q[:,1]])
    if not glass:return np.array(rows),None
    p=np.array([[x,-5,z]for x,z in opening])
    r=p+[0,.4865,0]
    return np.array(rows),np.concatenate([link(p,r),panel(r)])
def pier(x,short):
    def pts(w,d,z):
        return np.array([[x-w,-4.977,z],[x-w,-5.-d,z],[x+w,-5.-d,z],[x+w,-4.977,z]])
    if short:
        rings=[pts(.368,.756,18.768),pts(.2867,.423,32.883)]
    else:
        rings=[pts(.457,1.05,0),pts(.368,.766,6.34),pts(.2867,.423,32.883)]
    if not short:rings[0][[0,3],1]=-5.
    return np.concatenate([link(a,b,False) for a,b in zip(rings,rings[1:])]+[panel(rings[-1]),panel(rings[0])[...,::-1,:]])
def make():
    parts=defaultdict(list)
    for k in range(4):
        def add(name,a):parts[name].append(around(a,k))
        wall,window=facade(k!=3)
        add('wall',wall)
        if window is not None:add('window',window)
        for x in (-4.4,0,4.4):add('pier',pier(x,x==0))
        # Outer face, top and inner face of the crenellated parapet.
        # Preserve the notches of each of the six source merlons in the colour alpha.
        a=box(-4.553,4.553,-5.299,-4.703,32.878,34.45)
        add('crown'+str(k),a)
        if window is not None:
            def screen(x,X,z,Z,j):
                return panel([[x,j,z],[X,j,z],[X,j,Z],[x,j,Z]])
            add('grille',np.concatenate([screen(-.06,.06,13.16,16.926,-4.903),screen(-.65,.65,14.65,14.78,-4.91),screen(-.65,.65,16.,16.14,-4.91)]))
        # The four tall corner towers retain their centre and rim. Smaller
        # corner crenellations transfer to the upper drum.
        base=band(8,31.8,.77,0)
        head=band(8,38.105,.865,0)
        add('corner',np.concatenate([link(base,head),fill_ring(head),fill_ring(base,False)])+[-4.55,-4.55,0])
        stem=band(6,33.826,.448,0);seat=band(6,36.413,.598,0)
        add('spire',np.concatenate([link(stem,seat),finish(seat,[0,0,38.78]),fill_ring(stem,False)])+[0,-5.10,0])
    parts['slab']=[panel([[-5,-5,32.9],[5,-5,32.9],[5,5,32.9],[-5,5,32.9]]),
                    panel([[-5,-5,0],[-5,5,0],[5,5,0],[5,-5,0]])]
    return {n:np.concatenate(t)+np.r_[C,-.00001] for n,t in parts.items()}
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    model=make()
    record(root,K,out,model,win=2)
