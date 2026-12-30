// Quantization search in normalized texture space. This is a repair search,
// never the acceptance test. Validate exact changed maps with Shapely afterwards.
#include <vector>
#include <array>
#include <cmath>
#include <algorithm>
#include <numeric>
#include <cstdint>
#include <random>
#include <limits>
namespace {
struct V {
 double x,y;
 V operator-(const V& b)const{return {x-b.x,y-b.y};}
 V operator+(const V& b)const{return {x+b.x,y+b.y};}
 V operator*(double k)const{return {x*k,y*k};}
 double len()const{return x*x+y*y;}
};
struct Pair {V full,half;};
struct Face {int i[3];};
struct Edge {int a,b;};
double cross(V a,V b){return a.x*b.y-a.y*b.x;}
double det(V a,V b,V c){return cross(b-a,c-a);}
struct Tri {
 V v[3];
 double minx,miny,maxx,maxy,a;
 Tri(){}
 Tri(V p,V q,V r){
    v[0]=p;v[1]=q;v[2]=r;
    minx=std::min({p.x,q.x,r.x});maxx=std::max({p.x,q.x,r.x});
    miny=std::min({p.y,q.y,r.y});maxy=std::max({p.y,q.y,r.y});a=det(p,q,r);
 }
 bool separate(const Tri& q)const{
    for(int i=0;i<3;i++){
        V l=v[i],h=v[(i+1)%3];
        if(a<0)std::swap(l,h);
        if(det(l,h,q.v[0])<=1.e-17&&det(l,h,q.v[1])<=1.e-17&&det(l,h,q.v[2])<=1.e-17)return true;
    }
    return false;
 }
 double overlap(const Tri& q)const{
    if(minx>=q.maxx||maxx<=q.minx||miny>=q.maxy||maxy<=q.miny||
       std::abs(a)<2.e-9||std::abs(q.a)<2.e-9||separate(q)||q.separate(*this))return 0;
    V s[10],u[10];int n=3;std::copy(v,v+3,s);
    for(int i=0;i<3&&n>=3;i++){
        int next=0;
        V l=q.v[i],h=q.v[(i+1)%3];if(q.a<0)std::swap(l,h);
        for(int j=0;j<n;j++){
            V p=s[j],r=s[(j+1)%n];double k=det(l,h,p),d=det(l,h,r);
            if(k>=0)u[next++]=p;
            if((k<0&&d>0)||(k>0&&d<0))u[next++]=p+(r-p)*(k/(k-d));
        }
        std::copy(u,u+next,s);n=next;
    }
    double b=0;
    for(int j=1;j+1<n;j++)b+=det(s[0],s[j],s[j+1]);
    return std::abs(b)*.5;
 }
};
using List=std::vector<int>;
struct Solve {
 int nv,nf,ne;
 const Face* f;const Edge* links;const int* order;const Pair* opt;const int *radius;
 std::vector<List> star,around,rel;
 std::vector<std::array<Tri,2>> shapes;std::vector<double> sign;int* pick;
 Solve(int nv,int nf,int ne,const Face*f,const Edge*l,const int*order,const Pair*o,const int*r,int*pick):
    nv(nv),nf(nf),ne(ne),f(f),links(l),order(order),opt(o),radius(r),star(nv),around(nv),rel(nf),shapes(nf),sign(nf),pick(pick){
    for(int i=0;i<nf;i++){
        for(int j:f[i].i)star[j].push_back(i);
        update(i);sign[i]=shapes[i][0].a>0?1.:-1.;
    }
    for(int i=0;i<ne;i++){
        rel[l[i].a].push_back(i);rel[l[i].b].push_back(i);
        for(int j:{l[i].a,l[i].b})for(int k:f[j].i)around[k].push_back(i);
    }
    for(auto& a:around)a.erase(std::unique(a.begin(),a.end()),a.end());
 }
 void update(int k){
    auto& a=opt[pick[f[k].i[0]]];auto& b=opt[pick[f[k].i[1]]];auto& c=opt[pick[f[k].i[2]]];
    shapes[k]={Tri(a.full,b.full,c.full),Tri(a.half,b.half,c.half)};
 }
 void set(int i,int j){pick[i]=j;for(int k:star[i])update(k);}
 double face(int i)const{
    double d=0.;
    for(int p=0;p<2;p++){
        double s=sign[i]*shapes[i][p].a;
        if(s<2.002e-9)d+=(p?1.:1.1)*(1.75+std::min(.8,(2.002e-9-s)*1.e7));
    }
    return d;
 }
 double edge(int i)const{
    double d=0.;Edge e=links[i];
    for(int p=0;p<2;p++){
        double a=shapes[e.a][p].overlap(shapes[e.b][p]);
        if(a>9.98e-10)d+=(p?1.:1.1)*(.85+std::min(.79,(a-9.98e-10)*1.e7));
    }
    return d;
 }
 double diff(int v)const{
    auto& a=opt[pick[v]];auto& b=opt[order[v]];
    return pick[v]==order[v]?0.0:.000007+(a.full-b.full).len()*23500.+(a.half-b.half).len()*4800.;
 }
 double score(int v,double best=1.e36)const{
    double x=diff(v);
    for(int i:star[v])x+=face(i);
    if(x>best)return x;
    for(int i:around[v]){x+=edge(i);if(x>best)return x;}
    return x;
 }
 int invalid(List& c)const{
    c.clear();int n=0;
    auto add=[&](int j){for(int v:f[j].i)c.push_back(v);};
    for(int j=0;j<nf;j++)if(face(j)>0.){add(j);n++;}
    for(int i=0;i<ne;i++)if(edge(i)>0.){add(links[i].a);add(links[i].b);n++;}
    std::sort(c.begin(),c.end());c.erase(std::unique(c.begin(),c.end()),c.end());return n;
 }
 bool improve(int v,int r){
    int old=pick[v],to=old;
    double base=score(v);
    for(int j=order[v];j<order[v+1];j++){
        if(j==old||radius[j]>r)continue;
        set(v,j);double s=score(v,base);
        if(s<base-1.e-13){base=s;to=j;}
    }
    set(v,to);return to!=old;
 }
 int run(int seed,int maxr){
    List c;std::mt19937 mt(seed);
    for(int r=1;r<=maxr;r++){
        for(int pass=0;pass<5;pass++){
            int n=invalid(c);if(!n)break;
            std::shuffle(c.begin(),c.end(),mt);
            bool changed=false;
            for(int i:c)changed|=improve(i,r);
            if(!changed)break;
        }
        if(!invalid(c))break;
    }
    for(int pass=0;pass<2;pass++)for(int i=0;i<nv;i++)if(pick[i]!=order[i])improve(i,maxr);
    return invalid(c);
 }
};
}
extern "C" int solve(int nv,int nf,int ne,const Face *f,const Edge *l,const int *order,const Pair *o,const int *r,int *pick,int seed,int maxr){
    Solve s(nv,nf,ne,f,l,order,o,r,pick);
    return s.run(seed,maxr);
}
