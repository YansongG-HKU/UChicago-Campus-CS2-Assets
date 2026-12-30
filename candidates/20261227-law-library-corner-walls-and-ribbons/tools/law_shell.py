"""D'Angelo. Keep the existing serrated upper silhouette and landing.
Validate the first 490 triangles against the original shell before removing
the overlaid, disconnected double of the far window mesh."""
from morningside_shell import *
from law_detail import K,asset,close,normal
from collections import defaultdict
def build(src):
    parts=defaultdict(list)
    a=asset(src,K,2);T=a.tri
    assert len(T)==1889
    f,w=fbx(src,K,2,'_Win')
    assert len(w.t)==1399
    gap=w.tri-T[490:]
    assert np.max(abs(gap-w.n[:,None,:]*.006))<.000024
    assert np.min(np.einsum('ij,ij->i',w.n,normal(T[490:])))>.9999
    def add(label,p):parts[label].append(p)
    assert sum(len(g)for i,g in a.groups.items() if i<490)==490
    assert all((g.max()<490 if i<490 else g.min()>=490) for i,g in a.groups.items())
    for i,g in sorted(a.groups.items()):
        p=T[g].copy()
        if i>=490:continue
        if i==0:
            mask=(p[:,:,2].max(1)>1.)
            add('lobby',p[mask]);add('plinth',prism([(-19.,0.),(22.66,0.),(22.66,.167),(22.33,.167),(22.33,.333),
                                  (22.,.333),(22.,.5),(-19.,.5)],0,-18.504,18.504));continue
        if i==24:
            fold=(p[:,:,2].min(1)>4.49)&(p[:,:,2].max(1)>20.)&(p[:,:,2].min(1)<6.)
            add('fold',p[fold]);add('rim',p[~fold]);continue
        if i<100:
            assert len(g)==12
            if p[:,:,1].min()>19:
                p=p[p[:,:,2].max(1)>4.4]
                p[:,:,2][close(p[:,:,2],0)]=.489
            add('pier',p[p[:,:,2].min(1)<4.4]);continue
        assert i in (157,167) and len(g)==20
        s=-1 if i==157 else 1
        x,X=sorted([18.504*s,21.006*s])
        # The inner face is in the ground-floor wall. Replace the old
        # elevated horizontal sheet with a real ground contact.
        v=box(x,X,-10.,0.,0.,4.41)
        add('return',v[~np.all(close(abs(v[:,:,0]),18.504),1)])
    def face(x,X,z,Z,y=19.18):add('frames',panel([[x,y,z],[x,y,Z],[X,y,Z],[X,y,z]]))
    for x in (-10.5,0.,10.5):
        face(x-1.16,x-1.04,.496,3.14);face(x+1.04,x+1.16,.496,3.14)
        face(x-.06,x+.06,.496,3.14);face(x-1.16,x+1.16,3.14,3.26)
        # Angle and cap the sides that are visible from the front walk.
        q=box(x-1.16,x+1.16,18.995,19.18,.493,3.26)
        keep=(abs(normal(q)[:,0])>.99)|(normal(q)[:,2]>.99)
        add('frames',q[keep])
        inner=box(x-1.04,x+1.04,18.995,19.18,.493,3.14)
        add('frames',inner[(abs(normal(inner)[:,0])>.99)|(normal(inner)[:,2]>.99)][:,::-1])
        add('frames',box(x-.06,x+.06,18.998,19.18,.49,3.14)[[0,1,4,5]])
    return {k:np.concatenate(v)for k,v in parts.items()}
if __name__=='__main__':record(Path(sys.argv[1]),K,Path(sys.argv[2]),build(Path(sys.argv[1])),win=1)
