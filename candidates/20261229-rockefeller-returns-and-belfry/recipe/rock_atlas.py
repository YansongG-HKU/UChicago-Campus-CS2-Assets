"""Sample the actual stone, windows, doorway and roof from the previous tier."""
from rock_final import *
from building_parts import Bake,store,soup
from sharp_shell import sharp
from visibility import cover
from planeaudit import test as audit
class Concert(Bake):
    density={'foot':.19,'window':1.7,'gable':1.47,'roof':1.04,'piers':.98,'coping':.79,'door':1.54,'rear':1.32}
    reach={'window':(.59,1.19,.6),'rear':(.57,1.29,.41),'door':(.84,1.94,.41),
           'gable':(.63,1.64,.35),'piers':(.38,1.2,.48),'roof':(.18,1.46,.50),
           'coping':(.52,1.29,.48),'foot':(.026,.16,.5)}
def cells(T):
    main,apse,others=T.values()
    m=np.vstack([main,apse,others]);n=normal(m)
    x,y,z=m.mean(1).T
    label=np.repeat(np.asarray(['window'],dtype='<U16'),len(m))
    label[abs(n[:,2])>.1]='roof'
    label[(z>58.)|(abs(n[:,2])>.55)&(z<27.)]='coping'
    label[(abs(n[:,2])<.08)&(y>35.)]='rear'
    label[(abs(n[:,2])<.08)&(y<-36.)&(z>28.)]='gable'
    label[(abs(n[:,2])<.08)&(y<-33.)&(z<20.)]='door'
    label[(np.arange(len(m))>=len(main))|((abs(n[:,2])<.08)&(np.ptp(m,axis=1)[:,:2].max(1)<2.1))]='piers'
    label[(m[:,:,2].max(1)<.0002)&(n[:,2]<-.99)]='foot'
    return OrderedDict((name,m[label==name])for name in dict.fromkeys(label))
def go(base,src,out,grid=4):
    a=asset(base,B,1)
    T=fit(a)
    parts=cells(T);t=store(out,B,parts);sharp(out,B)
    assert len(t)==500
    m=soup(t);test0=audit(m)
    assert not test0['same']['count']and not test0['opposed']['count'],test0
    assert not clusters(t,(.001,))[0]['above']
    H,K,V=cover(m,N=512,num=24,el=(.5,6,18,36,60,88))
    print('back',sum(K),flush=True)
    obj=Concert(src,out/'geo',out,B,1024,5)
    obj.apply(grid)
if __name__=='__main__':go(*map(P,sys.argv[1:4]),*map(int,sys.argv[4:]))
