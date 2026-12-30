"""Evaluate each strip in its own physical orientation against the corresponding 1:1 samples."""
from baker_stations import *
def study(ref,q,A,n=2449,rows=27):
    reports={}
    for (tag,j),config in ref.masks.items():
        ix=np.flatnonzero((ref.spans==j)&(ref.desc==tag))
        pts=q[ix][[0,0,0,1],[0,1,2,2]]
        start,end=config['bounds']
        h=np.linspace(.003,.997,rows)
        x=np.linspace(.0001,.9999,n)
        a,b=np.meshgrid(x,h)
        real_span=start+(end-start)*a
        solid=np.zeros((rows,n),bool)
        for low,high in config['ranges']:solid|=(real_span>=low)&(real_span<=high)
        if config['axis']:
            edge=np.array(config['upper'])
            u=(1.-h[:,None])*edge[0]+h[:,None]*edge[1]
            solid|=(real_span>=u[:,:1])&(real_span<=u[:,1:])
            a,b=b,a
        p=(pts[0]+a[:,:,None]*(pts[1]-pts[0])+b[:,:,None]*(pts[3]-pts[0]))*512.
        layers=[]
        for f in (1,2,4,8):
            v=probe(A,p,f,True);mask=v>=.5
            count=lambda t:(np.diff(np.pad(t.astype(int),((0,0),(1,1))))==1).sum(1)
            items=count(mask);want=count(solid)
            errs=int(np.sum(items!=want))
            every=np.max((solid^mask).sum(1)*((end-start)/n))
            layers.append([int(solid.sum()),int(mask.sum()),int((mask&solid).sum()),round(float(every),5),errs,int(np.min(items-want)),int(np.max(items-want))])
        reports[tag+str(j)]=layers
    return reports
def info(r):
    a=np.array(list(r.values()))
    for i in range(4):
        before,after,shared=a[:,i,:3].sum(0)
        print(2**i,'w',round(after/before,4),'iou',round(shared/(before+after-shared),4),'diff',int(a[:,i,4].sum()),int(a[:,i,5].min()),int(a[:,i,6].max()),'thick',np.round(np.max(a[:,i,1]/a[:,i,0]),3))
