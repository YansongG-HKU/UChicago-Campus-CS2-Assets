"""Perimeter at measured heights in the common, unshifted metre frame.
Use the wall crossing close to each outer plane, independent of presence of a floor cap."""
from shared_origin import GROUPS
from geo import *
from reveal_study import loose
from masked_views import texture_a
from scipy.ndimage import map_coordinates
def cast_panel(m,ix,p,s,l,axis,k,d):
    v=np.zeros(3);v[axis]=-s
    z=p-v*.154
    g=Mesh(m.p,m.t[ix],m.uv[ix])
    hit,depth,w=g.cast(z,np.broadcast_to(v,p.shape))
    q=hit>=0
    image=texture_a(d,k,l)
    if image is not None:
        uv=np.einsum('ij,ijk->ik',w,g.uv[hit])
        alpha=map_coordinates(image.astype(float),np.stack([1-uv[:,1],uv[:,0]])*np.array(image.shape)[:,None]-.5,order=1,mode='grid-wrap')
        q&=alpha>127.5
    return np.where(q,s*(.154-depth),np.nan)
def report(d,k,l):
    m=readmesh(d,k,l);group(m)
    a=m.groups[0]
    lo,hi=bounds(m.tri[a])
    mask,air=loose(m)
    faces=np.flatnonzero(m.tri[:,:,2].min(1)<.001)
    info=dict(bounds_m=np.round([lo,hi],7).tolist(),loose_groups=len(air),near_grade_faces=len(faces),low_m=float(m.tri[faces,:,2].min()),samples={})
    for axis,letter in enumerate('xy'):
        v=1-axis
        for s in (-1,1):
            side=letter+('+'if s==1 else '-')
            edge=(hi if s==1 else lo)[axis]
            Z=[.003,.034,.146,.483,1.315,2.013,3.47,4.74,6.93,9.63]
            Y=np.linspace(lo[v]+.003,hi[v]-.003,1043)
            p=np.zeros((len(Z),len(Y),3))
            p[:,:,v]=Y
            p[:,:,2]=np.array(Z)[:,None]
            p[:,:,axis]=edge
            u=p.reshape(-1,3)
            r=cast_panel(m,a,u,s,l,axis,k,d).reshape(len(Z),-1)
            whole=cast_panel(m,np.arange(len(m.t)),u,s,l,axis,k,d).reshape(len(Z),-1)
            stats=info['samples'][side]=[]
            for height,row,allparts in zip(Z,r,whole):
                touch=abs(row)<.0001
                beyond=abs(row)>.3
                bands=[]
                for i,j0 in zip(*[np.flatnonzero(x)for x in (np.diff(np.r_[True,touch,True].astype(int))<0,np.diff(np.r_[True,touch,True].astype(int))>0)]):
                    bands.append([round(float(Y[i]),5),round(float(Y[j0-1]),5)])
                stats.append(dict(height=height,count=len(row),on_plane=int(touch.sum()),setback_30cm_or_missing=int((beyond|~np.isfinite(row)).sum()),different_spans_m=bands,
                    within_30cm_with_trim=int(np.sum(abs(allparts)<=.30))))
    return info
def whole(d):
    readings={key(k):[report(d,key(k),l)for l in range(3)]for k in GROUPS['Tower']}
    return readings
if __name__=='__main__':
 r=whole(P(sys.argv[1]));savej(P(sys.argv[2]),r)
 for k,rr in r.items():
    for l,t in enumerate(rr):
        print(k,l,t['loose_groups'],[(side,[x['on_plane']for x in g[:6]],g[0]['different_spans_m'][:2])for side,g in t['samples'].items()if min(x['on_plane']for x in g[:6])<1043],flush=True)
