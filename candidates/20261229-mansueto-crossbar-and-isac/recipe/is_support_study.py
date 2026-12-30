from geo import *
from reveal_study import loose
I='Chicago/ISAC'
def leaves(m):
    g=group(m);support,off=loose(m)
    shell=Mesh(m.p,m.t[support])
    rows=[]
    for q in off:
        t=m.tri[q];lo,hi=bounds(t);size=hi-lo
        ax=int(np.argmin(size[:2]))
        j=1-ax;mm=(lo+hi)/2.
        D=np.zeros(3);D[ax]=1.
        if size[ax]<.00005:
            D=np.zeros(3);D[ax]=np.sign(np.median(m.n[q,ax]))
            if not D[ax]:D[ax]=np.sign(m.n[q[0],ax])
        pos=np.tile(mm,(35,1))
        vals=np.meshgrid(np.linspace(.06,.94,5),np.linspace(.05,.95,7))
        pos[:,[j,2]]=lo[[j,2]]+np.c_[vals[0].ravel(),vals[1].ravel()]*size[[j,2]]
        signs=[1]if size[ax]<.00005 else [1,-1]
        candidates=[]
        for sign in signs:
            n=D*sign
            ids,h,_=shell.cast(pos,np.broadcast_to(-n,pos.shape))
            good=(ids>=0)&(h<=.62)&(shell.n[ids]@n>.99)
            if not good.any():continue
            z=np.round((pos[good]@n)-h[good],4);cc=Counter(z)
            candidates.append((sum(good),int(n[ax]),tuple((float(z),int(c))for z,c in cc.most_common(3))))
        rows.append((q,lo,hi,ax,candidates))
    return rows
if __name__=='__main__':
 for l in [1,0]:
    a=readmesh(P(sys.argv[1]),I,l);g=group(a);obs=leaves(a)
    freq=Counter()
    for q,lo,hi,ax,rows in obs:
        if len(rows)!=1 or rows[0][0]!=35 or len(rows[0][2])!=1:print(l,int(q[0]),len(q),desc(a.tri[q]),rows)
        else:
            n=rows[0][1];x=rows[0][2][0][0];gap=round(min(lo[ax]*n,hi[ax]*n)-x,4)
            freq[('plane'if hi[ax]-lo[ax]<.00004 else 'set',float(gap))]+=1
    print(l,'OK',sum(freq.values()),freq)
