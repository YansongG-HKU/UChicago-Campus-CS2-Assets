from r_elevate import *
def plates(a):
    for i,s in a.groups.items():
        p=a.tri[s];lo,hi=bounds(p);x=.5*(hi[0]+lo[0])
        if abs(hi[0]-lo[0]-1.)>.0001 or not .73<hi[1]-lo[1]<1.25 or len(s)<10:continue
        if min(abs(x-x1)for x1 in [-24.695,2.305,13.305,26.305,29.305])>.0001:continue
        yield i,s,lo,hi,round(float(x),3)
def shoes(d,l,a,w,t,info):
    # Local roof reference from the modelled clerestory and the 45 cm
    # depth above it. Caps and the upper ends of the fittings stay fixed.
    near=asset(d,K,0)if l else a
    samples=w.tri[:48].reshape(-1,3)
    xs=np.linspace(-23.695,30.305,25)
    z=np.array([samples[abs(samples[:,0]-x)<.0001,2].max()+.45 for x in xs])
    out=[];adjust=[];posts=[]
    for i,s,lo,hi,x in plates(near):
        centre=(lo[1]+hi[1])*.5
        if x<0.:
            # Only the two exposed southern bases are outside the west wing.
            if centre>-31.5:continue
        if not l:
            q=t[s].copy()
            toe=abs(q[:,:,2]-lo[2])<.00008
            if x<0.:q[toe,2]=0.
            else:
                assert lo[2]>12.85
                q[toe,2]=np.minimum(q[toe,2],np.interp(q[toe,0],xs,z)-.00020)
            delta=float(np.max(abs(t[s]-q)))
            if delta>1e-5:
                adjust.append([int(i),x,round(float(centre),5),round(delta,6)])
                t[s]=q
        else:
            # Single simplified lug within the measured plan and height
            # of the near clamp, including paired plates where they meet.
            z1=hi[2]+.097
            panel=box(lo,[hi[0],hi[1],z1])
            toe=panel[:,:,2]<lo[2]+.00001
            if x<0.:
                panel[toe,2]=0.
            else:
                panel[toe,2]=np.minimum(panel[toe,2],np.interp(panel[toe,0],xs,z)-.0002)
            out.append(panel)
            posts.append([int(i),np.array(lo).round(6).tolist(),np.array(hi).round(6).tolist(),round(float(z1),5)])
    assert len(posts)==54 if l else len(adjust)>=45,(len(posts),len(adjust))
    info['anchor_seats']=adjust;info['simplified_shoes']=posts
    return out
def replace_stays(near,a,more,drop,info):
    # Use the actual near attachment elevations. The old LOD1 had an
    # unsupported intermediate attachment below the second row of collars.
    gone=[];new=[];joints=[]
    for g,s in a.groups.items():
        pts=a.tri[s];u,v=bounds(pts)
        if len(s)==8 and v[0]-u[0]>8 and 23.9<v[2]<24.2:
            gone.append(int(g));drop.update(s.tolist())
    for g,s in near.groups.items():
        if len(s)!=12:continue
        pts=near.tri[s];u,v=bounds(pts)
        if u[0]<-10. and (21.18<v[2]<21.4 or 25.17<v[2]<25.4):
            if v[0]-u[0]>8.:new.append(int(g))
            elif abs(v[0]-u[0]-.62)<.0001 and abs(v[2]-u[2]-.22)<.0001:joints.append(int(g))
            else:continue
            more.append((pts,near.q[s]))
    assert (len(gone),len(new),len(joints))==(25,50,10),(gone,new,joints)
    info['stays']=dict(removed_mid=gone,near_lines=new,near_collar=joints)
