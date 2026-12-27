// Broad phase AABB tree with triangle separating axes, including coplanar edges.
// Epsilon controls projected separation, not a Euclidean distance or a clearance proof.
#include <algorithm>
#include <cmath>
#include <vector>
#include <numeric>
#include <limits>
namespace {
struct Vec {
 double v[3];
 double& operator[](int i){return v[i];}
 double operator[](int i)const{return v[i];}
 Vec operator-(const Vec &b)const{return {v[0]-b[0],v[1]-b[1],v[2]-b[2]};}
 double dot(const Vec& b)const{return v[0]*b[0]+v[1]*b[1]+v[2]*b[2];}
 Vec cross(const Vec& b)const{return {v[1]*b[2]-v[2]*b[1],v[2]*b[0]-v[0]*b[2],v[0]*b[1]-v[1]*b[0]};}
};
struct Box {
 Vec lo={1e50,1e50,1e50},hi={-1e50,-1e50,-1e50};
 void add(const Vec& a){for(int k=0;k<3;k++){lo[k]=std::min(lo[k],a[k]);hi[k]=std::max(hi[k],a[k]);}}
 bool outside(const Box& b,double eps)const{
   for(int k=0;k<3;k++)if(lo[k]>b.hi[k]+eps||hi[k]+eps<b.lo[k])return true;
   return false;
 }
};
struct Face {
 const Vec *p; Vec e[3],n; Box box;
 Face(const Vec* a):p(a){
  for(int i=0;i<3;i++){e[i]=p[(i+1)%3]-p[i];box.add(p[i]);}
  n=e[0].cross(e[1]);
 }
 bool separates(const Face &b,const Vec& ax,double eps)const{
  double t=ax.dot(ax);
  if(t<1.e-31)return false;
  double a0=0,a1=ax.dot(p[1]-p[0]),a2=ax.dot(p[2]-p[0]);
  double b0=ax.dot(b.p[0]-p[0]),b1=ax.dot(b.p[1]-p[0]),b2=ax.dot(b.p[2]-p[0]);
  double gap=std::max(std::min({b0,b1,b2})-std::max({a0,a1,a2}),std::min({a0,a1,a2})-std::max({b0,b1,b2}));
  return gap>0 && gap*gap>eps*eps*t;
 }
 bool near(const Face& b,double eps)const{
  if(box.outside(b.box,eps)||separates(b,n,eps)||separates(b,b.n,eps))return false;
  for(auto &x:e)for(auto& y:b.e)if(separates(b,x.cross(y),eps))return false;
  for(auto &x:e)if(separates(b,x.cross(n),eps))return false;
  for(auto &y:b.e)if(separates(b,y.cross(b.n),eps))return false;
  return true;
 }
};
struct Node{Box box;int first,last,left=-1,right=-1;};
struct Tree {
 std::vector<Face> faces;
 std::vector<Node> nodes;
 std::vector<int> ids,par;
 int root(int i){while(par[i]!=i){par[i]=par[par[i]];i=par[i];}return i;}
 void join(int i,int j){i=root(i);j=root(j);par[std::max(i,j)]=std::min(i,j);}
 int build(int a,int b){
  int k=(int)nodes.size();nodes.emplace_back();
  Box box,centers;
  for(int i=a;i<b;i++){
    const auto &t=faces[ids[i]].box;box.add(t.lo);box.add(t.hi);
    centers.add({t.lo[0]+t.hi[0],t.lo[1]+t.hi[1],t.lo[2]+t.hi[2]});
  }
  nodes[k]={box,a,b,-1,-1};
  if(b-a>9){
   Vec d=centers.hi-centers.lo;int ax=d[0]>d[1]?0:1;if(d[2]>d[ax])ax=2;
   int m=(a+b)/2;
   std::nth_element(ids.begin()+a,ids.begin()+m,ids.begin()+b,[&](int x,int y){
    const auto &s=faces[x].box,&t=faces[y].box;
    return s.lo[ax]+s.hi[ax]<t.lo[ax]+t.hi[ax];
   });
   int l=build(a,m),r=build(m,b);
   nodes[k].left=l;nodes[k].right=r;
  }
  return k;
 }
 void visit(int i,int node,double eps){
  const Node& k=nodes[node];const Face& f=faces[i];
  if(f.box.outside(k.box,eps))return;
  if(k.left<0){
    for(int c=k.first;c<k.last;c++){
      int j=ids[c];if(i<j && root(i)!=root(j)&&f.near(faces[j],eps))join(i,j);
    }
  }else{visit(i,k.left,eps);visit(i,k.right,eps);}
 }
};
}
extern "C" int tied(int n,const double *xyz,int m,const double* eps,int* labels){
 if(n<1||m<1)return 1;
 try{
  Tree tree;tree.faces.reserve(n);tree.ids.resize(n);tree.par.resize(n);
  std::vector<Vec> v(3*n);for(int i=0;i<3*n;i++)v[i]={xyz[3*i],xyz[3*i+1],xyz[3*i+2]};
  for(int i=0;i<n;i++){tree.faces.emplace_back(&v[i*3]);tree.par[i]=tree.ids[i]=i;}
  tree.build(0,n);
  for(int l=0;l<m;l++){
   if(eps[l]<0||(l && eps[l]<eps[l-1]))return 2;
   for(int i=0;i<n;i++)tree.visit(i,0,eps[l]);
   for(int i=0;i<n;i++)labels[n*l+i]=tree.root(i);
  }
  return 0;
 }catch(...){return 3;}
}
