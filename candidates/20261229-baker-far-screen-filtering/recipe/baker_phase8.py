"""Choose the span on a binary16 grid for each far mullion screen."""
import numpy as np
def phase(config,W=512):
    if config['axis']:return 8.,W-8.
    o,p=config['bounds']
    z=np.array([(max(a,o),min(b,p))for a,b in config['ranges']if a<p and b>o])
    u=(z-o)/(p-o)
    ends=np.arange(6.,37.13,.25)
    left,right=np.meshgrid(ends,W-ends)
    left=left.reshape(-1,1);right=right.reshape(-1,1)
    a,c=(u[None,:]*(right-left)[:,:,None]+left[:,:,None]).transpose(2,0,1)
    mid=(a+c)*.5
    a[:,u[:,0]<1.e-8]=0.
    c[:,u[:,1]>1.-1.e-8]=W
    def weight(f,cap=0.):
        x=mid/f-.5;n=np.floor(x);start=n*f
        def cover(s):
            v=np.minimum(f,np.maximum(0.,np.minimum(c,s+f)-np.maximum(a,s)))
            if cap:
                stop=np.floor(c+.5)+1.
                begin=np.floor(a+.5)-1.
                v+=cap*(np.clip(begin-s,0.,f)+np.clip(s+f-stop,0.,f))
            return v/f
        return (n+1-x)*cover(start)+(x-n)*cover(start+f)
    A=weight(4).min(1)
    B=weight(2).min(1)
    C=weight(8,.368).min(1)
    D=weight(8)
    val=3.*np.minimum(A,.63)+np.minimum(B,.89)+3.5*np.minimum(C,.58)+.4*D.min(1)+D.mean(1)+.0005*(right-left)[:,0]
    i=np.argmax(val)
    return float(left[i,0]),float(right[i,0])
