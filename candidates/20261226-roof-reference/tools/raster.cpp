// Orthographic triangle coverage at pixel centres. No implicit backface or transparency assumptions.
#include <cmath>
#include <algorithm>
#include <cstdint>
extern "C" void ortho(int w,int h,int n, const float* P, const int32_t* T, float* z, int32_t* id, int cull){
  for(int i=0;i<n;i++){
    const auto a=P+3*T[3*i],b=P+3*T[3*i+1],c=P+3*T[3*i+2];
    double u=b[0]-a[0], v=b[1]-a[1], s=c[0]-a[0],t=c[1]-a[1],det=u*t-v*s;
    if(std::abs(det)<1.e-10 || (cull && det*cull<=0))continue;
    int x0=std::max(0,(int)std::ceil(std::min({a[0],b[0],c[0]})-.500001));
    int y0=std::max(0,(int)std::ceil(std::min({a[1],b[1],c[1]})-.500001));
    int x1=std::min(w-1,(int)std::floor(std::max({a[0],b[0],c[0]})-.499999));
    int y1=std::min(h-1,(int)std::floor(std::max({a[1],b[1],c[1]})-.499999));
    for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
      double x2=x+.5-a[0],y2=y+.5-a[1];
      double wb=(t*x2-s*y2)/det,wc=(-v*x2+u*y2)/det,wa=1-wb-wc;
      if(wa>=-1e-7 && wb>=-1e-7 && wc>=-1e-7){
        float depth=(float)(wa*a[2]+wb*b[2]+wc*c[2]); int q=y*w+x;
        if(depth>z[q]){z[q]=depth;id[q]=i;}
      }
    }
  }
}
