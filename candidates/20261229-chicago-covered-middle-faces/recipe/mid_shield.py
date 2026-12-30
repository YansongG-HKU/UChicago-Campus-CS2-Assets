"""Look outwards from the discarded surfaces. Both sides need cover by the retained body.
The first front face must remain covered by another front face. No glazing, signs or
parallax panels count as structural occluders. Coordinates and face IDs refer to the
predecessor LOD1 FBX. This is a conservative exterior sample, not an interior survey.
"""
from mid_topo import repair
from geo import *
from frames_rebate import raw
from masked_views import texture_a
from plane_clip import to_mesh
from section_views import traced
from visibility_street import directions
def confirm(shell,surfaces,normals):
    weights=np.vstack([np.eye(3)*.9982+.0006,(1.-np.eye(3))*.4991+.0006,
        [(.65,.21,.14),(.14,.65,.21),(.21,.14,.65),(1./3.,)*3]])
    pts=(weights@surfaces).reshape(-1,3)
    out=np.zeros(len(surfaces),bool)
    tests=0;fronts=0;backs=0
    dirs=directions(14,(-89.5,-54.,-11.1,-.32,.05,1.7,16.7,39.8,65.,87.5))
    for e,v in enumerate(dirs):
        a=e*.2761
        M=np.array([[np.cos(a),np.sin(a),0.],[-np.sin(a),np.cos(a),0.],[0.,0.,1.]])
        v=v@M
        # The first front-facing ray is stricter than the unculled test.
        # Only block with surfaces which survive the proposed edit.
        i=np.flatnonzero(~out)
        if not len(i):break
        points=pts.reshape(-1,len(weights),3)[i].reshape(-1,3)
        tests+=len(points)
        f,dist,_=shell.cast(points+.000015*v,np.broadcast_to(v,points.shape))
        front=((normals[i]@v)>.000001).repeat(len(weights))
        gap=f<0
        rear=(~gap)&front&((shell.n[f]@v)<=.00001)
        if rear.any():
            gap[rear]=traced(shell,points[rear],v,limit=500.)[0]
        fronts+=int((gap&front).sum())
        backs+=int((gap&~front).sum())
        out[i[gap.reshape(-1,len(weights)).any(1)]]=True
    return out,dict(probes=tests,escaped_front=fronts,escaped_back=backs,restored=int(out.sum()))
def trial(d,k,src,out):
    x=j(src/(k+'.json'));s=j(d/'index.json')[k]
    assert s['final'][s['base']+'_LOD1.fbx']==x['source'][s['base']+'_LOD1.fbx']
    m=readmesh(d,k,1);a=raw(d,k,1)
    assert texture_a(d,k,1)is None
    drop=np.zeros(len(m.t),bool);drop[x['faces']]=True
    assert (m.tri[drop,:,2]>.014).all()
    xx,details=confirm(to_mesh(m.tri[~drop]),m.tri[drop],m.n[drop])
    drop[np.flatnonzero(drop)[xx]]=False
    repairlog=repair(a,m,drop)
    final=np.flatnonzero(drop).tolist()
    savej(out/(k+'.json'),dict(source=s['final'],faces=final,required=x['required'],angular=details,contact=repairlog))
    print(k,len(x['faces']),len(final),len(final)-x['required'],details,flush=True)
if __name__=='__main__':
    d,s,o=map(P,sys.argv[1:4])
    for k in sys.argv[4:]or sorted(t.relative_to(s).with_suffix('').as_posix()for t in s.glob('*/*.json')):
        if not (o/(k+'.json')).exists():trial(d,k,s,o)
