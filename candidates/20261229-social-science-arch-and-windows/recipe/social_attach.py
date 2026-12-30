from social_panes import *
from social_seat import *
from visibility_street import exposure
from planeaudit import test
from components import topology
from loose import isolated
from edge_class import impacts
def extra_parts(a,w,l,faces,t,deleted,info):
    # Substantial header runs over most of the original opening. Match the rear
    # seat and close the 60 mm gaps between the piers and the existing soffit.
    items=lip(a);deleted.extend(items.tolist());info["interior"]=items.tolist()
    cove(a,w,faces,t,deleted,info)
    adjust(a,l,faces,t,deleted,info)
def run(d,l,out=None,more=False):
    a=asset(d,K,l);w=win(d,l);info={}
    t=a.tri.copy();q=a.q.copy();dead=[]
    pane,info['panes']=window_new(a,w,out,l)
    extra=frame_parts(a,w,info)
    extra_parts(a,w,l,extra,t,dead,info)
    src=np.vstack([np.delete(t,dead,axis=0),*extra]);b=soup(src);w1=soup(pane)
    cap=clusters(src);x=classify(b,w1)
    print('faces',l,len(src),info['families'],x,[v['above']for v in cap],flush=True)
    assert not x['interior'] and not cap[0]['above']
    if x['probe_edges']:
        fi,wi,p=impacts(b,w1)
        print('touch coordinates',desc(p),np.unique(fi)[:10])
    if more:
        same=test(b)['same'];print(same.keys(),str(same)[:369])
        print('topology',topology(b.p,b.t))
    if not out:isolated(b);return
    add=np.vstack(extra)
    stone=np.array([[[.246,.504],[.004,.746],[.004,.504]],[[.246,.504],[.246,.746],[.004,.746]]])
    changed=np.setdiff1d(np.flatnonzero((a.tri!=t).any((1,2))),dead)
    body=np.vstack([t[changed],add])
    uv=np.vstack([q[changed],stone[np.arange(len(add))%2]])
    info['body']=a.write(out/'edits',np.union1d(dead,changed).astype(int),body,uv,flat(body),eps=1e-9)
    savej(out/(str(l)+'.json'),info)
if __name__=='__main__':run(P(sys.argv[1]),int(sys.argv[2]),P(sys.argv[3]) if len(sys.argv)>3 and sys.argv[3]!='-' else None,True)
