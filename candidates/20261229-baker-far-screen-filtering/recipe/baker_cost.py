"""Prefer additional coverage in texels with minimal influence on the 2:1 and 4:1 cutoff."""
import numpy as np
def fees(weights,p0,a,unit,chosen,f,N=48):
    from baker_stations import probe
    w=len(a)//unit
    p=p0[:,::3]
    x=np.linspace(-1.25*f,1.25*f,N+1)
    test=p[:,:,None,:]+np.c_[x,x*0.]
    b=test.reshape(-1,2)
    b=b[(b[:,0]>.5*f)&(b[:,0]<512-.5*f)]
    old=probe(a,b,f)
    select=(old>.035)&(old<.5)
    old=old[select]
    W=weights(b[select],f//unit)[:,chosen]
    loss=np.exp(-((.5-old)/.123)**2)+.07*old
    return W.T@loss
