"""Use the existing lower and upper rail ends, lamp axes and backing planes as connection sites."""
from geo import *
from building_parts import box
def seam(t,ids,l,R,extras,report,reveal,perimeter):
    lights=[];arches=[];rails=[]
    for i in np.unique(ids):
        if i==0:continue
        ix=np.flatnonzero(ids==i)
        p=t[ix];lo,hi=bounds(p);z=len(ix)
        if z==2 and ((abs(lo[2]-20)<.0001 and abs(lo[1]+16.155)<.0001)or (abs(lo[2]-16.70)<.0001 and abs(lo[1]-1.655)<.0001)):
            n=np.array([0.,-1,0])
            seat=16.1 if lo[2]>19 else -1.72
            high=-lo[1]+(.115 if l else .030)
            edge=perimeter(p)
            extras.append(reveal(edge,n,high,seat-.0004))
            arches.append([int(i),float(-lo[1]),high,seat])
        elif z==30 and abs(lo[2]-4.1)<.0001 and abs(hi[2]-5.01)<.0001:
            # The projected rear of the old lamp is 0.328 m clear of the support.
            # Carry a narrow plain mount from the rear axis to the diagonal wall.
            local=p@R
            p0,p1=bounds(local);u=((p0+p1)*.5)[0]
            c=(p0[2]+4.75)/2
            left=[u-.045,2.5/np.sqrt(2.)-.0005,c-.045]
            right=[u+.045,p0[1]+.1,c+.045]
            extras.append(box(left,right)[:,::-1]@R)
            lights.append([int(i),left,right])
        elif z==48 and .81<lo[2]<.83:
            # Five returns below the four sloping bars. The points are derived from the ends
            # and joints of the existing cap profiles. No additional baluster pattern.
            local=p@R
            u0=-.5/np.sqrt(2.);v=2.5/np.sqrt(2.)+2.05
            for a,b,c,sign in [(5.05,.9,.2,-1),(2.80,2.4,1.6,-1),(0,2.05,1.6,1),(2.80,2.4,1.6,1),(5.05,.9,.2,1)]:
                u=u0+sign*a
                assert np.linalg.norm(local-[u,v,b],axis=2).min()<.12
                left=[u-.055,v-.1,c-.008]
                right=[u+.055,v+.02,b-.01]
                extras.append(box(left,right)[:,::-1]@R)
                rails.append([int(i),left,right])
    assert (len(lights),len(arches),len(rails))==(2,3,5)
    report['attachments']=dict(lamps=lights,gable_sides=arches,stair_end_returns=rails)
