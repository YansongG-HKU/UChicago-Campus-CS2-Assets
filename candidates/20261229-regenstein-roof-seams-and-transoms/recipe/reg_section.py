"""Retest six discrete treads, five deck elevations and the three glazed openings, in model metres."""
import numpy as np
def grid(*axes):return np.stack(np.meshgrid(*axes,indexing='ij'),axis=-1).reshape(-1,len(axes))
def cast(m,p,ax=2,s=-1):
    p=np.asarray(p,dtype=float);d=np.zeros_like(p);d[:,ax]=s
    i,t,w=m.cast(p,d)
    return i,p[:,ax]+t*s
def exact(m,p,goal,ax=2,s=-1,eps=.000055):
    i,h=cast(m,p,ax,s);ok=(i>=0)&(m.n[i,ax]*s<0)
    err=abs(h-np.asarray(goal))
    if not (ok&(err<eps)).all():
        sel=np.flatnonzero(~ok|(err>=eps));t=sel[:4]
        raise ValueError((len(sel),p[t],h[t],i[t],np.broadcast_to(np.asarray(goal),h.shape)[t]))
    return dict(samples=len(h),min_max_m=np.array([min(h),max(h)]).round(7).tolist(),max_abs_error_m=round(float(np.max(err)),7))
def section(m,g,l,bevel):
    x=np.linspace(14.85,22.34,197)
    stairs=[]
    for j in range(6):
        a=-23.5575+j*.42
        s=grid(x,np.linspace(a+.027,a+.392,26),[2.14])
        stairs.append(exact(m,s,(j+1)*.14))
    walk=exact(m,grid(x,np.linspace(-21.013,-20.659,24),[1.84]),.84)
    centres=np.array([10.846,18.256,26.239])
    centres=np.r_[9.38,12.31,16.34,20.17,24.77,27.7,centres]
    points=grid(np.concatenate([centres+dx for dx in [-.014,0,.014]]),[-20.56],np.linspace(.91,2.96,147))
    d=np.min(abs(points[:,0,None]-np.array([9.346,12.346,16.306,20.206,24.739,27.739])),axis=1)
    goal=-20.4125+.0385*np.clip(1.-d/.07,0.,1.) if bevel and l==2 else -20.4125
    frames=exact(m,points,goal,1,1)
    panes=[];glass=[];vestibule=[]
    for x,X in [(9.416,12.276),(16.376,20.136),(24.809,27.669)]:
        for a,b in [(x,(x+X)*.5-.035),((x+X)*.5+.035,X)]:
            panes.append(grid(np.linspace(a+.028,b-.028,28),[-20.555],np.linspace(.932,2.923,83)))
        panes.append(grid(np.linspace(x+.028,X-.028,67),[-20.555],np.linspace(3.067,3.119,9)))
    u=np.concatenate(panes)
    glass=exact(g,u,-20.3825,1,1)
    vestibule=exact(m,u,-15.6875,1,1)
    # Probe roof decks away from raised plant and copings. The centre
    # band and western stacks have independent roof planes.
    decks=[]
    for x,X,y,Y,z in [(-50.,-33.,-50.,7.,25.73),(-30.,-12.,-47.,19.,27.93),
        (-8.,7.,-37.,-.5,30.13),(11.,45.,-17.,30.,27.93),(44.,50.,-56.,-44.,17.23)]:
        decks.append(exact(m,grid(np.linspace(x,X,87),np.linspace(y,Y,111),[38.]),z))
    plant=[]
    for x,y,X,Y,z in [(15.,35.,23.,45.,29.41),(28.5,33.,35.5,41.,29.11),(-40.25,8.9,-37.75,11.1,26.48),
        (-18.25,20.9,-15.75,23.1,28.68),(-4.25,-.1,-1.75,2.1,30.88),(19.75,46.9,22.25,49.1,28.68)]:
        plant.append(exact(m,grid(np.linspace(x+.27,X-.27,29),np.linspace(y+.27,Y-.27,33),[36.]),z))
    return dict(stairs=stairs,landing=walk,mullions=frames,glass=glass,rear_sill=vestibule,roofs=decks,mechanical=plant)

def rises(m,l):
    measurements=[]
    # Four internal deck steps. Clear the 70 mm coping and all equipment.
    for ax,ref,sign,low,high,left,right in [
        (0,-31.7874,-1,25.73,27.93,-48.,37.),
        (0,-9.6651,-1,27.93,30.13,-37.,51.),
        (0,8.5196,1,27.93,30.13,-18.,48.),
        (1,-43.,-1,17.23,27.93,43.32,51.2)]:
        a=np.array([ref+sign*1.1]);v=np.linspace(left,right,163);z=np.linspace(low+.18,high-.17,79)
        p=grid(a,v,z)if not ax else grid(v,a,z)
        i,got=cast(m,p,ax,-sign)
        residual=(got-ref)*sign
        measurements.append(dict(axis=ax,x_or_y=ref,span=[left,right],levels=[low,high],count=len(i),miss=int((i<0).sum()),
           reverse=int((sign*m.n[i,ax]<.999).sum()),min_max_mm=np.round([np.min(residual)*1000.,np.max(residual)*1000.],6).tolist()))
    return measurements
