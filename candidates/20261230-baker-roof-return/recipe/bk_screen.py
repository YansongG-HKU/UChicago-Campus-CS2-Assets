"""Retain the distant 3D pane locations. Unique high density, one-dimensional cutouts for repeated metal bars."""
from bk_joinery import *
def lip(p,paired):
    a=p.m
    g=a.groups[452]
    t=a.tri[g]
    assert len(t)==48
    # Four indices per bay: parallel inner and outer outlines of the existing sloped flashing.
    rows=[]
    for i in range(0,48,2):
        x=t[i,0];y=t[i,1];v=t[i,2];u=t[i+1,2]
        assert np.array_equal(t[i+1,:2],[x,v])
        X=x-[0.,0.,.22];Y=y-[0.,0.,.22]
        if paired and i==36:continue
        rows.extend([[x,y,v],[x,v,u],[u,v,Y],[u,Y,X]])
    p.add(rows,'lip')
def quad(x,X,z,Z,r):
    return np.array([[x,z,r],[X,z,r],[X,Z,r],[x,Z,r]])[[[0,1,2],[0,2,3]]]
def plan(d,paired=False,version=1):
    m=raw(d,K,2)
    p=Plan(m)
    f,c=matches(m,2,d)
    g=wall(m)
    p.keep(g[~np.isin(g,f[13][2])]if paired else g,'envelope')
    for i in (81,93,432,444):
        p.keep(m.groups[i],'skylight' if i<100 else 'step')
    lip(p,paired)
    p.masks={}
    for j in range(2,13):
        ax,h,ix,b,o,R=f[j]
        def add(t,label):p.add(o+np.array(t)@R.T,label,j)
        def strip(x,X,z,Z,d,tag,values):
            t=quad(x,X,z,Z,d)
            p.masks[tag,j]=values
            add(t,tag)
        vertical=[];heads=[];top=[];other=[]
        for i,k,s,lo,hi,tag in sorted(c[j]):
            if tag!='B'or k!=2 or s<.05:continue
            t=(m.tri[m.groups[i]]-o)@R
            if lo[1]>.19 and lo[1]<.21 and hi[1]>4.8:
                vertical.append((lo[0],hi[0],i));continue
            if lo[1]>4.89 and lo[0]>.015 and hi[0]<b-.015:
                heads.append(t);continue
            if lo[1]>4.1 and lo[0]<.01 and hi[0]>b-.01:top.append(t);continue
            if lo[1]>.15 and lo[1]<.17 or abs(lo[1]-1.4)<.005 or abs(lo[1]-2.9)<.005:continue
            other.append((i,t))
        assert len(top)==1 and len(heads)==(3 if j==6 else 1),(j,heads,top)
        # The raking head and window height follow the two outer stop stations.
        left=min(heads,key=lambda t:t[:,:,0].min());right=max(heads,key=lambda t:t[:,:,0].max())
        def end(t,sign):
            x=t.reshape(-1,3)
            z=x[:,0]*sign
            a=x[z>z.max()-.001]
            return a[0,0],min(a[:,1]),max(a[:,1])
        L=end(left,-1);U=end(right,1)
        def head(u):return np.array(L[1:])+(u-L[0])/(U[0]-L[0])*(np.array(U[1:])-L[1:])
        x=.018 if j==6 else .0255;X=b-x
        v=.128 if j in (5,6)else .100
        q=.144 if j in (5,6)else .13
        H=.16
        h0,H0=head(x);h1,H1=head(X)
        bars=[(float(lo),float(hi))for lo,hi,i in vertical]
        K0=(h0+H0)*.5;K1=(h1+H1)*.5
        if j==6:
            # Over-light has its own central post, beyond the moving leaves.
            assert {i for i,t in other}=={154,156,158,294,298},[i for i,t in other]
            for i,t in other:
                if i==298:
                    bars.append((float(t[:,:,0].min()),float(t[:,:,0].max())))
                    continue
                if i==294:
                    t[:,:,2]=.154
                    t=ridge(t,np.zeros(3),np.eye(3));t[:,:,2][t[:,:,2]<.14]=.119
                if i==294:add(t,'door')
        else:assert not other,other
        for tag,start,stop in ([('vertical',x,b/2),('vertical2',b/2,X)] if b>12 else [('vertical',x,X)]):
            p.masks[tag,j]=dict(axis=0,bounds=[start,stop],ranges=bars)
            u=.05 if j==6 else .175
            add(np.array([[start,u,v],[stop,u,v],[stop,head(stop).mean(),v],[start,head(start).mean(),v]])[[[0,1,2],[0,2,3]]],tag)
        # Preserve the horizontal and vertical reveal offsets to avoid a coincident area.
        intervals=[(.16,.24),(1.40,1.475),(2.90,2.975)]
        if j==6:
            intervals=intervals[1:]
        t=top[0].copy()
        ta=t.reshape(-1,3)
        def upright(end):
            z=ta[np.abs(ta[:,0]-end)<.01,1]
            return [float(z.min()),float(z.max())]
        topbar=[upright(0.),upright(b)]
        end=max(y[1]for y in topbar)
        strip(x,X,intervals[0][0],end,q,'horizontal',dict(axis=1,bounds=[intervals[0][0],end],ranges=intervals,upper=topbar))
        slope=(H1-H0)/(X-x)
        def ztop(u,d,H0=H0):return H0+(u-x)*slope+.39*(H-d)
        ends=[]
        for sign in [1.,-1.]:
            edge=0. if sign>0 else b
            width=.036 if j==6 else .051
            exposed=(j==2 and sign>0)or(j==12 and sign<0)
            if exposed:
                cut=edge+sign*width*.5
            else:
                other=f[j-int(sign)][0]
                cut=edge+H*(other@R[:,0])/(1.+ax@other)
            ends.append(cut)
            pts=np.array([[edge,.159,-.001],[cut,.159,H],[edge+sign*width,.159,-.001]])
            high=pts.copy();high[:,1]=ztop(high[:,0],high[:,2])-.004
            ids=np.array([[0,1,4],[0,4,3],[1,2,5],[1,5,4]])
            u=np.vstack([pts,high])[ids if exposed else ids[2:]]
            if sign<0:u=u[:,::-1]
            add(u,'jamb')
        left,right=ends
        h0,H0=head(left);h1,H1=head(right)
        h0-=.002;h1-=.002
        add(np.array([[left,h0,H],[right,h1,H],[right,H1,H],[left,H0,H]])[[[0,1,2],[0,2,3]]],'head')
        above=np.array([[u,ztop(u,z),z] for u,z in [(0.,-.001),(b,-.001),(right,H),(left,H)]])
        add(above[[[0,3,2],[0,2,1]]],'fold')
        spans=[(left,right,0.,b)]if j!=6 else [(left,2.7452,0.,2.7452),(6.0252,right,6.0252,b)]
        for x0,x1,l0,l1 in spans:
            z=.198 if j==6 else .184
            dbl=np.array([[x0,z,H],[x1,z,H],[l1,.178,-.001],[l0,.178,-.001],[l1,.159,-.001],[l0,.159,-.001]])
            pieces=[[0,1,2],[0,2,3],[1,0,5],[1,5,4]]
            if j==6:
                pieces+=[[1,4,2]] if x0==left else [[0,3,5]]
            add(dbl[pieces],'seat')
        if j==6:add((above-[0.,.038,0.])[[[0,2,3],[0,1,2]]],'lintel')
    bind(p,f)
    chain(p,f,paired)
    return p.complete()
