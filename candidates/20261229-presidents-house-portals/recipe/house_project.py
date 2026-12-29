"""Bake only the distant opaque mesh from middle material layers without changing their resolution."""
from house_belt import *
from building_parts import Bake,store
from sharp_shell import sharp
class Residence(Bake):
    density={'belt':.91,'step':1.21,'wall':1.12,'roof':.93,'toe':.38,'shaft':.78,'dormer':1.16,'back':.91,'door':2.52}
    reach={'belt':(.024,.09,.68),'step':(.054,.18,.84),'wall':(.333,.56,.56),'roof':(.18,.56,.73),'toe':(.056,.21,.61),
        'shaft':(.15,.34,.65),'dormer':(.34,.65,.52),'back':(.225,.61,.21),'door':(.074,.57,.41)}
def parts(d,tol=.046):
    src=design(d,tol)
    t=src.pop('base');n=normal(t)
    step=((t[:,:,0].mean(1)<-7.5999)|(t[:,:,1].mean(1)<-15.5001))&(t[:,:,2].max(1)<.721)
    foot=(n[:,2]<-.999)&(t[:,:,2].max(1)<.01)
    step&=~foot
    roof=(abs(n[:,2])>.05)&~(foot|step)
    def merge(keys):return np.vstack([p for k,p in src.items()if k in keys])
    f=dict(belt=src['belt'],wall=t[~(step|foot|roof)],step=t[step],toe=t[foot],roof=t[roof],door=merge(['door0','door1']),
        back=merge(['bay60','bay72','bay84','bay109','bay110']),shaft=merge(['tower85','tower97']),
        dormer=merge(['tower49','tower61','tower73']))
    assert sum(map(len,src.values()))+len(t)==sum(map(len,f.values()))
    return f
def bake(d,corrected,out,grid=4):
    layers=parts(d)
    t=store(out,K,layers)
    sharp(out,K)
    b=Residence(corrected,out/'geo',out,K,1024,5)
    b.apply(grid)
if __name__=='__main__':bake(*map(P,sys.argv[1:4]),*map(int,sys.argv[4:]))
