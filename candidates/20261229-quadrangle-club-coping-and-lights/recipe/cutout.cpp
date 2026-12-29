// Linear interpolation of base colour alpha in the unmodified Blender loop UV.
// Missing alpha means fully opaque. This test does not imitate the CS2 shader.
#include <cmath>
#include <algorithm>
#include <cstdint>
static inline int wrap(int i, int n){return (i%n+n)%n;}
static inline double alpha_at(const uint8_t* plane, int n, int m, double u, double v){
    const double x=u*n-.5, y=(1.-v)*m-.5;
    int a=int(floor(x)), b=int(floor(y));
    double du=x-a,dv=y-b;
    int x0=wrap(a,n), x1=wrap(a+1,n), y0=wrap(b,m)*n, y1=wrap(b+1,m)*n;
    double top=plane[x0+y0]*(1-du)+plane[x1+y0]*du;
    double bot=plane[x0+y1]*(1-du)+plane[x1+y1]*du;
    return top*(1-dv)+bot*dv;
}
extern "C" void cast_cut(int S,int n,const double *P,const int32_t *T,const double *uv,const uint8_t *A,
                         int width,int height,double cut, int cull, double *Z,int32_t *ID){
    for(int i=0;i<n;i++){
        auto a=P+3*T[3*i],b=P+3*T[3*i+1],c=P+3*T[3*i+2];
        auto q=uv+6*i;
        double u=b[0]-a[0],v=b[1]-a[1],s=c[0]-a[0],t=c[1]-a[1],det=u*t-v*s;
        if(std::abs(det)<1.e-12||(cull&&det*cull<=0))continue;
        int x0=std::max(0,int(ceil(std::min({a[0],b[0],c[0]})-.500001)));
        int y0=std::max(0,int(ceil(std::min({a[1],b[1],c[1]})-.500001)));
        int x1=std::min(S-1,int(floor(std::max({a[0],b[0],c[0]})-.499999)));
        int y1=std::min(S-1,int(floor(std::max({a[1],b[1],c[1]})-.499999)));
        for (int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
            double dx=x+.5-a[0],dy=y+.5-a[1];
            double wb=(t*dx-s*dy)/det,wc=(u*dy-v*dx)/det,wa=1-wb-wc;
            if(std::min({wa,wb,wc})< -1.e-10)continue;
            double z=wa*a[2]+wb*b[2]+wc*c[2];
            int j=y*S+x;
            if(z<=Z[j])continue;
            if(width && alpha_at(A,width,height,wa*q[0]+wb*q[2]+wc*q[4],
                                 wa*q[1]+wb*q[3]+wc*q[5])<=cut)continue;
            Z[j]=z;ID[j]=i;
        }
    }
}
