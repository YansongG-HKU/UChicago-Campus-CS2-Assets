"""Physical cross-section at nine stations per bar and interstice on exported triangles."""
from bk_joinery import *
from PIL import Image
from scipy.ndimage import map_coordinates
from bk_screen import plan
def probe(d,e,paired,registered=None):
    ref=plan(d,paired);shell=raw(e,K,2);m=readmesh(e,K,2)
    filename=shell.f.with_name(shell.f.stem+'_BaseColor.png')
    alpha=np.asarray(Image.open(filename),float)[::-1,:,3]/255.
    mip=[alpha.reshape(512//f,f,512//f,f).mean((1,3)) for f in (1,2,4,8)]
    profile=[]
    for key,config in ref.masks.items():
        label,j=key
        ix=np.flatnonzero((ref.spans==j)&(ref.desc==label))
        check=ref.t
        if registered is not None and label=='horizontal' and j==5:
            check=registered
            delta=check[ix]-ref.t[ix]
            assert np.ptp(delta.reshape(-1,3),axis=0).max()<1.e-9
            assert abs(np.linalg.norm(delta[0,0])-.006)<1.e-6
        assert len(ix)==2 and np.max(abs(m.tri[ix]-check[ix]))<2.e-5
        pts=m.uv[ix][[0,0,0,1],[0,1,2,2]]
        start,end=config['bounds'];axis=config['axis']
        assert np.linalg.det(pts[1:3]-pts[0])>0
        cross=np.linspace(.006,.994,9)
        ordered=[np.tile([max(start,a),min(end,b)],(9,1))for a,b in sorted(config['ranges'])if b>start and a<end]
        if axis:
            z=np.asarray(config['upper'])
            ordered.append((1.-cross[:,None])*z[0]+cross[:,None]*z[1])
        keys=[]
        for i,x in enumerate(ordered):
            if i and np.all(x[:,0]>ordered[i-1][:,1]):keys.append((ordered[i-1][:,1],x[:,0],False))
            keys.append((x[:,0],x[:,1],True))
        for a,b,solid in keys:
            u,v=cross,(.5*(a+b)-start)/(end-start)
            if axis==0:u,v=v,u
            pos=pts[0]+u[:,None]*(pts[1]-pts[0])+v[:,None]*(pts[3]-pts[0])
            levels=[]
            for z in mip:
                val=map_coordinates(z,(len(z)*pos[:,::-1]-.5).T,order=1,mode='wrap')
                score=val.min() if solid else 1.-val.max()
                levels.append(round(float(score),6))
            profile.append(dict(slot=j,tag=label,solid=solid,limits=np.array([[a[0],b[0]],[a[-1],b[-1]]]).round(5).tolist(),score=levels))
    out={}
    for solid in (True,False):
        p=[s for s in profile if s['solid']==solid]
        x=np.array([s['score']for s in p])
        out['bars' if solid else 'bays']=dict(count=len(p),low=x.min(0).tolist(),below=(x<.5).sum(0).tolist(),stations=p)
    return out
if __name__=='__main__':
 r=probe(P(sys.argv[1]),P(sys.argv[2]),len(sys.argv)>3)
 for k,x in r.items():
    print(k,x['count'],x['low'],x['below'])
    for p in [p for p in x['stations']if p['score'][2]<.53][:7]:print(p)
