from geo import *
def ridge(d):
    xx,yy=np.meshgrid(np.linspace(55.55,55.80,501),np.linspace(-.1,.1,81))
    x=np.r_[-xx.ravel(),xx.ravel()];y=np.tile(yy.ravel(),2)
    o=np.c_[x,y,np.full_like(x,25)]
    out=[]
    for l in range(3):
        m=readmesh(d,'HenryCrownFieldHouse',l)
        f,t,w=m.cast(o,np.broadcast_to([0.,0.,-1.],o.shape))
        z=25-t
        low=z<21.76-abs(y)-.0005
        out.append(dict(samples=len(f),missing=int(sum(f<0)),below_crest=int(sum(low)),minimum_m=float(np.min(z)),
            high_m=float(np.max(z)),wrong_face=int(sum((f>=0)&(m.n[f,2]<0))),west_under=int(sum(low&(x<0))),east_under=int(sum(low&(x>0)))))
    return out
if __name__=='__main__':
    p,q,out=map(P,sys.argv[1:4])
    v=dict(x_abs_m=[55.55,55.8,501],y_m=[-.1,.1,81],reference_crest_m='21.76 - abs(y)',threshold_m=.0005,before=ridge(p),after=ridge(q))
    print(v,flush=True)
    savej(out,v)
