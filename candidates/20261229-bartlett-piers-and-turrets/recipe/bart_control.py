"""Measure clearances, retained footings, crown seats and pier width in the actual distant mesh."""
from club_stations import opaque,texture_a,xy
from geo import *
from grade_witness import span
K='Chicago/BartlettHall'
centres=[(x,y)for x in (-13.8,13.8)for y in (-3.08,5.92)]
def roots():
 c,n=[],[]
 for x,y in centres:
    for th in (np.arange(8)+.5)*np.pi/4:
        c.append([x,y,0.]);n.append([np.cos(th),np.sin(th),0.])
 c=np.array(c);n=np.array(n)
 side=np.column_stack([-n[:,1],n[:,0],n[:,2]])
 return c,n,side
def crown(d,l,scale=1):
    m=readmesh(d,K,l)
    A=texture_a(d,K,l)
    if A is not None and scale>1:
        n=len(A)//scale
        A=np.rint(A.reshape(n,scale,n,scale).mean((1,3))).astype('u1')
    c,n,u=roots()
    g={}
    for view in ['front','inner','top']:
        rec={}
        for name,x,z in [('centre',[0.], [22.73]),('clear',np.linspace(-.38,.38,19),np.linspace(22.32,23.12,21)),
                      ('outer',np.linspace(-.504,.504,29),np.linspace(22.205,23.195,31)),('gap',[.5*np.pi/4.],[22.7]),
                      ('slots',np.linspace(.36,.425,9),np.linspace(22.32,23.12,21))]:
            if view=='top':
                z={'centre':[1.49],'clear':np.linspace(1.42,1.54,9),'outer':np.linspace(1.401,1.799,13),
                   'gap':[1.5],'slots':np.linspace(1.405,1.71,12)}[name]
            X,Z=np.meshgrid(x,z);X=X.ravel();Z=Z.ravel()
            in_gap=name in ('gap','slots')
            if in_gap:base,along=n[:,None]*np.cos(X)[None,:,None]+u[:,None]*np.sin(X)[None,:,None],0.
            else:base,along=n[:,None],u[:,None]*X[None,:,None]
            if view=='top':
                p=c[:,None]+base*Z[None,:,None]+along+[0.,0.,23.4]
                v=np.array([0.,0.,-1.]);maxd=.4;tr=.2
            else:
                p=c[:,None]+base*(2. if view=='front'else 1.1)+along
                p[:,:,2]=Z;v=base*(-1 if view=='front' else 1)
                maxd=.81;tr=.19 if view=='front' else .29
            p=p.reshape(32,-1,3);v=np.broadcast_to(v,p.shape)
            i,h=opaque(m,A,p.reshape(-1,3),v.reshape(-1,3),maxd)
            hit=i>=0;ok=hit if not in_gap else ~hit
            rec[name]=dict(total=len(i),bad=int((~ok).sum()),failed_units=int((~ok).reshape(32,-1).any(1).sum()),
                range_error_m=np.percentile(h[hit]-tr,[0,50,100]).round(6).tolist()if hit.any()else [])
        g[view]=rec
    return g
def measure(d):
    for s in (1,2,4,8):
        o=crown(d,2,s)
        print(d.name,s,[(x,[v[k]['bad']for k in v])for x,v in o.items()],flush=True)
if __name__=='__main__':
 for d in sys.argv[1:]:measure(P(d))
