"""Fit upper and lower mitres as pairs. Keep the original pane and window
masks, the slope of the heads, and the wall, including its shared edge."""
from bk_screen import *
def trim(T,ref,paired):
    a=plan(ref,paired)
    m=raw(ref,K,0)
    F,C=matches(m,0,ref)
    T=T.copy()
    records=[]
    caps=[]
    def get(j,tag):
        return np.flatnonzero((a.spans==j)&(a.desc==tag))
    for j in range(2,13):
        _,_,_,w,o,R=F[j]
        # Capture the depth of the existing end frames and sill prisms.
        sills=[r for r in C[j]if r[5]=='B' and r[1]==12 and abs(r[3][1]-.16)<.00001 and abs(r[4][1]-.24)<.00001]
        assert len(sills)==(2 if j==6 else 1)
        assert all(abs(r[4][2]-.14)<.00001 for r in sills)
        depth=float(sills[0][4][2])
        jamb,head,fold,seat=[get(j,s)for s in ('jamb','head','fold','seat')]
        use=np.r_[jamb,head,fold,get(j,'lintel')]
        t=(T[use]-o)@R
        record=dict(bay=j,control_sills=[r[0]for r in sills],depth_m=depth)
        if j==6:
            # Three portions of the entrance head, flanking and above the door.
            upper=[r for r in C[j]if r[5]=='B'and r[4][0]-r[3][0]>2. and r[3][1]>5.9 and r[4][1]<6.4]
            assert len(upper)==3 and all(abs(r[3][2]-.06)<.0001 and abs(r[4][2]-depth)<.0001 for r in upper)
            record.update(control_heads=[r[0]for r in upper],rear_m=float(upper[0][3][2]))
            lo=record['rear_m']
            L=t[a.desc[use]=='head'][0,0];U=t[a.desc[use]=='head'][0,1]
            # The inner fold and soffit meet at the measured rear edge.
            for row in t[-4:]:
                for p in row:
                    if p[2]>=0:continue
                    right=p[0]>w*.5
                    p[0]=(w if right else 0.)+(U[0]-w if right else L[0])*(lo/.16)
                    p[2]=lo
                    p[1]-=(lo+.002)*.39
            for row in t[-2:]:
                for p in row:
                    if p[2]<.13:
                        v=t[-4:-2]
                        p[:]=v[(abs(v[:,:,0]-p[0])<.01)&(v[:,:,2]<.07)][0]
        # Trim just the four inner upper stops on the two entrance corners.
        # End the return 3 mm forward of the 110 mm plane at the high light.
        stops=[]
        for right in (False,True):
            if not ((j==5 and right)or j==6 or (j==7 and not right)):continue
            match=(a.desc[use]=='jamb')&((t[:,:,0].mean(1)>w*.5)==right)
            v=t[match]
            assert len(v)==2
            outer=v[(v[:,:,2]>.15)&(v[:,:,1]>5.)][0]
            inner=v[(v[:,:,2]<0.)&(v[:,:,1]>5.)][0]
            z=inner+(outer-inner)*((.113-inner[2])/(outer[2]-inner[2]))
            z[1]=outer[1]
            v[(v[:,:,2]<0.)&(v[:,:,1]>5.)]=z
            t[match]=v
            stops.extend(use[match].tolist())
        record['upper_stops']=stops
        active=t[:,:,2]>.15
        t[:,:,2][active]=depth
        t[:,:,0][active&(t[:,:,0]<w/2)]*=depth/.16
        sel=active&(t[:,:,0]>w/2)
        t[:,:,0][sel]=w+(t[:,:,0][sel]-w)*(depth/.16)
        T[use]=o+t@R.T
        if j==5:
            # Keep both distinct planes of aluminium, still clear of the pane.
            horizontal=get(j,'horizontal')
            u=(T[horizontal]-o)@R
            assert np.max(abs(u[:,:,2]-.144))<.00001
            u[:,:,2]=depth-.002
            T[horizontal]=o+u@R.T
            record.update(horizontal=horizontal.tolist(),translation_m=-.006)
            use=np.r_[use,horizontal]
        s=(T[seat]-o)@R
        data=[]
        cap=t[a.desc[use[:len(t)]]=='fold']
        for right in (0,1):
            part=cap[(cap[:,:,0]>w*.5)==right]
            tip=part[part[:,2]>.13][0]
            if j==6:
                layer=s[5*right:5*right+5]
                sign=1.-2*right
                root=w*right
                lateral=root+sign*.036
                arr=(abs(layer[:,:,0]-root)<.07)
                layer[:,:,0][arr&(layer[:,:,2]>.15)]=tip[0]
                layer[:,:,0][arr&(layer[:,:,2]<0.)]=lateral
                layer[:,:,2][layer[:,:,2]>.15]=depth
                # Each half uses its former two diagonals to close the sill.
                # Reassign the freed end triangles to cap the sloping head.
                vertices=layer[[0,0,0,2],[0,1,2,2]]
                layer[:4]=vertices[np.array([[0,1,2],[0,2,3],[1,0,3],[1,3,2]])]
                underside=t[-2:]
                base=underside[((underside[:,:,0]>w*.5)==right)&(underside[:,:,2]>.13)][0]
                rear=part[part[:,2]<.13][0]
                triangle=np.array([tip,base,rear])
                if normal(triangle[None])[0,0]*sign>0:triangle=triangle[::-1]
                layer[4]=triangle
                caps.append(int(seat[5*right+4]))
            else:
                low=part[part[:,2]<.01][0]
                # Opposite diagonals produce a closed four-face sill. Match
                # the full projected head to avoid exposing its underside.
                y=(.184,.178 if right else .159)
                data.append([[tip[0],y[0],depth],[low[0],y[1],low[2]]])
        if j!=6:
            con=np.array([data[0][0],data[1][0],data[1][1],data[0][1]])
            s=con[np.array([[0,1,2],[0,2,3],[1,0,3],[1,3,2]])]
        T[seat]=o+s@R.T
        record.update(seats=seat.tolist(),faces=np.r_[use,seat].tolist())
        records.append(record)
    assert len(caps)==2
    return T,records,np.array(caps)
