"""Construct compact shells from measured cross sections and labelled source geometry."""
from stpaul_shell import box,prism,link,band,finish,weave,fill_ring,footprint_ring
from loft import panel
from anchor_faces import fbx
from components import components,topology,weld
from rays import Mesh,unit
from window_match import support
from review import j,save
import numpy as np
from pathlib import Path
import sys
pi=np.pi
def cylinder(x,y,r,z,Z,n=6,phase=0):
    a=np.arange(n)*(2*pi/n)+phase
    xy=np.column_stack([x+r*np.cos(a),y+r*np.sin(a)])
    return prism(xy,2,z,Z)
def groups(m):
    return {min(g):g for g in components(m.p,m.t,.0001)}
def record(root,k,out,model,win=1):
    diag={};names=[]
    for b,v in model.items():
        idx=np.arange(v.size//3).reshape(-1,3)
        diag[b]=dict(start=len(names),triangles=len(v),topology=topology(v.reshape(-1,3),idx))
        names.extend([b]*len(v))
    xyz=np.concatenate(list(model.values()))
    p,t=weld(xyz.reshape(-1,3),np.arange(xyz.size//3).reshape(-1,3),1.e-6)
    shell=Mesh(p,t)
    layer=fbx(root,k,win,'_Win')[1] if win is not None else None
    rec=dict(detail=diag,surface=support(layer,shell) if layer else None,triangles=len(t),topology=topology(p,t,1.e-6))
    print(k,len(t),{k:len(v)for k,v in model.items()},rec['topology'],rec['surface'],flush=True)
    (out/k).parent.mkdir(exist_ok=True,parents=True)
    np.savez_compressed(out/(k+'.npz'),p=p,t=t,names=np.asarray(names))
    save(out/(k+'.json'),rec)
def avery(root):
    k="Columbia/AveryHall"
    m=fbx(root,k,1)[1]
    g=groups(m)
    def sub(*idx):return m.tri[np.concatenate([g[i]for i in idx])].copy()
    model={'wall':sub(13501),'roof':sub(4440),'vents':sub(*range(4445,4494,6)),
           'skylight':sub(13529),'eaves':sub(13573,13609,4752)}
    # Sloped end runs from the platform to grade. Preserve all four existing 0.714 m treads.
    top=1.666;z=-.238
    model['deck']=prism([(-8.437,-7.092),(-8.437,-10.424),(-1.892,-10.424),(-1.892,-12.328),
                        (4.8196,-12.328),(4.8196,-10.424),(8.937,-10.424),(8.937,-7.092)],2,z,top)
    model['ramp']=prism([(z,4.8196),(z,11.674),(0.,11.674),(top,4.8196)],1,-12.328,-10.424)
    for name in ['ramp','deck']:
        q=model[name];model[name]=q[~np.all(abs(q[:,:,0]-4.8196)<.00001,axis=1)]
    path=[[-12.328,z],[-15.184,z]]
    for i in range(4):
        path.extend([[-15.184+.714*j,(i+1)*.3332]for j in (i,i+1)])
    model['steps']=prism(path,0,-1.8444,2.3444)
    model['portal']=sub(173)
    model['sidelights']=sub(4652,4664)
    model['pier']=sub(363,427,491,555)
    xs=[-6.89,-2.13,2.63,7.39]
    model['capital']=np.concatenate([box(x-.714,x+.714,-9.9718,-8.3058,14.288,15.159) for x in xs])
    model['shaft']=np.concatenate([cylinder(x,-9.1388,.568,3.7584,14.293,5,pi/10) for x in xs])
    model['beam']=sub(619,625)
    wall=model['wall'];roof=model['roof']
    # Carry a continuous cover over the three joined eaves to the measured hipped roof outline.
    w=wall[~np.all(wall[:,:,2]>22.37,axis=1)]
    w[:,:,2][w[:,:,2]>22.37]=21.7056
    rim=footprint_ring([[-22.877,-7.847],[22.86,-7.847],[22.86,10.327],[-22.877,10.327]],21.7056)
    def lip(z):
        return footprint_ring([[-23.2168,-8.1868],[23.0266,-8.1868],[23.0266,10.6668],[-23.2168,10.6668]],z)
    q=roof[~np.all(roof[:,:,2]<22.38,axis=1)]
    q=np.round(q,4)
    end=footprint_ring([[-22.9312,-7.9012],[23.4312,-7.9012],[23.4312,10.3812],[-22.9312,10.3812]],22.372)
    model['wall']=w.round(4)
    model['roof']=q
    model['eaves']=np.concatenate([link(rim,lip(21.7056)),link(lip(21.7056),lip(22.294)),link(lip(22.294),end)])
    # Keep the buried underside of the landing and curb inside the foundation, not coincident with it.
    for name in ['deck','ramp','skylight']:
        t=model[name];t[:,:,2][t[:,:,2]<-.237]=-.233
    model['rail']=np.concatenate([prism([[-15.5767,-.238],[-11.9829,1.4994],[-11.9829,4.6573],[-15.5767,2.856]],0,x-.058,x+.058) for x in [-1.7492,2.2492]])
    return k,model
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    k,m=avery(root)
    record(root,k,out,m)
