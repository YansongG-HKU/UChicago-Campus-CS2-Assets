from hvariants import *
def body(x,g,kind=0):
    T,b,p=frame(x,g)
    L,H=b(0);lo,hi=b(90)
    A0,B0=b(112);coping=b(8482)[1][2];lo1,hi1=b(8514);lo2,hi2=b(8520)
    # The horizontal roof volume projects above the pitch at both eaves.
    reach=A0[1]*(B0[2]-hi[2])/(B0[2]-A0[2])
    profile=[(L[1],0.),(L[1],lo1[2]),(lo1[1],hi1[2]),(lo2[1],hi2[2]),(lo[1],hi2[2]),(lo[1],hi[2]),(reach,hi[2]),(0.,B0[2])]
    section=profile+list(reversed([(-y,z)for y,z in profile[:-1]]))
    s=b(43588)[0][0]
    body=[prism(section,-s,s,0)]
    porch,end=b(65907);porch[1]-=.01
    body.append(cub(*porch,*end))
    for i in (21588,43588):
        left,right=b(i);lo0,hi0=b(i+5226)
        high=hi0[2];deck=34.0012
        x0,X=b(40122);z1=x0[2];z2=X[2];w=b(21588)[0][0]-x0[0]
        y0,Y=b(26834);d=b(21588)[0][1]-y0[1]
        w2=b(21588)[0][0]-b(40128)[0][0];d2=b(21588)[0][1]-b(26840)[0][1]
        def plate(w,d,z):return xy(*(left[:2]-[w,d]),*(right[:2]+[w,d]),z)
        if kind&2:
            ext=hull(plate(0.,0.,z1),plate(w,d,z2),plate(w2,d2,high))
        else:ext=hull(plate(0.,0.,z1),plate(w,d,z2),plate(w,d,high))
        tower=cub(*left,*right[:2],z1)
        tower+=ext
        if not kind&1:tower-=cub(*(left[:2]+.32),deck,*(right[:2]-.32),high+.1)
        body.append(tower)
    for i in (36964,58964):
        stair,top=b(i);body.append(cub(*stair,*top))
    solid=unite(body)
    assert len(solid.decompose())==1
    return extract(solid)
