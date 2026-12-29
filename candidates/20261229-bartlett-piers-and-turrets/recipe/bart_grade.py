from bart_control import *
from bart_check import sections
from section_targets import grid
from actual_foot import alpha_grade
def sample(d,l=2,scale=1):
    m=readmesh(d,K,l);A=texture_a(d,K,l)
    if scale>1 and A is not None:
        q=len(A)//scale;A=np.rint(A.reshape(q,scale,q,scale).mean((1,3))).astype('u1')
    def probe(p,v,station,ax):
        i,h=opaque(m,A,p,v,100.)
        hit=i>=0
        x=p[:,ax]+v[ax]*h
        deviation=abs(x-station)
        return dict(samples=len(p),miss=int((~hit).sum()),outside=int((deviation>.000055).sum()),maximum_mm=round(float(deviation[hit].max()*1000.),5) if hit.any()else None)
    levels={}
    v=np.linspace(12.488,12.788,24)
    centres=[-27.68,-22.23,-16.73,-11.23,-5.73,8.57,14.07,19.57,25.07,30.52]
    levels['ribs']=probe(grid(np.r_[-v,v],np.add.outer(centres,np.linspace(-.306,.306,26)).ravel(),[-1.]),[0.,0.,1.],0.,2)
    for i,(y,t,Y)in enumerate([(-29.54,-1.,-29.06),(32.38,1.,31.9)]):
        x=np.linspace(10.893,11.907,49)
        v=np.linspace(y-t*.014,Y+t*.014,37)
        levels['ground%d'%i]=probe(grid(np.r_[-x,x],v,[-1.]),[0.,0.,1.],0.,2)
        levels['front%d'%i]=probe(grid(np.r_[-x,x],[y+t*.46],np.linspace(.015,16.59,117)),[0.,-t,0.],y,1)
        levels['cap%d'%i]=probe(grid(np.r_[-x,x],v,[16.68]),[0.,0.,-1.],16.6,2)
    return levels
def previous(d,l):
    m,g,w=[readmesh(d,K,l,t)for t in ('','_Gls','_Win')]
    return sections(m,g,w,l,d)
if __name__=='__main__':
 for val in sys.argv[1:]:
    d=P(val)
    for s in (1,2,4,8):
        u=sample(d,2,s)
        print(val,s,{k:r['outside']for k,r in u.items()},flush=True)
    print(previous(d,2).keys())
