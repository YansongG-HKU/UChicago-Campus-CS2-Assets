"""Current export group, three companion bodies. Work per source triangle in metres."""
from mitchell_detail import *
import shapely as sh
from surface import normal
from support_scan import tags
from mitchell_check import names
def moved(a,dest,cut,xyz,stat):
    changed=np.max(abs(xyz-a.tri),axis=(1,2))>1.e-7
    sub=changed&~cut
    old,new=normal(a.tri[sub]),normal(xyz[sub])
    if len(old):
        assert np.min((old*new).sum(1))>.979
    tilted=(new*old).sum(1)<.99999999
    N=a.n[sub].copy();N[tilted]=new[tilted,None,:]
    stat['recalculated_normals']=int(tilted.sum())
    report=a.write(dest/'edits',np.where(changed|cut)[0],xyz[sub],a.q[sub],N,eps=1.e-7)
    return {**stat,**report}
def prepare(root,dest,name,level):
    k='Chicago/'+name;H=name=='HutchinsonCommons';R=name=='ReynoldsClubhouse';M=name=='MandelHall'
    a=Asset(root/'staged',root/'cache',k,name,level)
    m=Mesh(a.p,a.t)
    cut=covered(m)if level!=2 else np.zeros(len(a.t),bool)
    xyz=m.tri.copy()
    stat=Counter()
    stat['shorter_reveals']=int(cut.sum());stat['overlap_m2']=round(float(m.area[cut].sum()),6)
    C=[-5.7925,31.] if H else [17.7075,13.] if R else [13.7075,-22.]
    for i,ids in sorted(a.groups.items()):
        p=m.tri[ids]
        lo=p.min((0,1));hi=p.max((0,1));c=(lo+hi)*.5;d=hi-lo
        axis=int(d[:2].argmin());s=1 if c[axis]>C[axis] else -1
        z,Z=lo[2],hi[2];width=d[axis];n=len(p)
        def eq(u,v):return abs(u-v)<.00012
        if level<2 and n in (216,36) and round(width,3) in ((.16,.10)if level==0 else (.18,)):
            xyz[ids,:,axis]-=s*(.023 if level==0 else .013)
            stat['arch_courses']+=1
        elif level==0 and n==144 and eq(width,.035):
            xyz[ids,:,axis]-=s*.187
            stat['handle_rings']+=1
        elif level==0 and n==144 and eq(width,.065):
            xyz[ids,:,axis]-=.042*s
            xyz[ids,:,2]-=(.068 if H else .064 if M and eq(width,.065)and d[1-axis]>1.3 else .013)
            stat['tracery']+=1
        elif level==0 and n==120 and eq(width,.08)and M:
            xyz[ids,:,axis]-=.021*s
            xyz[ids,:,2]-=.017
            stat['tracery_lights']+=1
        elif level<2 and H and n==34 and eq(z,14.8)and eq(Z,20.):
            # Extend both existing eaves in slope to overlap the 70 cm wall.
            # Retain all ridge points. The same section underlies both tiers.
            r=xyz[ids]
            v=r[:,:,1]-31
            r[:,:,1][abs(v)>6]+=np.sign(v[abs(v)>6])*.282
            r[:,:,2][r[:,:,2]<15]-=.208
            xyz[ids]=r
            stat['eaves']+=2
        elif R and n==12 and eq(z,4.50)and eq(Z,4.7)and d[1]>33.5 and eq(lo[0],23.7875):
            xyz[ids,:,0]-=.09;stat['east_belt']+=1
        elif R and level==2 and n in (20,22)and abs(z-10.0857)<.002 and abs(Z-15.4943)<.002:
            xyz[ids,:,1]-=s*.043;stat['gable_strips']+=1
        if M and level<2 and n==12 and (eq(d[0],.80)or eq(d[0],.69))and (eq(z,0.)or eq(z,4.)) and (eq(lo[1],-4.)or eq(hi[1],-40.)):
            sign=1 if eq(lo[1],-4.)else -1
            back=(abs(p[:,:,1]+22.-sign*18).max(1)<.00006)&(m.n[ids,1]*sign<-.99999)
            if back.any():
                cut[ids[back]]=True;stat['buried_pier_backs']+=int(back.sum())
        if level==0 and M and n in (120,144) and axis==1 and abs(c[0]-C[0])>5.4 and 10.7<z<11.32:
            xyz[ids,:,2]+=.058
        if M and level<2:
            # Embed the rear of the upper buttress block into the masonry by
            # 16 mm. Its original rear was exposed to the LOD2 club gable.
            if n==12 and eq(z,11.055) and eq(Z,16.50) and eq(d[0],.57):
                xyz[ids,:,1]-=.016*np.sign(p[:,:,1]+22.)*(abs(abs(p[:,:,1]+22.)-18.)<.001)
                stat['upper_pier_backs']+=1
            if n==12 and eq(z,15.20)and eq(Z,15.34)and eq(width,.60):
                # End the buttress cap just under the higher parapet top.
                r=xyz[ids];r[:,:,2][r[:,:,2]>15.30]-=.012;xyz[ids]=r
                stat['buttress_caps']+=1
            if n in (12,44) and eq(d[1],36.) and z>13:
                xyz[ids,:,1]-=(.007 if n==44 else .016)*np.sign(p[:,:,1]+22.)*(abs(p[:,:,1]+22.)>17.98)
                stat['end_returns']+=1
            if n==12 and eq(d[0],20.) and z>13:
                xyz[ids,:,0]-=.016*np.sign(p[:,:,0]-13.7075)
                stat['gable_trim']+=1
        if R:
            if n==4 and eq(Z,14.8)and eq(d[0],3.95):
                # End all six dormer ridges inside the existing main roof slope.
                base=xyz[ids]
                end=base[:,:,2]>14.73
                base[:,:,0][end]-=.366*np.sign(base[:,:,0][end]-17.7075)
                base[:,:,2][end]-=.030
                xyz[ids]=base
                stat['dormer_ends']+=1
            if n==12 and eq(d[0],12.)and width<.33 and z>9.:
                xyz[ids,:,0]-=.014*np.sign(p[:,:,0]-17.7075)
                stat['end_strips']+=1
            if n==12 and eq(d[0],3.) and eq(d[1],.42)and eq(Z,5.64):
                q=xyz[ids];q[:,:,2][q[:,:,2]>5.6]-=.012;xyz[ids]=q
                stat['entry_parapet']+=1
            if n==12 and eq(d[0],.40)and eq(d[1],.65)and (eq(z,11.334)or eq(z,12.414)):
                xyz[ids,:,0]-=.009*np.sign(p[:,:,0]-c[0])
                stat['stepped_return']+=1
            if n==12 and eq(d[1],34.1)and eq(width,.16):
                xyz[ids,:,1]-=.019*np.sign(p[:,:,1]-13.)
                stat['ridge']+=1
            if n==12 and eq(d[1],34.)and width<.33:
                xyz[ids,:,1]-=.012*np.sign(p[:,:,1]-13.)
                stat['belt_return']+=1
            if eq(d[0],3.) and eq(d[1],5.2)and z<.01 and eq(Z,4.8):
                select=ids[p[:,:,2].max(1)<.31]
                base=xyz[select]
                use=((base[:,:,2].max(1)>.299)&(base[:,:,2].max(1)<.301))
                use|=(np.ptp(base[:,:,0],axis=1)>2.99)&(np.ptp(base[:,:,1],axis=1)>5.19)
                ix=select[use];assert len(ix)==12,(name,level,i,len(ix))
                xyz[ix,:,0]-=.018*np.sign(xyz[ix,:,0]-10.2075)
                xyz[ix,:,1]-=.018*np.sign(xyz[ix,:,1]-13.)
                v=xyz[ix];v[:,:,2][v[:,:,2]<.01]+=.005;xyz[ix]=v
                stat['entry_plinth']+=1
    if M and level<2:
        sel=(abs(xyz[:,:,1]+36.6)<.00002)&(xyz[:,:,2]>4.69)&(xyz[:,:,2]<12.16)
        xyz[:,:,1][sel]=-36.599995
        # Keep the 12.1 m spring-line junction collinear after FBX axis conversion.
        xyz[:,:,1][sel&(xyz[:,:,2]>12.)]=-36.599999
    if level<2:seat(a,root,xyz,stat)
    print(name,level,stat,flush=True)
    if cut.any() or abs(xyz-m.tri).max()>.0000001:return moved(a,dest,cut,xyz,stat)
    return {'unchanged':True}
if __name__=='__main__':
    root,dest=map(Path,sys.argv[1:3])
    for name in names[1:]:
        save(dest/(name+'.json'),[prepare(root,dest,name,l)for l in range(3)])
