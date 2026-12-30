"""Keep station endpoints and reduce sub-pixel ridges. Preserve all window chambers."""
from hprofiles import *
from hpatch import cut_check
from planeaudit import test
def bar12(t,amount=.7):
    lo,hi=bounds(t);h=hi-lo
    axis=int(np.argmax(h))
    if min(h)<.014 or max(h)>.9 and h[2]>.16:return
    u=np.unique(t.reshape(-1,3),axis=0)
    if len(u)!=8:return
    ends=[u[abs(u[:,axis]-f[axis])<.000015] for f in [lo,hi]]
    if not all(len(z)==4 for z in ends):return
    if axis==2:
        ax=(h[:2].argmax()if abs(h[0]-h[1])>.002 else int(abs(u.mean(0)[1])>9.69))
    else:ax=1-axis
    lat=3-ax-axis
    c=(lo+hi)*.5
    if h[lat]>.177 or h[ax]>.244:return
    sign=np.sign(c[ax])
    if ax==0 and abs(c[ax])<22.6:sign=-sign
    if sign==0:return
    out=[]
    for v in ends:
        a,b=v[:,ax]*sign,v[:,lat]
        order=[int(np.argmin(a)),int(np.argmin(b)),int(np.argmax(b))]
        if len(set(order))!=3 or any(abs(a[i]-np.mean([a.min(),a.max()]))>.004 for i in order[1:]):return
        p=v[order].copy()
        p[1:,ax]+=sign*amount*(a.max()-a.min())/2.
        out.append(p)
    return prism3(np.array(out),False)
def build(d,x,q,g,y,limit=.071,variant=3,sparsify=True):
    a=asset(d,A,0)
    parts=[];qd=[];groups=[];fit={};reduced=0
    for k,s in by_group(g).items():
        t=x[s];q0=q[s];next0=None
        if k in a.groups and len(a.groups[k])in (144,180)and k not in (0,65914):
            st=station(a,k,t)
            ax,c,loop,r,p=st
            js,e=station_selection(k,c,loop,limit)
            _,top=bounds(t)
            shaft=loop and len(c)==15 and 11.0<t[:,:,2].min()<11.20 and top[2]<14.5
            next0=mould(st,js,4 if shaft else variant)
            fit[str(k)]=dict(samples=js,max_intermediate_deviation_m=float(e),n=len(next0),old=len(s))
        elif len(t)==12 and sparsify:
            next0=bar12(t)
            if next0 is not None:reduced+=1
        if next0 is None:
            parts.append(t);qd.append(q0);groups.extend([k]*len(t));continue
        parts.append(next0);groups.extend([k]*len(next0));qd.append(frame_uv(len(next0)))
    return np.vstack(parts),np.vstack(qd),np.array(groups),dict(fit=fit,small_bars=reduced)
