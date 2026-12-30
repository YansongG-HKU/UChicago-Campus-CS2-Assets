"""Recalculate the frontmost face of candidate pixels using the imported geometry in double precision."""
from geo import *
from reg_fit import R
from ortho import axes
from rock_visibility import exact
def face_check(a,N,m,angles):
    observed=[];count=0;flagged=0
    for e in angles:
        for az in np.arange(0,360,360/m):
            [p],step,o=project([(a.p,a.t)],az,e,N)
            z,i=raster(p,a.t,N)
            live=i>=0;count+=int(live.sum())
            d=(a.n@axes(az,e)[:,2])
            rows=np.argwhere(live&(d[i]<0))
            if not len(rows):continue
            flagged+=len(rows)
            vertices=p[a.t,:2]
            x0,y0=vertices.min(1).T-1.e-7
            x1,y1=vertices.max(1).T+1.e-7
            for y,x in rows:
                X=x+.5;Y=y+.5
                keep=np.flatnonzero((x0<X)&(y0<Y)&(x1>X)&(y1>Y))
                j=exact(p,a.t[keep],X,Y)
                if not j or j[0]['side']!='back':continue
                entry=j[0];face=int(keep[entry['face']])
                observed.append(dict(face=face,x=int(x),y=int(y),azimuth=float(az),elevation=float(e)))
    return dict(resolution=N,views=m*len(angles),hits=count,raster_back=flagged,verified_back_hits=len(observed),affected_faces=len({x['face']for x in observed}),examples=observed[:48])
def compare(d,extra=False):
    out=[]
    for l in range(3):
        a=readmesh(d,R,l)
        q=face_check(a,612,16,(.2,2,10,21,42,66,89))
        print(l,q['hits'],q['verified_back_hits'],q['affected_faces'],flush=True)
        out.append(q)
    return out
if __name__=='__main__':savej(P(sys.argv[2]),compare(P(sys.argv[1])))