def bind(p,f):
    # Obtain continuously mitred heads. Join both outer vertices and both
    # embedded corners, avoiding a crack even if adjacent slopes differ.
    terminals={}
    for j in range(2,13):
        fold=next(t for t,s,n,_ in p.areas if s=='fold'and n==j)
        terminals[j]=[fold[0,1].copy(),fold[0,2].copy()]
    for j in range(2,12):
        a=terminals[j][1];b=terminals[j+1][0]
        assert np.linalg.norm(a-b)<.009,(j,a,b)
        a[2]=b[2]=(a[2]+b[2])*.5
    for i,(t,tag,j,ix) in enumerate(p.areas):
        if tag not in ('head','fold','jamb','lintel'):continue
        ax,h,ii,w,o,R=f[j]
        u=(t-o)@R
        a,b=terminals[j];x,y,z=(a-o)@R;X,Y,Z=(b-o)@R
        k=.39
        target=y+(Y-y)*(u[:,:,0]-x)/(X-x)+k*(z-u[:,:,2])
        change=u[:,:,1]>1. if tag=='jamb'else np.ones_like(target,bool)
        if tag=='head':
            change=u[:,:,1]>target-.04
        if tag=='lintel':target-=.038
        t[:,:,2][change]=target[change]
        if tag in ('fold','lintel'):
            for at,left in [(a,True),(b,False)]:
                is_end=(u[:,:,0]<w*.5)==left
                lo=(u[:,:,2]<.0001)&is_end
                depth=-.002
                ref=o+(0. if left else w)*R[:,0]
                if (left and j==2)or(not left and j==12):direction=ax
                else:
                    other=f[j-1 if left else j+1][0]
                    direction=(ax+other)/(1.+ax@other)
                t[lo]=ref+depth*direction+[0.,0.,at[2]+.063-(.038 if tag=='lintel' else 0.)]
        if tag=='jamb':
            t[:,:,2][change&(u[:,:,2]<.0001)]-=.005
            if j in (2,12):
                at=a if j==2 else b
                sel=(np.abs(u[:,:,0]-(0 if j==2 else w))<.00001)&(u[:,:,2]<.0001)
                t[sel]-=.001*ax
                t[:,:,2][sel&change]=at[2]+.063
def chain(p,f,paired):
    chains=[[17],[14,15,16,0,1]] if paired else [[17,13,14,15,16,0,1]]
    for spans in chains:
        for k,j in enumerate(spans):
            n,_,_,w,o,R=f[j]
            def end(leading):
                a=o.copy() if leading else o+w*R[:,0]
                edge=k==0 if leading else k==len(spans)-1
                if edge:
                    a+=R[:,0]*(.0022 if leading else -.0022)
                    direction=n
                else:
                    other=f[spans[k-1 if leading else k+1]][0]
                    direction=(n+other)/(1.+other@n)
                return np.array([a+direction*d+[0.,0.,h] for h,d in ((.23,-.0025),(.29,-.0025),(.26,.15))])
            pts=np.vstack([end(True),end(False)])
            rows=[[0,3,5],[0,5,2],[2,5,4],[2,4,1]]
            if k==0:rows.append([0,2,1])
            if k==len(spans)-1:rows.append([3,4,5])
            t=pts[rows]
            inside=((t.mean(1)-pts.mean(0))*normal(t)).sum(1)<0.
            t[inside]=t[inside,::-1]
            p.add(t,'blade',j)
if __name__=='__main__':
 d=P('v210c')
 p=plan(d)
 print('parts',Counter(p.desc.tolist()),'masks',len(p.masks))
 check(d,p,2)
