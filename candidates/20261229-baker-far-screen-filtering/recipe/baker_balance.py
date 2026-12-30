"""Offline cutout preservation under 8:1 box-filtering. Only sub-threshold texels
outside the bilinear footprint of any visible pixel can change."""
from baker_stations import *
from scipy.ndimage import maximum_filter
from scipy.optimize import linprog
from scipy.sparse import coo_matrix,vstack
def fit(a,sites,bars,margin=.518,ceil=116,unit=2,draw=1.,balance=2.):
    # One variable per small block. Fixed-width high-resolution cards for a proposed UV arrangement.
    # Retain all bilinear cells touching an occupied texel at 1:1.
    y=np.arange(len(a))[:,None]
    candidates=(maximum_filter(a>=128,3,mode='wrap')==False)&(a<ceil)&(y>=244)
    corner=np.where(candidates,ceil-a,0).astype(float)
    w=len(a)//unit
    cells=corner.reshape(w,unit,w,unit).mean((1,3))/255.

    def weights(p,F):
        h=w//F
        x,y=(p.T/(F*unit)-.5)
        i=np.floor(x).astype(int);j=np.floor(y).astype(int)
        dx=x-i;dy=y-j
        assert np.min(i)>=0 and np.max(i)<h-1 and np.min(j)>=0 and np.max(j)<h-1
        ij=np.stack([i+j*h,i+j*h+1,i+j*h+h,i+j*h+h+1],1)
        v=np.stack([(1-dx)*(1-dy),dx*(1-dy),(1-dx)*dy,dx*dy],1)
        uv=(ij%h+(ij//h)*w)*F
        q=np.arange(F*F)
        coord=(uv[:,:,None]+q%F+(q//F)*w).reshape(len(p),-1)
        val=(np.repeat(v,F*F,axis=1)/(F*F)*cells.ravel()[coord]).ravel()
        R=coo_matrix((val,(np.repeat(np.arange(len(p)),4*F*F),coord.ravel())),shape=(len(p),w*w)).tocsr()
        R.eliminate_zeros()
        return R
    con=[];rhs=[]
    val=probe(a,sites)
    for v in [True,False]:
        required=margin if v else .56
        p=(sites[bars==v]).reshape(-1,2)
        U=val[bars==v].ravel()
        if v:
            b=U<required
            con.append(-weights(p[b],8//unit));rhs.append(U[b]-required)
        else:
            V=weights(p,8//unit)
            b=np.asarray(V.sum(axis=1)).ravel()+U>1.-required
            con.append(V[b]);rhs.append(1.-U[b]-required)
    C=vstack(con,format='csr');Y=np.concatenate(rhs)
    chosen=np.flatnonzero(np.asarray(abs(C).sum(0)).ravel()>0)
    # Prefer external coverage with minimal influence at the next two finer resolutions.
    R,Cx=np.mgrid[0:w,0:w]
    compact=cells.ravel()[chosen]
    cost=compact*(1.+.00005*((R.ravel()[chosen]*53+Cx.ravel()[chosen]*7)%103))
    if draw:
        from baker_cost import fees
        fees4=fees(weights,sites[bars],a,unit,chosen,4)
        fees2=fees(weights,sites[bars],a,unit,chosen,2) if unit<=2 else 0.
        cost+=draw*(fees4+balance*fees2)
    A=C[:,chosen]
    assert np.all(np.asarray(A.minimum(0).sum(axis=1)).ravel()<=Y+.0000001)
    result=linprog(cost,A_ub=A,b_ub=Y,bounds=(0.,1.),method='highs')
    if not result.success:raise ValueError(result.message)
    t=np.zeros(w*w);t[chosen]=result.x
    coef=t.reshape(w,w).repeat(unit,0).repeat(unit,1)
    q=(a+np.rint(coef*corner)).astype(np.uint8)
    assert np.all(q>=a) and np.array_equal(q>=128,a>=128)
    return q
