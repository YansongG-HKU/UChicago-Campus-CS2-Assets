"""Closed four-face stays at the measured cable and upper brace coordinates."""
from building_parts import oriented
import numpy as np
def thin(a,b,v,w):
    a=np.array(a);b=np.array(b)
    p=np.array([a-v,a+v,b-w,b+w])
    return oriented(p[[[0,1,2],[1,3,2],[0,3,1],[0,2,3]]],p.mean(0))
def steel():
    mast=[];cable=[];east=[]
    for y in [-48.,-26.,10.,30.,50.]:
        for x,offset,end,z in [(-16.595,-1.25,-10.759,30.56298),(-16.595,1.25,-10.759,30.56298),(-14.495,0.,-10.591,30.54663)]:
            mast.append(thin([x,y+offset,0.],[end,y+offset*.080,z],[.194,.188,0.],[.193,-.190,0.]))
        for delta in (-5.8,0.,5.8):
            cable.append(thin([-10.74185,y,30.24149+delta*.003],[26.305,y+delta,13.54392],[0.,.054,.061],[0.,.054,-.061]))
        cable.append(thin([-10.74185,y,30.24149],[-24.695,y+3.,.62],[0.,.075,.076],[0.,.075,-.076]))
    for y in [-47.5,-26.5,11.333333,30.,48.666667]:
        east.append(thin([28.305,y,13.02],[27.305,y,20.046],[.164,.145,0.],[.17,-.145,0.]))
    return dict(masts=np.vstack(mast),stays=np.vstack(cable),props=np.vstack(east))
def seat(rod,mesh):
    ends=np.unique(rod.reshape(-1,3),axis=0)
    lo,hi=np.split(ends[ends[:,2].argsort()],2)
    v=lo.mean(0)-hi.mean(0);v/=np.linalg.norm(v)
    if lo[0,0]>0.:
        i,z,_=mesh.cast(lo,np.broadcast_to(v,lo.shape))
        assert i.min()>=0 and z.max()<1.2 and z.min()>.0001
        z+=.0002
    elif lo[:,1].max()<-32.:
        z=-lo[:,2]/v[2]
        assert z.min()>.05 and z.max()<.85
    else:return rod
    moved=rod.copy()
    for origin,length in zip(lo,z):
        m=np.linalg.norm(rod-origin,axis=2)<1.e-9
        moved[m,:]+=v*length
    return oriented(moved,moved.mean((0,1)))
def supported(roof):
    parts=steel()
    parts['stays']=np.vstack([seat(x,roof)for x in parts['stays'].reshape(-1,4,3,3)])
    return parts
