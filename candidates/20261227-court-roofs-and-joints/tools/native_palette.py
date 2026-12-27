"""Reuse authored body swatches on architectural faces. Never run on _Win or other special layers."""
from bake_far import matches,rewrite,Mesh,Path,j,save,sys
from surface import flat
from mesh_choice import mesh
from rays import unit
import numpy as np
def match_patch(original,face,n,kind=None):
    # The correct patch is selected by distance and facing, then projected
    # with the old triangle's two UV gradients, never with a new texture.
    center=face.mean(0)
    dot=original.n@n
    dv=original.tri-center
    plane=abs((dv[:,0]*original.n).sum(1))
    distance=np.linalg.norm(np.maximum(np.maximum(dv.min(1),-dv.max(1)),0.),axis=1)
    area=original.area
    cost=plane+distance+4.*(1.-dot)+.005/np.maximum(area,.001)
    cost+=np.where(dot<.33,40.,0.)
    if kind is not None:cost+=np.where(kind,0.,1.e4)
    ids=np.argsort(cost)[:7]
    best=None
    for i in ids:
        tri=original.tri[i];chart=original.uv[i]
        a=chart.min(0);b=chart.max(0)
        if np.any((b-a)<.002):continue
        G=np.linalg.pinv(tri[1:]-tri[:1])@(chart[1:]-chart[:1])
        q=chart[:1]+(face-tri[:1])@G
        size=q.max(0)-q.min(0)
        overflow=np.maximum(np.maximum(a-q.min(0),q.max(0)-b),0.)
        extra=(overflow/(b-a)).max()
        if extra<.0001:
            q=np.clip(q,a,b)
        else:
            if size.min()<1e-9:continue
            # Fit the whole triangle in the authored rectangle, keeping the
            # course direction and avoiding adjacent atlas tiles.
            scale=np.minimum((b-a)/size,1.)
            q=(q-q.mean(0))*scale+q.mean(0)
            q+=np.maximum(0.,a-q.min(0))
            q-=np.maximum(0.,q.max(0)-b)
        if min(abs(np.linalg.det(x[1:]-x[:1]))for x in [q,q.astype('f2').astype('f8')])<2.e-9:continue
        weight=cost[i]+min(extra,2.)*.08
        if best is None or weight<best[0]:best=(weight,q,int(i),float(dot[i]))
    if best:return best[1:]
    # Use the original swatch intact when the nearest plane is orthogonal.
    for i in np.argsort(cost):
        q=original.uv[i]
        if abs(np.linalg.det(q.astype('f2').astype('f8')[1:]-q.astype('f2').astype('f8')[:1]))>2e-9:return q,int(i),float(dot[i])
    raise ValueError('unusable authored swatch')
def transfer(root,k,v,t,out,rule=None,project=None):
    row=j(root/'index.json')[k];nm=row['base']+'_LOD2.fbx'
    path=root/'cache'/k/(nm+'.npz')
    old=Mesh.read(path);model=Mesh(v,t)
    idx,r=matches(v,t,old)
    q=np.empty((len(t),3,2));shade=flat(v[t]).astype('f8')
    norm=np.load(path)['n'].astype('f8')
    for turn in range(3):
        sel=(idx>=0)&(r==turn)
        q[sel]=np.roll(old.uv[idx[sel]],turn,axis=1)
        shade[sel]=np.roll(norm[idx[sel]],turn,axis=1)
    rec={}
    for i in np.flatnonzero(idx<0):
        face,n=model.tri[i],model.n[i]
        kind=rule(old,face,n)if rule else None
        uv,j0,dot=match_patch(old,face,n,kind)
        q[i]=uv
        rec[str(i)]=[j0,round(dot,5)]
    assert not np.any((shade*model.n[:,None]).sum(2)<.001)
    maps=project(model,q,old)if project else {}
    f=rewrite(root/'staged'/k/nm,path,out/'edits'/k/nm,v,t,q,shade)
    save(out/'records'/(k+'.json'),dict(model=f,same_triangle_count=int((idx>=0).sum()),source_face_and_normal_dot=rec,
         projection=maps,png_edits=sum(1 for a in maps.values()if a.get('changed',0)),scope='Body only. Projected into existing material swatches, excluding all game-specific layers.'))
    print(k,len(t),int((idx>=0).sum()),'unchanged,',sum(a[1]<.6 for a in rec.values()),'shallow',f['after_topology'],flush=True)
def run(root,geo,out,keys):
    for name in keys:
        k=next(u for u in j(root/'index.json')if u.endswith('/'+name))
        v,t=mesh(geo/(k+'.npz'));transfer(root,k,v,t,out)
if __name__=='__main__':run(*map(Path,sys.argv[1:4]),sys.argv[4:])
