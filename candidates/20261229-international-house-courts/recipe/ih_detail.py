from ih_form2 import *
def place(t):
    lo,hi=bounds(t)
    u=int((hi-lo)[:2].argmin());c=(hi[u]+lo[u])/2.
    if len(t)==144 and lo[2]>40.:
        # Opposite outside faces of the central tower.
        x=round(c*2)/2;assert abs(abs(c-x)-.22)<.00006
        return 'roundel',u,float(np.sign(x-c))*.190
    if len(t)in(120,144)and lo[2]>38. and hi[2]<40.01:
        x=round(c*2)/2
        # Find the inboard axis of the existing jambs at 160 mm from the reveal lip.
        offset=.16-abs(c-x)
        assert abs(offset-(.06 if len(t)==120 else .09))<.00005
        return 'tracery',u,float(np.sign(c-x))*offset
