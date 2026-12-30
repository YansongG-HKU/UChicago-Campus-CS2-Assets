"""Resample the reopened middle-tier stone and window surfaces in a 1024 atlas."""
from rc_landing import *
from rock_atlas import Concert
from sharp_shell import sharp
from collections import OrderedDict
class Plinth(Concert):
    density={**Concert.density,'apron':.71,'tread':1.67}
    reach={**Concert.reach,'apron':(.12,.29,.38),'tread':(.15,.85,.18)}
def groups(d):
    body,slab,bottom,report=sculpt(d)
    t=np.vstack((body,slab,bottom))
    n=normal(t);x,y,z=t.mean(1).T
    label=np.repeat(np.array(['window'],dtype='<U16'),len(t))
    label[np.abs(n[:,2])>.1]='roof'
    label[(z>58.)|(abs(n[:,2])>.55)&(z<27.)]='coping'
    label[(abs(n[:,2])<.08)&(y>35.)]='rear'
    label[(abs(n[:,2])<.08)&(y<-36.)&(z>28.)]='gable'
    label[(abs(n[:,2])<.08)&(y<-33.)&(z<20.)]='door'
    label[(abs(n[:,2])<.08)&(np.ptp(t,axis=1)[:,:2].max(1)<2.1)]='piers'
    label[len(body):]='piers'
    label[len(body):len(body)+10]='apron'
    label[len(body)+len(slab):]='foot'
    label[(t[:,:,2].max(1)<.84)&(t[:,:,1].min(1)<-40.38)&(t[:,:,2].max(1)>.14)]='tread'
    parts=OrderedDict((name,t[label==name])for name in dict.fromkeys(label))
    return parts,report
def build(d,out):
    parts,r=groups(d)
    t=store(out,K,parts);sharp(out,K)
    assert len(t)==500
    savej(out/'records'/K/'shelf.json',r)
    m=soup(t);test0=test(m)
    assert not test0['same']['count']and not test0['opposed']['count']
    assert not loose(m)[1]
    obj=Plinth(d,out/'geo',out,K,1024,5)
    obj.apply(4)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
