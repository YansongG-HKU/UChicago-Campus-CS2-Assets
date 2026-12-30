"""Retain the exported Burton-Judson envelope, dormer fronts, tower and courtyard footprints."""
from shell_parts import *
from profile_fit import exterior,impacts,Mesh
from mesh_choice import load_meshes
from review import j,save
from shapes import clean
from window_match import support
from slab_trace import restore,source
from pathlib import Path
import numpy as np,shapely,sys
K='Chicago/BurtonJudsonCourts'
def plane_sets(triangles,eps=.0005):
    normals=normal(triangles)
    groups={};output=[]
    for i,n in enumerate(normals):
        dim=abs(n).argmax()
        if abs(n[dim])<.999999:
            output.append(triangles[i])
            continue
        a=np.sign(n[dim])
        val=round(float(triangles[i,:,dim].mean()),4)
        groups.setdefault((dim,a,val),[]).append(triangles[i])
    for (dim,a,val),faces in groups.items():
        axes=[q for q in range(3) if q!=dim]
        xy=np.array(faces)[:,:,axes]
        b=shapely.union_all(shapely.polygons(xy),grid_size=.0001).simplify(eps)
        for g in shapely.get_parts(b):
            if g.area<1.e-6:continue
            for f in shapely.get_parts(shapely.constrained_delaunay_triangles(g)):
                p=np.zeros((3,3));p[:,dim]=val;p[:,axes]=shapely.get_coordinates(f)[:3]
                if normal(p[None])[0,dim]*a<0:p=p[::-1]
                output.append(p)
    return np.array(output)
def upward(tris):
    for i in range(len(tris)):
        if normal(tris[i,None])[0,2]<0:tris[i]=tris[i,::-1]
    return tris
def dormer(face,roof,eavedrop):
    # Use the gable front and terminate the ridge at its original rear bearing.
    n=normal(face[None])[0];apex=face[face[:,2].argmax()]
    rear=roof[roof[:,2]>roof[:,:,2].max()-.0001]
    rear=rear[np.argmin(rear@n)].copy()
    h=face[face[:,2]<apex[2]-.001].copy()
    assert len(h)==2 and (apex-rear)@n>2.1
    h[:,2]-=eavedrop
    plane=face.copy()
    plane[face[:,2]<apex[2]-.001]=h
    return np.concatenate([plane[None],upward(np.stack([[q,apex,rear]for q in h]))])
def run(root,out,drop=.0,tol=.105):
    row=j(root/'index.json')[K];cur,m=clean(root,K,row)
    win=Mesh(*cur['_Win']);p,t=m;wrap=Mesh(p,t)
    a,b,c,e=exterior(m,1100);h=impacts(m,win)
    main={min(g):g for g in components(p,t,1.e-4)}
    near,mid=[load_meshes(root/'cache',K,row,l)[''] for l in (0,1)]
    floor,diag=restore((near,mid,m),tol)
    blocks={};shown=(a+c+h)>.0001
    def take(keys,where=None):
        ids=np.concatenate([main[k] for k in keys])
        if where is not None:ids=ids[where[ids]]
        return wrap.tri[ids]
    blocks['base']=floor[0][floor[1]]
    blocks['walls']=plane_sets(take([0,67,76],shown))
    blocks['upper']=plane_sets(take([108,1096],shown))
    blocks['piers']=take([128,133,138,143],shown)
    blocks['chimneys']=take(range(182,213,5),shown)
    blocks['arch']=plane_sets(take([217,222,227,232,239,246],shown))
    blocks['porch']=plane_sets(take([1778,1798],shown))
    entrance=[]
    for i in [148,165]:
        g=main[i]
        face=wrap.tri[g[np.argmax(h[g])]]
        assert normal(face[None])[0,2]<.001
        entrance.append(face[None]);entrance.append(take([i+5],wrap.n[:,2]>.1))
    blocks['entrance']=np.concatenate(entrance)
    roof=[]
    for i in range(488,1096,19):
        g=main[i];ids=g[h[g]>.001]
        assert len(ids)==1
        roof.append(dormer(wrap.tri[ids[0]],take([i+7]),drop))
    blocks['dormers']=np.concatenate(roof)
    limits=np.cumsum([0]+[len(q)for q in blocks.values()])
    full=np.concatenate(list(blocks.values()))
    v,t=tris([full])
    assert len(t)==len(full)
    shell=Mesh(v,t);a,b,c,e=exterior((v,t),1200)
    h=impacts((v,t),win)
    ids=np.arange(len(t))
    keep=(ids<limits[1])|((a+c+h)>.001)
    keep&=~((ids>=limits[1])&(shell.tri[:,:,2].max(1)<.0001))
    # Concealed tower returns inside the hall, below the eave.
    q=shell.tri
    for x in (-39.3,-30.1):
        cut=(np.max(abs(q[:,:,0]-x),axis=1)<.001)&(np.abs(q[:,:,2].max(1)-15.3)<.001)
        assert h[cut].sum()<.001
        keep[cut]=False
    v,t=subset(v,t,keep)
    kept=dict(zip(blocks,map(int,np.unique(np.searchsorted(limits,ids[keep],side='right'),return_counts=True)[1])))
    idx=dict((k,len(f))for k,f in blocks.items())
    print(idx,len(t),topology(v,t),support(win,Mesh(v,t)),flush=True)
    save(out/(K+'.json'),dict(before_internal_trim=idx,kept=kept,base=diag));write_geo((v,t),out/(K+'.npz'))
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*map(float,sys.argv[3:]))
