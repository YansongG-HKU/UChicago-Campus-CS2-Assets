"""Measure the porch, nine treads, chimney crowns, mid roof and escape at all three distances."""
from section_targets import *
K='Chicago/LillieHouse'
def check(prev,root):
    results=[]
    for l in range(3):
        m,r=audit(prev,root,K,l)
        a=r['after']
        assert a['exposed_plate_centers']==a['disconnected_groups_above_grade']==0
        assert not a['fine_window']['missed_back'] and not a['fine_window']['below_1mm']
        assert fbx(root,K,l,'_Win')[0].read_bytes()==fbx(prev,K,l,'_Win')[0].read_bytes()
        a['win_byte_identical']=True
        x=np.linspace(-8.086,-5.914,55)
        p=grid(x,np.arange(9),np.linspace(-.101,.101,6))
        h=2.09875-.20125*p[:,1]
        p[:,1]=9.525+.25*p[:,1]+p[:,2]
        p[:,2]=h+.215
        r['tread_tops']=exact(m,p,h)
        r['toe_bottom']=exact(m,grid(x,np.linspace(11.245,11.617,11),[-.62]),0.,s=1)
        ridge=grid(np.linspace(-4.04,4.04,85),np.linspace(.784,.966,7),[17.])
        r['crest']=exact(m,ridge,15.134-abs(ridge[:,1]-.875)*1.15)
        r['stacks']=exact(m,grid(np.r_[np.linspace(-10.255,-9.745,15),np.linspace(9.745,10.255,15)],
                        np.r_[np.linspace(-6.51,-5.34,23),np.linspace(7.09,8.26,23)],[16.]),14.5935)
        r['landing_tops']=[]
        for k in range(3):
            z=3.565*(k+1)+.07475
            r['landing_tops'].append(exact(m,grid(np.linspace(10.30,10.535,11),np.linspace(-1.51,1.265,53),[z+.32]),z))
        if l<2:
            r['flight_tops']=[]
            for k in range(2):
                p=grid(np.linspace(10.714,11.435,15),np.arange(1,15),np.linspace(-.071,.071,5))
                z=(1+k)*3.565+.046+p[:,1]*3.565/15.
                p[:,1]=-1.525+.2*p[:,1]+p[:,2]
                p[:,2]=z+.039
                r['flight_tops'].append(exact(m,p,z))
        else:
            assert not any(a['topology'].values()) and a['triangles']<=500
        print(l,r['before']['fine_window'],r['after']['fine_window'],flush=True)
        results.append(r)
    return dict(key=K,metres='Source-local, z=0 at the base. No geodetic registration.',levels=results)
if __name__=='__main__':save(Path(sys.argv[3]),check(*map(Path,sys.argv[1:3])))
