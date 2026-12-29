"""Choose chart endpoints on the exact half grid without growing, dropping or shifting any bar."""
import numpy as np
def phase(config,W=512):
    if config['axis']:return 8.,W-8.
    o,p=config['bounds']
    z=np.array([(max(a,o),min(b,p))for a,b in config['ranges']if a<p and b>o])
    u=(z-o)/(p-o)
    ends=np.arange(7.,31.13,.25)
    left,right=np.meshgrid(ends,W-ends)
    left=left.reshape(-1,1);right=right.reshape(-1,1)
    a,c=(u[None,:]*(right-left)[:,:,None]+left[:,:,None]).transpose(2,0,1)
    mid=(a+c)*.5
    a[:,u[:,0]<1.e-8]=0.
    c[:,u[:,1]>1.-1.e-8]=W
    def weight(f):
        x=mid/f-.5
        n=np.floor(x)
        start=n*f
        def cover(s):return np.minimum(1.,np.maximum(0.,np.minimum(c,s+f)-np.maximum(a,s))/f)
        return (n+1-x)*cover(start)+(x-n)*cover(start+f)
    lo=weight(4).min(1)
    score=(lo.clip(0,.625)*14.+np.minimum(weight(2).min(1),.94)+
        np.minimum(weight(8),.5).mean(1)*.4+.001*(right-left)[:,0])
    i=np.argmax(score)
    return float(left[i,0]),float(right[i,0])
if __name__=='__main__':
    from bk_screen import plan,P
    b=plan(P('v210c'))
    for k,v in b.masks.items():
        if not v['axis']:print(k,phase(v))
