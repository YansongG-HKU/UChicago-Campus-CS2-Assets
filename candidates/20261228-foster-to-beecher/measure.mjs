// Local FBX measurements in metres. Inputs must match the recorded complete file hashes.
// Read-only. Run on the reference tree and the extracted trial tree.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {inflateSync,deflateSync} from 'node:zlib'
const shaFile=d=>createHash('sha256').update(d).digest('hex')
const zblock=(d,n)=>new Uint8Array(inflateSync(d,{maxOutputLength:n}))
const loadData=file=>new Uint8Array(readFileSync(file))
const assert=(x,t="invalid FBX")=>{if(!x)throw Error(String(t))}
const root=process.argv.slice(2)
if(root.length!==3||!/^[a-zA-Z0-9_]+$/.test(root[2]))throw Error('node measure.mjs ORIGINAL_ROOT TRIAL_ROOT ASSET')
let report=JSON.parse(readFileSync(new URL('./evidence/'+root[2]+'.json',import.meta.url),'utf8'))




const u16=(d,i)=>d[i]|d[i+1]<<8
const u32=(d,i)=>(u16(d,i)|u16(d,i+2)<<16)>>>0
const str=(d,i,n)=>String.fromCharCode(...d.subarray(i,i+n))

function readFBX(d,fields=null){let outfields=[];
  assert(str(d,0,18)==="Kaydara FBX Binary","not an FBX")
  const version=u32(d,23),wide=version>=7500,nt=wide?25:13
  let view=new DataView(d.buffer,d.byteOffset,d.byteLength),pos=27
  function word(){let q=u32(d,pos);pos+=4;return q}
  function big(){let l=word();return wide?l+word()*4294967296:l}
  function advance(n){let h=pos;pos+=n;assert(pos<=d.length);return h}
  function prop(){
    const k=String.fromCharCode(d[pos++]);
    switch(k){
     case 'Y':return view.getInt16(advance(2),true)
     case 'I':return view.getInt32(advance(4),true)
     case 'F':return view.getFloat32(advance(4),true)
     case 'D':return view.getFloat64(advance(8),true)
     case 'C':return d[pos++]
     case 'L':return view.getBigInt64(advance(8),true).toString()
     case 'R':case 'S':{
      let n=word(),at=advance(n);return k==='S'&&n<64000?str(d,at,n):d.subarray(at,at+n)
     }
     default:{
       let width={f:4,i:4,d:8,l:8,b:1,c:1}[k];assert(width,'unsupported FBX type '+k)
       let n=word(),method=word(),size=word(),at=advance(size),data=d.subarray(at,at+size)
       assert(method===0||method===1)
       let r=method?(fields?fields.get(at):zblock(data,n*width)):data.slice()
       if(method)outfields.push({begin:at,end:at+size,bytes:r})
       assert(r.length===n*width)
       return new ({f:Float32Array,d:Float64Array,i:Int32Array,l:BigInt64Array,b:Uint8Array,c:Uint8Array}[k])(r.buffer)
     }
    }
  }
  function parse(depth){
    assert(depth<45)
    let begin=pos,end=big(),count=big(),bytes=big(),ln=d[pos++]
    if(!end)return
    assert(end<=d.length&&end>=begin+nt&&count<1500000)
    let name=str(d,advance(ln),ln),p=pos,props=[],nodes=[]
    for(let i=0;i<count;i++)props.push(prop())
    assert(pos===p+bytes,'property bytes')
    while(pos<end){let node=parse(depth+1);if(!node)break;nodes.push(node)}
    assert(pos===end,'node size')
    return {name,nodes,props,begin,end}
  }
  let nodes=[];while(pos+nt<=d.length){let x=parse(0);if(!x)break;nodes.push(x)}
  if(fields)assert(outfields.length===fields.size);return {version,nodes,outfields}
}
const node=(root,path)=>path.split('/').reduce((z,n)=>z?.nodes.find(t=>t.name===n),root)
const val=(root,path)=>node(root,path)?.props[0]
function readMesh(data,fields=null){
 const doc=readFBX(data,fields),ob=node(doc,'Objects'),G=ob.nodes.filter(q=>q.name==='Geometry'&&q.props[2]==='Mesh')
 assert(G.length>0,'no mesh')
 return G.map(g=>{
  let p=val(g,'Vertices'),t=val(g,'PolygonVertexIndex').slice()
  const spacing=3
  assert((t.length%3)===0&&p.length%3===0,'not a triangle mesh')
  for(let i=0;i<t.length;i++){
   assert((t[i]<0)===(i%3===2),'nontriangle')
   t[i]=t[i]<0?~t[i]:t[i];assert(t[i]*3<p.length)
  }
  let uv=node(g,'LayerElementUV'),coord=val(uv,'UV'),idx=val(uv,'UVIndex')
  assert(val(uv,'MappingInformationType')==='ByPolygonVertex'&&idx?.length===t.length,'UV domain')
  let q=new Float64Array(t.length*2);for(let i=0;i<idx.length;i++){q[2*i]=coord[2*idx[i]];q[2*i+1]=coord[2*idx[i]+1]}
  let m=ob.nodes.find(v=>v.name==='Model'&&v.props[2]==='Mesh')
  const props=x=>Object.fromEntries((node(x,'Properties70')?.nodes||[]).filter(n=>n.name==='P').map(v=>[v.props[0],v.props.slice(4)]))
  let tr=props(m),settings=props(node(doc,'GlobalSettings'))
  return {doc,g,p,t,q,tr,settings,idx}
 })
}

function limits(p,stride=3){
 let lo=new Array(stride).fill(Infinity),hi=new Array(stride).fill(-Infinity)
 for(let i=0;i<p.length;i++) {
   const j=i%stride,v=p[i];if(v<lo[j])lo[j]=v;if(v>hi[j])hi[j]=v
 }return [lo,hi]
}
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),plus=(a,b,s)=>a.map((v,i)=>v+b[i]*s)
const mul=(a,u)=>a.map(v=>v*u),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u]
const unit=a=>mul(a,1/Math.max(1e-30,Math.hypot(...a))),nd=(a,n=5)=>a.map(v=>+v.toFixed(n))
const idx3=(p,i)=>[p[3*i],p[3*i+1],p[3*i+2]]
const tableF=(input,step)=>Array.from({length:input.length/step},(_,i)=>Array.from(input.slice(i*step,i*step+step)))
function planes(m){
 if(m.faces)return m.faces
 let {p,t,q}=m
 let faces=[]
 for(let i=0;i<t.length;i+=3){
  let v=idx3(t,i/3),xyz=v.map(x=>idx3(p,x)),[a,b,c]=xyz,d=cross(sub(b,a),sub(c,a)),N=unit(d)
  faces.push({f:i/3,v,xyz,n:N,area:Math.hypot(...d)*.5,w:dot(N,a),uv:tableF(q.subarray(i*2,i*2+6),2)})
 }
 m.faces=faces;return faces
}
function aggregates(input,f,dec=4){
 let bins={}
 for(let el of input){let k=f(el),key=k instanceof Array?nd(k,dec).join(','):k;(bins[key]??=[]).push(el)}
 return Object.entries(bins).map(([k,arr])=>({k,arr,area:arr.reduce((s,w)=>s+w.area,0),count:arr.length,first:arr[0].f}))
}
function groupFaces(m,eps=.00005,byPosition=true){
 const mp=new Map,connections=[],parent=[]
 function root(i){let x=i;while(parent[x]!==x)x=parent[x];while(i!==x){let a=parent[i];parent[i]=x;i=a}return x}
 const data=planes(m)
 for(let {f,v,xyz}of data){
   parent[f]=f
   for(let i=0;i<3;i++){
    let k=byPosition?xyz[i].map(v=>Math.round(v/eps)).join(','):v[i]
    if(!mp.has(k))mp.set(k,f)
    else {let a=root(f),b=root(mp.get(k));if(a!==b)parent[Math.max(a,b)]=Math.min(a,b)}
   }
 }
 return aggregates(data,a=>root(a.f)).sort((a,b)=>a.first-b.first)
}
function bbox(group){return limits(group.arr.flatMap(f=>f.xyz.flat())).map(v=>nd(v,4))}

function quant(a,prob=[0,.05,.5,.95,1],dec=5){
 let p=Array.from(a).filter(x=>Number.isFinite(x)).sort((a,b)=>a-b)
 return p.length?nd(prob.map(x=>p[Math.min(p.length-1,Math.round((p.length-1)*x))]),dec):[]
}
function scene32(m,leaf=8){
 if(m.scene32)return m.scene32
 const all=planes(m),N=all.length
 if(!N)throw Error("empty mesh")
 const C=new Float64Array(N*3),T=new Float64Array(N*12)
 for(let [i,f]of all.entries()){
    let [a,b,c]=f.xyz
    for(let k=0;k<3;k++){
      C[3*i+k]=(a[k]+b[k]+c[k])/3
      T[12*i+k]=a[k];T[12*i+k+3]=b[k]-a[k];T[12*i+k+6]=c[k]-a[k];T[12*i+k+9]=f.n[k]
    }
 }
 let lo=new Float64Array(N*6),hi=new Float64Array(N*6)
 let perm=Int32Array.from({length:N},(_,i)=>i),bounds=new Int32Array(N*4),kids=new Int32Array(N*4)
 let serial=0
 function construct(a,b){
    let root=serial++,base=3*root
    let axis=0,max=-1
    for(let k=0;k<3;k++){
      let u=Infinity,v=-Infinity,m=Infinity,p=-Infinity
      for(let i=a;i<b;i++){
        let j=perm[i]*12+k,d=T[j],x=C[3*perm[i]+k]
        u=Math.min(d,d+T[j+3],d+T[j+6],u)
        v=Math.max(d,d+T[j+3],d+T[j+6],v)
        if(x<m)m=x;if(x>p)p=x
      }
      lo[base+k]=u-1e-8;hi[base+k]=v+1e-8
      if(p-m>max){axis=k;max=p-m}
    }
    bounds[root*2]=a;bounds[root*2+1]=b
    if(b-a>leaf&&max>1e-8){
       perm.subarray(a,b).sort((i,j)=>C[3*i+axis]-C[3*j+axis])
       const mid=(a+b)>>1
       kids[root*2]=construct(a,mid)
       kids[root*2+1]=construct(mid,b)
    }
    return root
 }
 construct(0,N)
 const stack=new Int32Array(64)
 function intersect(p,n,cap=Infinity,test=null,lb=0){
   const [x,y,z]=p,[dx,dy,dz]=n
   const X=dx?1/dx:1e30,Y=dy?1/dy:1e30,Z=dz?1/dz:1e30
   let end=1;stack[0]=0
   let d=cap,sel=-1,u=0,v=0
   while(end){
     let root=stack[--end],b=3*root
     let a=(lo[b]-x)*X,s=(hi[b]-x)*X,r=(lo[b+1]-y)*Y,h=(hi[b+1]-y)*Y,c=(lo[b+2]-z)*Z,j=(hi[b+2]-z)*Z
     let enter=Math.max(lb,Math.min(a,s),Math.min(r,h),Math.min(c,j))
     if(enter>Math.min(d,Math.max(a,s),Math.max(r,h),Math.max(c,j)))continue
     if(kids[root*2]){
        stack[end++]=kids[root*2];stack[end++]=kids[root*2+1];continue
     }
     const lim=bounds[2*root+1]
     for(let ii=bounds[2*root];ii<lim;ii++){
        let i=perm[ii],t=12*i
        let A=T[t+3],B=T[t+4],C=T[t+5],U=T[t+6],V=T[t+7],W=T[t+8]
        let e=dy*W-dz*V,f=dz*U-dx*W,g=dx*V-dy*U
        let det=A*e+B*f+C*g
        if(Math.abs(det)<1e-14)continue
        let px=x-T[t],py=y-T[t+1],pz=z-T[t+2]
        let aa=(px*e+py*f+pz*g)/det
        if(aa< -1e-9||aa>1+1e-9)continue
        let qx=py*C-pz*B,qy=pz*A-px*C,qz=px*B-py*A
        let bb=(dx*qx+dy*qy+dz*qz)/det
        if(bb< -1e-9||aa+bb>1+1e-9)continue
        let dd=(U*qx+V*qy+W*qz)/det
        if(dd>=lb&&dd<d&&(!test||test(all[i],aa,bb,dd))){
          d=dd;u=aa;v=bb;sel=i
        }
     }
   }
   return sel===-1?{i:-1,d:Infinity}:{i:sel,d,u,v,f:all[sel]}
 }
 function closest(p,n,cap=2.,angle=.85,eps=.00015){
   let best={i:-1,d:Infinity}
   for(let sign of [1,-1]){
      let h=intersect(plus(p,n,-eps*sign),mul(n,sign),cap+eps)
      if(h.i<0||dot(h.f.n,n)<=angle)continue
      let d=(h.d-eps)*sign;if(Math.abs(d)<Math.min(Math.abs(best.d),cap))best={...h,d}
   }
   return best
 }
 return m.scene32={intersect,closest}
}

function oriented33(m) {
 let [a,b]=limits(m.p),[A,B]=m.ref.bounds,pa=[0,1,2]
 let angles=m.tr['Lcl Rotation']||[0,0,0],units=m.settings.UnitScaleFactor[0]
 let S=m.tr['Lcl Scaling']||[1,1,1]
 assert(Math.abs(angles[1])+Math.abs(angles[2])<.00005&&Math.abs(angles[0]/90-Math.round(angles[0]/90))<.000005,'rotation')
 assert(S.every(r=>Math.abs(r*units/100-1)<1e-5)&&(!m.tr['Lcl Translation']||m.tr['Lcl Translation'].every(x=>Math.abs(x)<1e-5)),'scale or offset')
 assert([m.settings.UpAxis,m.settings.FrontAxis,m.settings.CoordAxis,m.settings.UpAxisSign,m.settings.FrontAxisSign,m.settings.CoordAxisSign].join(',')==='1,2,0,1,1,1','axis')
 let goal=([[0,1,2,1,1,1],[0,2,1,1,-1,1],[0,1,2,1,-1,-1],[0,2,1,1,1,-1]])[(Math.round(angles[0]/90)+5)%4]
 let best,score=Infinity,N=0;for(let p of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
   let o=p.indexOf(0),parity=p[(o+1)%3]===1?1:-1
   for(let x of [1,-1])for(let y of [1,-1]){
     let sign=[x,y,x*y*parity],err=Math.max(...pa.flatMap(i=>[Math.abs((sign[i]<0?-b[p[i]]:a[p[i]])-A[i]),Math.abs((sign[i]<0?-a[p[i]]:b[p[i]])-B[i])]))
     if(err<.00008)N++
     if(String([...p,...sign])===String(goal)){best={p,sign,err};score=err}
   }
 }
 assert(score<.00008,'axes '+m.f+' '+[a,b,A,B,score]);
 let {p,sign}=best
 let trans=a=>[sign[0]*a[p[0]],sign[1]*a[p[1]],sign[2]*a[p[2]]]
 best.N=N;best.tr=[m.tr['Lcl Rotation'],m.tr['Lcl Scaling'],m.settings.UnitScaleFactor]
 m.axis=best
 if(String(p)!=='0,1,2'||String(sign)!=='1,1,1'){
   let pos=new Float64Array(m.p.length)
   for(let j=0;j<pos.length;j+=3)pos.set(trans([m.p[j],m.p[j+1],m.p[j+2]]),j)
   m.raw=m.p;m.p=pos;delete m.faces
 }
 return m
}

function forward33(m,p){let a=m.axis;return [0,1,2].map(j=>p[a.p[j]]*a.sign[j])}

const ar=([a,b,c])=>(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
const rayBlend32=(p,u,v)=>p[0].map((t,j)=>t+u*(p[1][j]-t)+v*(p[2][j]-t))
function geoaudit33(m){
 let fs=planes(m),a=val(m.g,'LayerElementNormal/Normals'),b=val(m.g,'LayerElementNormal/NormalsIndex'),t=val(m.g,'LayerElementTangent/Tangents'),w=val(m.g,'LayerElementBinormal/Binormals')
 let areas=[],dnormal=[],used=new Set(),duplicates=0,edge=new Map(),edges=new Map(),z=0,flat=0,prec=[{zero:0,tiny:0,flips:0},{zero:0,tiny:0,flips:0}]
 let err=0,ndiff=0
 for(let g of fs){
  let id=g.xyz.map(p=>nd(p,6).join(',')).sort().join('~');if(used.has(id))duplicates++;used.add(id)
  areas.push(g.area)
  for(let k=0;k<3;k++){
    let j=g.f*3+k,n=idx3(a,b[j]);dnormal.push(dot(g.n,forward33(m,n)))
    if(t){
      let h=idx3(t,j),y=idx3(w,j)
      let max=Math.max(...[n,h,y].map(p=>Math.abs(Math.hypot(...p)-1)),Math.abs(dot(h,n)),Math.abs(dot(y,n)),Math.abs(dot(h,y)))
      err=Math.max(max,err);if(max>.001)ndiff++
    }
    let x=g.v[k],v=g.v[(k+1)%3],key=x<v?x+'/'+v:v+'/'+x
    if(!edge.has(key))edge.set(key,[])
    edge.get(key).push(x<v?1:-1)
    let c=nd(g.xyz[k],5).join(','),d=nd(g.xyz[(k+1)%3],5).join(','),key2=c<d?c+'/'+d:d+'/'+c
    if(!edges.has(key2))edges.set(key2,[])
    edges.get(key2).push(c<d?1:-1)
  }
  let s=ar(g.uv)
  ;[Math.fround,Math.f16round].forEach((fn,i)=>{let p=prec[i],x=ar(g.uv.map(q=>q.map(fn)));if(x===0)p.zero++;if(Math.abs(x)<=2e-9)p.tiny++;if(x*s<0)p.flips++})
 }
 let topo=d=>{let v=[...d.values()];return [d.size,v.filter(r=>r.length===1).length,v.filter(r=>r.length>2).length,v.filter(r=>r.length===2&&r[0]===r[1]).length]}
 assert(edge.size===val(m.g,'Edges').length)
 return {name:m.f,sha256:m.sha,bytes:m.bytes.length,version:m.doc.version,units_cm:m.settings.UnitScaleFactor[0],triangles:fs.length,vertices:m.p.length/3,bounds_m:limits(m.p).map(r=>nd(r,6)),area_m2:quant(areas,[0,.5,1],9),normal_dot:quant(dnormal,[0,.05,.5,1],6),duplicates,edges:topo(edge),geometric_edges:topo(edges),uv:prec,uv_sha256:shaFile(new Uint8Array(new Float32Array(m.q).buffer)),basis_1e3:ndiff,basis_max:+err.toFixed(8)}
}

function face33(m,f){
 let r=typeof f==='number'?planes(m)[f]:f,a=val(m.g,'LayerElementNormal/Normals'),b=val(m.g,'LayerElementNormal/NormalsIndex')
 return {xyz:r.xyz,uv:r.uv,v:r.v,nrm:[0,1,2].map(i=>forward33(m,idx3(a,b[r.f*3+i]))),orig:r.f}
}

function camera34({az=0,el=0,origin,w,h,W=460,H=310}){
 let a=az*Math.PI/180,e=el*Math.PI/180,view=[Math.sin(a)*Math.cos(e),-Math.cos(a)*Math.cos(e),Math.sin(e)],x=[Math.cos(a),Math.sin(a),0],y=cross(view,x)
 return {az,el,origin,w,h:h||w*H/W,W,H,x,y,view}
}
function raster34(m,camera,opt={}){
 let {W,H,origin,x,y,view,w,h}=camera,off=opt.off||[.421,.637],count=W*H,depth=opt.depth||new Float64Array(count).fill(-Infinity),ids=opt.ids||new Int32Array(count).fill(-1)
 let U=opt.uv&&new Float32Array(count),V=opt.uv&&new Float32Array(count),dir=opt.front?1:-1
 for(let f of planes(m)){
    if(opt.keep&&!opt.keep(f)||dir>0&&dot(f.n,view)<=1.e-9)continue
    let [p,q,r]=f.xyz,loc=sub(p,origin),e1=sub(q,p),e2=sub(r,p)
    let ox=(dot(loc,x)/w+.5)*W-off[0],oy=(dot(loc,y)/h+.5)*H-off[1],ax=dot(e1,x)*W/w,ay=dot(e1,y)*H/h,bx=dot(e2,x)*W/w,by=dot(e2,y)*H/h,det=ax*by-ay*bx
    if(Math.abs(det)<1.e-10)continue
    let z0=dot(loc,view),az=dot(e1,view),bz=dot(e2,view)
    let i0=Math.max(0,Math.ceil(ox+Math.min(0,ax,bx)-1.e-7)),i1=Math.min(W-1,Math.floor(ox+Math.max(0,ax,bx)+1.e-7)),j0=Math.max(0,Math.ceil(oy+Math.min(0,ay,by)-1.e-7)),j1=Math.min(H-1,Math.floor(oy+Math.max(0,ay,by)+1.e-7))
    let id=f.f,u0=f.uv[0][0],v0=f.uv[0][1],du=f.uv[1][0]-u0,dv=f.uv[1][1]-v0,eu=f.uv[2][0]-u0,ev=f.uv[2][1]-v0
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let u=((i-ox)*by-(j-oy)*bx)/det,v=(ax*(j-oy)-ay*(i-ox))/det
      if(u< -1.e-8||v< -1.e-8||u+v>1.00000001)continue
      let z=z0+u*az+v*bz,k=i+W*j
      if(z<=depth[k])continue
      depth[k]=z;ids[k]=id
      if(U){U[k]=u0+u*du+v*eu;V[k]=v0+u*dv+v*ev}
    }
 }
 return {depth,ids,U,V,W,H}
}

function clipSigned34(t){
 let s=0;for(let i=0,j=t.length-1;i<t.length;j=i++)s+=t[j][0]*t[i][1]-t[j][1]*t[i][0]
 return s*.5
}
function overlap34(f,g){
 let p=f,sign=Math.sign(ar(g))
 for(let i=0;i<3;i++){
   let a=g[i],b=g[(i+1)%3],out=[]
   for(let j=0;j<p.length;j++){
    let x=p[j],y=p[(j+1)%p.length],dx=ar([a,b,x])*sign,dy=ar([a,b,y])*sign
    if(dx>=0)out.push(x)
    if((dx<0)!==(dy<0))out.push(plus(x,sub(y,x),dx/(dx-dy)))
   }
   p=out
 }
 return Math.abs(clipSigned34(p))
}
function overlapReport34(m,start=0){
 let report={}
 for(let [k,fn]of [['f32',Math.fround],['f16',Math.f16round]]){
  let faces=planes(m).map(g=>{let q=g.uv.map(p=>p.map(fn)),[a,b]=limits(q.flat(),2);return {id:g.f,q,a,b}}).sort((a,b)=>a.a[0]-b.a[0])
  let count=0,max=0,pairs=[]
  for(let i=0;i<faces.length;i++){
    let a=faces[i]
    for(let j=i+1;j<faces.length&&faces[j].a[0]<a.b[0];j++){
       let b=faces[j];if(b.a[1]>=a.b[1]||a.a[1]>=b.b[1]||Math.max(a.id,b.id)<start)continue
       let v=overlap34(a.q,b.q)
       if(v>1e-9){count++;if(v>max)max=v;if(pairs.length<6)pairs.push([a.id,b.id,+v.toFixed(10)])}
    }
  }
  report[k]={count,largest:max,pairs}
 }
 return report
}

function images34(m) {
 let refs=new Set()
 function walk(n){
   for(let s of n.props||[])if(typeof s==='string'&&s.toLowerCase().endsWith('.png')){assert(!s.includes('\\')&&!s.includes('/'),'absolute image');refs.add(s)}
   for(let v of n.nodes||[])walk(v)
 }
 walk(m.doc);return [...refs].sort()
}

function check35(x,y,where='comparison'){
 if(typeof x==='number'&&typeof y==='number'){
    assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-7,where)
 }else if(x&&typeof x==='object'){
    assert(y&&Object.keys(x).length===Object.keys(y).length,where)
    for(let [k,v]of Object.entries(x))check35(v,y[k],where+'/'+k)
 }else assert(x===y,where)
}
function compute35(m,w,cam){
 let r=raster34(m,cam,{front:true}),b=raster34(w,cam,{front:true})
 return {body:r,windows:b}
}
function screen35(a,b,window){
 let ca=0,cb=0,both=0,depth=0,n=0,area=0
 let p=a.body.depth,q=b.body.depth,r=a.windows.depth,s=b.windows.depth
 for(let j=0;j<p.length;j++){
    let x=window?r[j]>p[j]+.00075:p[j]>-Infinity
    let y=window?s[j]>q[j]+.00075:q[j]>-Infinity
    if(x)ca++
    if(y)cb++
    if(x&&y){
       both++;let d=Math.abs(window?r[j]-s[j]:p[j]-q[j])
       depth+=d;if(d>.05)n++;if(d>1)area++
    }
 }
 return {ref:ca,other:cb,common:both,iou:ca+cb?+(both/(ca+cb-both)).toFixed(7):null,
     mean_abs_m:both?+(depth/both).toFixed(6):null,gt_5cm:n,gt_1m:area}
}
function compareViews35(mid,prior,trial,mw,pw,tw,cams){
 let rows=[]
 for(let c of cams){
   let cam=camera34(c),x=compute35(mid,mw,cam),y=compute35(prior,pw,cam),z=compute35(trial,tw,cam)
   let diffs=layer=>[screen35(x,y,layer),screen35(x,z,layer)]
   rows.push({cam:c,body:diffs(false),window:diffs(true),window_repeat:screen35(y,z,true)})
 }
 return rows
}
function p35(s){return {lo:s.length?Math.min(...s):null,median:quant(s,[.5])[0]??null,mean:s.length?+(s.reduce((x,y)=>x+y,0)/s.length).toFixed(6):null}}
function summarizeViews35(rows){
 return Object.fromEntries(['body','window'].map(k=>[k,[0,1].map(j=>p35(rows.map(v=>v[k][j].iou).filter(x=>x!=null)))]))
}
function views35(config,mid,prior,trial,mw,pw,tw){
 let {origin,w,W,H,rings,locals}=config
 let standard=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,origin,w,W,H})))
 let data=compareViews35(mid,prior,trial,mw,pw,tw,[...standard,...locals])
 return {standard:summarizeViews35(data.slice(0,standard.length)),locals:summarizeViews35(data.slice(standard.length)),rows:data}
}
function link32(xs){let out=new Uint8Array(xs.reduce((s,x)=>s+x.length,0)),n=0;for(let x of xs){out.set(x,n);n+=x.length}return out}

function crc32(d){let q=0xffffffff,b=new Uint32Array(256);for(let i=0;i<256;i++){let x=i;for(let k=0;k<8;k++)x=x&1?(x>>>1)^0xedb88320:x>>>1;b[i]=x}for(let i=0;i<d.length;i++)q=(q>>>8)^b[(q^d[i])&255];return (q^0xffffffff)>>>0}

function chunks34(d){
 let view=new DataView(d.buffer,d.byteOffset,d.byteLength),v=[],beg=d.length,end=0
 for(let i=8;i<d.length;){
   let n=view.getUint32(i),k=str(d,i+4,4);assert(n+i+12<=d.length&&view.getUint32(i+8+n)===crc32(d.subarray(i+4,i+8+n)))
   if(k==='IDAT'){if(!v.length)beg=i;end=i+12+n;v.push(d.slice(i+8,i+8+n))}
   i+=12+n
 }
 return {a:d.subarray(0,beg),b:d.subarray(end),z:link32(v),W:view.getUint32(16),H:view.getUint32(20),c:({2:3,6:4})[d[25]]}
}

function png34(d){
 let {W,H,c,z}=chunks34(d)
 assert(c&&d[24]===8&&!d[26]&&!d[27]&&!d[28]&&W*H<3.4e7)
 let w=W*c,v=zblock(z,(w+1)*H),colors=new Uint8Array(H*w),j=0
 for(let i=0;i<H;i++){
   let t=v[j++];assert(t<5)
   for(let k=0;k<w;k++){
    let o=i*w+k,a=k>=c?colors[o-c]:0,b=i?colors[o-w]:0,f=i&&k>=c?colors[o-w-c]:0,p=v[j++]
    if(t===1)p+=a;if(t===2)p+=b;if(t===3)p+=(a+b)>>>1
    if(t===4){let r=a+b-f,x=Math.abs(r-a),y=Math.abs(r-b),z=Math.abs(r-f);p+=x<=y&&x<=z?a:y<=z?b:f}
    colors[o]=p
   }
 }
 const pixel=(x,y)=>Array.from(colors.subarray((y*W+x)*c,(y*W+x+1)*c))
 const sample=(u,v)=>{let a=W*u-.5,b=(1-v)*H-.5,i=Math.floor(a),j=Math.floor(b),p=a-i,q=b-j
   function wrap(x,y){return pixel((x+W)%W,(y+H)%H)}
   let low=add(mul(wrap(i,j),1-p),mul(wrap(i+1,j),p)),high=add(mul(wrap(i,j+1),1-p),mul(wrap(i+1,j+1),p));return add(mul(low,1-q),mul(high,q))
 }
 return {W,H,c,colors,pixel,sample}
}


function commonPlanes39(m,eps=.00002,start=0){
 let fs=planes(m),r={same_count:0,same_m2:0,opposite_count:0,opposite_m2:0,added_same:0,added_opposite:0,examples:[]}
 for(let [i,f] of fs.entries()){
  let [a,b,c]=f.xyz,u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),p=t=>t.map(v=>[v[(k+1)%3],v[(k+2)%3]]),set=p(f.xyz)
  for(let j=0;j<i;j++){
    let g=fs[j],h=dot(g.n,f.n)
    if(Math.abs(h)<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<eps)||!f.xyz.every(x=>Math.abs(dot(x,g.n)-g.w)<eps))continue
    let area=overlap34(set,p(g.xyz))/u[k]
    if(area<=.0000001)continue
    let tag=h>0?'same':'opposite'
    r[tag+'_count']++;r[tag+'_m2']+=area
    if(i>=start){r['added_'+tag]++;if(r.examples.length<8)r.examples.push([j,i,tag,area])}
  }
 }
 return r
}
function newTopology39(m,first){
 let fs=planes(m).slice(first),d=new Map,parts=[],vis=new Set,queue=[]
 for(let f of fs)for(let i=0;i<3;i++){
   let a=f.v[i],b=f.v[(i+1)%3],k=a<b?a+'/'+b:b+'/'+a
   if(!d.has(k))d.set(k,[])
   d.get(k).push([f,a<b?1:-1])
 }
 let tally=[0,0,0,0]
 let neighbors=new Map()
 for(let [k,v]of d){
   tally[0]++
   if(v.length===1)tally[1]++;else if(v.length>2)tally[2]++;else if(v[0][1]===v[1][1])tally[3]++
   for(let [f]of v){
     if(!neighbors.has(f.f))neighbors.set(f.f,[])
     neighbors.get(f.f).push(...v.map(([q])=>q))
   }
 }
 for(let g of fs){
   if(vis.has(g.f))continue
   queue=[g];let group=[]
   while(queue.length){
     let q=queue.pop();if(vis.has(q.f))continue;vis.add(q.f)
     group.push(q);queue.push(...neighbors.get(q.f))
   }
   let [a,b]=limits(group.flatMap(f=>f.xyz.flat())),v=0
   for(let f of group){let t=f.xyz.map(p=>sub(p,a));v+=dot(t[0],cross(t[1],t[2]))/6}
   parts.push({first:g.f,triangles:group.length,box:[a,b],relative_signed_sum_m3:+v.toFixed(6)})
 }
 return {edges:tally,components:parts}
}
function space38(m,W,margin=0){
 let used=new Uint8Array(W*W),arr=planes(m)
 for(let f of arr){
   let [a,b,c]=f.uv.map(p=>p.map(z=>z*W)),d=Math.sign(ar([a,b,c]))
   let points=[a,b,c],l=points.map((p,i)=>{
      let r=points[(i+1)%3],x=(p[1]-r[1])*d,y=(r[0]-p[0])*d
      return [x,y,x*p[0]+y*p[1]-(Math.abs(x)+Math.abs(y))*(.509+margin)]
   })
   let left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])-1-margin)),right=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0])+margin)),
     down=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])-1-margin)),up=Math.min(W-1,Math.ceil(Math.max(a[1],b[1],c[1])+margin))
   for(let j=down;j<=up;j++){
     let lo=left,hi=right
     for(let k=0;k<3;k++){
        let [x,y,t]=l[k],q=t-y*(j+.5)
        if(x>0)lo=Math.max(lo,Math.ceil(q/x-.5))
        else if(x<0)hi=Math.min(hi,Math.floor(q/x-.5))
        else if(q>0)hi=-1
     }
     if(lo<=hi)used.fill(1,j*W+lo,j*W+hi+1)
   }
 }
 return {used}
}


function sample52(tex,u,v,c=3){
 const {W,H,colors,c:C}=tex
 if(c>=C)return c===3?255:0
 let a=u*W-.5,b=(1-v)*H-.5,i=Math.floor(a),j=Math.floor(b),x=a-i,y=b-j
 let x0=(i+W)%W,x1=(i+1+W)%W,y0=(j+H)%H*W,y1=(j+H+1)%H*W
 return (1-y)*((1-x)*colors[(x0+y0)*C+c]+x*colors[(x1+y0)*C+c])+y*((1-x)*colors[(x0+y1)*C+c]+x*colors[(x1+y1)*C+c])
}

function collisions53(m,first,eps=.00002){
 let all=planes(m),boxes=all.map(q=>limits(q.xyz.flat())),pairs=[]
 let IDs=boxes.map((v,i)=>i).sort((a,b)=>boxes[a][0][0]-boxes[b][0][0])
 for(let i=first;i<all.length;i++){
    let [a,b]=boxes[i],p=all[i],r=p.n.map(Math.abs),k=r.indexOf(Math.max(...r))
    let project=x=>x.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
    for(let j of IDs){
       let [c,d]=boxes[j]
       if(c[0]>b[0]+eps)break
       if(i<=j||d[0]<a[0]-eps||c[1]>b[1]+eps||c[2]>b[2]+eps||d[1]<a[1]-eps||d[2]<a[2]-eps)continue
       let q=all[j],h=dot(p.n,q.n)
       if(Math.abs(h)<.99999995||!p.xyz.every(x=>Math.abs(dot(x,q.n)-q.w)<eps)||!q.xyz.every(x=>Math.abs(dot(x,p.n)-p.w)<eps))continue
       let area=overlap34(project(p),project(q))/r[k]
       if(area>1e-7)pairs.push({i,j,area,dot:h})
    }
 }
 return pairs
}
function screen52(m,camera,opt={}){
 let {W,H,origin,x,y,view,w,h}=camera,off=opt.off||[.421,.637],count=W*H,depth=opt.depth||new Float64Array(count).fill(-Infinity),ids=opt.ids||new Int32Array(count).fill(-1)
 let U=opt.uv&&new Float32Array(count),V=opt.uv&&new Float32Array(count),dir=opt.front?1:-1
 for(let f of planes(m)){
    if(opt.keep&&!opt.keep(f)||dir>0&&(f.n[0]*view[0]+f.n[1]*view[1]+f.n[2]*view[2])<=1.e-9)continue
    let p=f.xyz[0],q=f.xyz[1],r=f.xyz[2]
    let loc0=p[0]-origin[0],loc1=p[1]-origin[1],loc2=p[2]-origin[2]
    let e10=q[0]-p[0],e11=q[1]-p[1],e12=q[2]-p[2],e20=r[0]-p[0],e21=r[1]-p[1],e22=r[2]-p[2]
    let ox=((loc0*x[0]+loc1*x[1]+loc2*x[2])/w+.5)*W-off[0],oy=((loc0*y[0]+loc1*y[1]+loc2*y[2])/h+.5)*H-off[1],ax=(e10*x[0]+e11*x[1]+e12*x[2])*W/w,ay=(e10*y[0]+e11*y[1]+e12*y[2])*H/h,bx=(e20*x[0]+e21*x[1]+e22*x[2])*W/w,by=(e20*y[0]+e21*y[1]+e22*y[2])*H/h,det=ax*by-ay*bx
    if(Math.abs(det)<1.e-10)continue
    let z0=(loc0*view[0]+loc1*view[1]+loc2*view[2]),az=(e10*view[0]+e11*view[1]+e12*view[2]),bz=(e20*view[0]+e21*view[1]+e22*view[2])
    let i0=Math.max(0,Math.ceil(ox+Math.min(0,ax,bx)-1.e-7)),i1=Math.min(W-1,Math.floor(ox+Math.max(0,ax,bx)+1.e-7)),j0=Math.max(0,Math.ceil(oy+Math.min(0,ay,by)-1.e-7)),j1=Math.min(H-1,Math.floor(oy+Math.max(0,ay,by)+1.e-7))
    let id=f.f,u0=f.uv[0][0],v0=f.uv[0][1],du=f.uv[1][0]-u0,dv=f.uv[1][1]-v0,eu=f.uv[2][0]-u0,ev=f.uv[2][1]-v0
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let u=((i-ox)*by-(j-oy)*bx)/det,v=(ax*(j-oy)-ay*(i-ox))/det
      if(u< -1.e-8||v< -1.e-8||u+v>1.00000001)continue
      let z=z0+u*az+v*bz,k=i+W*j
      if(z<=depth[k])continue
      if(opt.cut&&opt.cut(u0+u*du+v*eu,v0+u*dv+v*ev))continue
      depth[k]=z;ids[k]=id
      if(U){U[k]=u0+u*du+v*eu;V[k]=v0+u*dv+v*ev}
    }
 }
 return {depth,ids,U,V,W,H}
}

function lit52(m,w,shot,tex,nmap,options={}){
 let ratio=options.scale??2,W=shot.W,H=shot.H,cam=camera34({...shot,W:W*ratio,H:H*ratio}),count=cam.W*cam.H
 let cut=(u,v)=>sample52(tex,u,v)<127.5
 let body=screen52(m,cam,{front:true,uv:true,cut}),windows=w&&!shot.bare?screen52(w,cam,{front:true}):null
 let list=planes(m),sky=unit(options.sun||[.31,-.53,.77]),views=[],pixels=new Uint8Array(3*W*H),z=body.depth
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    let rgb=[0,0,0]
    for(let k=0;k<ratio;k++)for(let l=0;l<ratio;l++){
       let ix=i*ratio+l,iy=j*ratio+k,g=ix+cam.W*iy,id=body.ids[g],a=body.U[g],b=body.V[g]
       if(windows&&windows.depth[g]>body.depth[g]+.0007){rgb[0]+=50;rgb[1]+=91;rgb[2]+=114;continue}
       if(id<0){rgb[0]+=231;rgb[1]+=236;rgb[2]+=239;continue}
       let t=list[id],n=t.n
       let intensity=.52+.54*Math.max(0,dot(n,sky))+.096*Math.max(0,n[2])+.06*Math.max(0,dot(cam.view,n))
       let d0=7*shot.w/cam.W
       if(ix>0&&z[g-1]-z[g]>d0)intensity*=.93
       if(iy+1<cam.H&&z[g+cam.W]-z[g]>d0)intensity*=.93
       for(let c=0;c<3;c++)rgb[c]+=sample52(tex,a,b,c)*intensity
    }
    let k=3*(i+W*(H-1-j));for(let c=0;c<3;c++)pixels[k+c]=Math.min(255,Math.max(0,Math.round(rgb[c]/ratio**2)))
 }
 return {pixels,W,H}
}

function verifyViews55(info,get,texture,sheet){
 let views=info.view_files.map(sheet),count=0,max=0,bad=0,total=0
 for(let l of [0,1,2])for(let trial of [0,1]){
    let m=get(l,'',trial),win=glass127(get,info.base,l,trial,info.config),base=texture('BaseColor',trial,l!==2)
    for(let [i,list]of info.combinations.entries())for(let [j,[layer,changed]]of list.entries()){
       if(l!==layer||trial!==changed)continue
       let pic=views[i]
       for(let [y,cam]of info.cameras[i].entries()){
          let image=lit52(m,win,cam,base,null,{scale:2,sun:[-.54,-.52,.71]})
          assert(pic.c===3&&pic.W===3*(image.W+6)-6&&pic.H===3*(image.H+6)-6)
          for(let r=0;r<image.H;r++){
             let o=3*((y*(image.H+6)+r)*pic.W+j*(image.W+6)),p=3*image.W*r
             for(let t=0;t<3*image.W;t++){
                let v=Math.abs(image.pixels[p+t]-pic.colors[o+t]);total++;if(v){bad++;max=Math.max(max,v)}
             }
          }
          count++
       }
    }
 }
 assert(count===info.view_files.length*9&&bad<=total*.00001,'view drift')
 return {count,total,bad,max}
}


function iq72(flat,u=1){
 let totals={faces:flat.length,zeros:0,small:0,inv:0,intersections:0,max_area:0},bad=new Set,pairs=[]
 let list=[]
 for(let i=0;i<flat.length;i++){
   let f=flat[i],q=f.q||f.uv,area=ar(q)
   if(Math.abs(area)<=2.0e-9*u*u){bad.add(i);totals.small++}
   if(area===0)totals.zeros++
   if(area*f.sign<0){totals.inv++;bad.add(i)}
   let [a,b]=limits(q.flat(),2);list.push({i,q,a,b,l:f.l})
 }
 list.sort((a,b)=>a.a[0]-b.a[0])
 for(let i=0;i<list.length;i++){
   let a=list[i]
   for(let j=i+1;j<list.length&&list[j].a[0]<a.b[0];j++){
       let b=list[j];if(a.l!==b.l||b.a[1]>=a.b[1]||a.a[1]>=b.b[1])continue
       if(!ar(a.q)||!ar(b.q))continue
       let v=overlap34(a.q,b.q)/(u*u)
       if(v>1.e-9){totals.intersections++;totals.max_area=Math.max(totals.max_area,v);bad.add(a.i);bad.add(b.i);pairs.push([a.i,b.i])}
   }
 }
 return {totals,bad,pairs}
}
function aq72(m){
 let faces=planes(m).map(g=>({sign:Math.sign(ar(g.uv)),l:0,uv:g.uv.map(p=>p.map(Math.fround))}))
 return {raw:iq72(faces).totals,half:iq72(faces.map(g=>({...g,q:g.uv.map(v=>v.map(Math.f16round))}))).totals}
}
function contact11(m,eps=.00002,start=0){
 let fs=planes(m),r={same_count:0,same_m2:0,opposite_count:0,opposite_m2:0,added_same:0,added_opposite:0,examples:[]}
 let L=fs.map(f=>({f,b:limits(f.xyz.flat())})).sort((a,b)=>a.b[0][0]-b.b[0][0])
 for(let i=0;i<L.length;i++){
   let {f,b}=L[i],A=f.f,u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),p=t=>t.map(v=>[v[(k+1)%3],v[(k+2)%3]]),set=null
   for(let j=i+1;j<L.length;j++){
      let {f:g,b:c}=L[j]
      if(c[0][0]>b[1][0]+eps)break
      if(c[0][1]>b[1][1]+eps||b[0][1]>c[1][1]+eps||c[0][2]>b[1][2]+eps||b[0][2]>c[1][2]+eps)continue
      let h=dot(g.n,f.n)
      if(Math.abs(h)<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<eps)||!f.xyz.every(x=>Math.abs(dot(x,g.n)-g.w)<eps))continue
      let first=A>g.f?p(g.xyz):(set??=p(f.xyz)),second=A>g.f?(set??=p(f.xyz)):p(g.xyz)
      let area=overlap34(first,second)/u[k]
      if(area<=.0000001)continue
      let tag=h>0?'same':'opposite'
      r[tag+'_count']++;r[tag+'_m2']+=area
      if(A>=start||g.f>=start){r['added_'+tag]++;r.examples.push([Math.min(A,g.f),Math.max(A,g.f),tag,area])}
   }
 }
 return r
}
// Preserve the perimeter, every corner pair and the mapping on planar, affine charts.
function chart8(group,strip=false){
 let nodes=[],ids=new Map(),edges=new Map()
 for(let f of group){
    const face=f.xyz.map((p,j)=>{
      let v=f.v?.[j],uv=f.uv[j],k=p.join(',')+'/'+uv.join(',')
      if(!ids.has(k)){ids.set(k,nodes.length);nodes.push({v,p,uv})}
      return ids.get(k)
    })
    for(let j=0;j<3;j++){
      let a=face[j],b=face[(j+1)%3]
      if(!edges.delete(b+'/'+a)){assert(!edges.has(a+'/'+b));edges.set(a+'/'+b,[a,b])}
    }
 }
 let e=new Map(edges.values()),P=[]
 if(e.size!==edges.size||nodes.length!==e.size||e.size<3)return null
 let v=edges.values().next().value[0],initial=v
 while(e.has(v)){P.push(nodes[v]);let t=e.get(v);e.delete(v);v=t}
 if(e.size||v!==initial)return null
 return P
}
function tri8(P,normal,sign,section='tri',force=null){
 const N=P.length,d=normal.map(Math.abs),k=d.indexOf(Math.max(...d))
 const spaces=[P.map(o=>[o.p[(k+1)%3],o.p[(k+2)%3]]),P.map(o=>o.uv.map(Math.fround)),P.map(o=>o.uv.map(Math.f16round))]
 const signs=[Math.sign(normal[k]),sign,sign]
 const score=(a,b,c)=>{
   let q=1
   for(let i=0;i<3;i++){
     let s=spaces[i],x=s[a],y=s[b],z=s[c],A=ar([x,y,z])*signs[i]
     if(A<=(i===0?2e-10:2.01e-9))return -1
     let E=0;for(let j of [0,1])E+=(x[j]-y[j])**2+(x[j]-z[j])**2+(y[j]-z[j])**2
     q=Math.min(q,A/E)
   }
   return q
 }
 let R=Array.from({length:N},()=>new Float64Array(N)),E=Array.from({length:N},()=>new Int32Array(N))
 for(let i=0;i<N-1;i++)R[i][i+1]=1
 for(let step=2;step<N;step++)for(let a=0;a+step<N;a++){
   let c=a+step,best=0
   for(let b=a+1;b<c;b++){
     let val=Math.min(R[a][b],R[b][c]);if(val<=best)continue
     let q=Math.min(val,score(a,b,c))
     if(q>best){E[a][c]=b;best=q}
   }
   R[a][c]=best
 }
 if(!R[0][N-1])return null
 let out=[],topology=[]
 function add(a,b,c){
   let r=[P[a],P[b],P[c]]
   assert(score(a,b,c)>0,'retile triangle')
   out.push({xyz:r.map(x=>x.p),uv:r.map(x=>x.uv),section});topology.push([a,b,c])
 }
 function fill(a,c){
   if(a+1===c)return
   let b=E[a][c];add(a,b,c);fill(a,b);fill(b,c)
 }
 if(force){for(let f of force)add(...f)}else fill(0,N-1)
 return {out,topology,score:R[0][N-1]}
}
function surfaces15(out){
 return {faces:out.map((r,f)=>{
  let [a,b,c]=r.xyz,h=cross(sub(b,a),sub(c,a)),n=unit(h),area=Math.hypot(...h)*.5
  return {...r,f,n,area,w:dot(n,a)}
 })}
}

function paneCheck9(m,w,bands=8,old=false){
 let body=scene32(m),total=0,area=0,gap=[],fails=0,worst=[],misses=[],proud=0,buried=0,far=0,wall=0,near=0,points=0,fp=0
 for(let f of planes(w)){
   let v=0,m=0,c=0
   for(let i=0;i<bands;i++)for(let j=0;i+j<bands;j++){
     let r=(i+.291)/bands,s=(j+.373)/bands,p=rayBlend32(f.xyz,r,s),d=mul(f.n,-1),h=body.intersect(plus(p,f.n,.00001),d,.4,(g)=>dot(g.n,f.n)>.82)
     total++;c++
     if(h.i<0){m++;if(misses.length<6)misses.push([f.f,nd(p,6)]);continue}
     let delta=h.d-.00001
     gap.push(delta)
     if(delta<.001){near++;if(worst.length<6)worst.push([f.f,h.i,delta])}
     if(delta>.05)far++
     if(delta>.20)v++
     if(!old&&delta>.05)fp++
     let front=body.intersect(plus(p,f.n,.0004),f.n,.40,(g)=>dot(g.n,f.n)>.35)
     if(front.i>=0){proud++;if(front.d<.001)buried++}
   }
   fails+=m;wall+=f.area*m/c;points+=v;area+=f.area
 }
 return {triangles:planes(w).length,area,total,fails,wall,misses,worst,near,far,points,proud,buried,gap:quant(gap,[0,.05,.5,.95,1],8)}
}

function segments52(body,win,tolerance=.0001){
 let M=planes(body),W=planes(win),keys=new Map()
 let each=(f,cb)=>{
   let [a,b]=limits(f.xyz.flat()),lo=a.map(x=>Math.floor((x-.001)*.5)),hi=b.map(x=>Math.floor((x+.001)*.5))
   for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++)cb((x*2048+y)*2048+z)
 }
 for(let f of M)each(f,k=>{if(!keys.has(k))keys.set(k,[]);keys.get(k).push(f.f)})
 let reports=[]
 for(let g of W){
   let [a,b]=limits(g.xyz.flat()),h=g.w,n=g.n
   let walls=new Set()
   each(g,k=>{for(let i of keys.get(k)||[])walls.add(i)})
   let cuts=g.xyz.map((p,j)=>{let v=unit(cross(n,sub(g.xyz[(j+1)%3],p)));return [v,dot(v,p)]})
   for(let i of walls){
     let f=M[i],Q=f.xyz
     if(!f||Math.abs(dot(f.n,n))>.99999999)continue
     if(a.some((l,j)=>Q.every(p=>p[j]<l-tolerance)||Q.every(p=>p[j]>b[j]+tolerance)))continue
     let zd=Q.map(p=>dot(n,p)-h)
     if(Math.max(...zd)<=tolerance||Math.min(...zd)>=-tolerance)continue
     let xd=g.xyz.map(p=>dot(f.n,p)-f.w)
     if(Math.max(...xd)<=tolerance||Math.min(...xd)>=-tolerance)continue
     let P=[]
     for(let j=0;j<3;j++){
        let k=(j+1)%3,z=zd[j]
        if(z===0)P.push(Q[j])
        if(z*zd[k]<0)P.push(plus(Q[j],sub(Q[k],Q[j]),z/(z-zd[k])))
     }
     if(P.length!==2)continue
     let [p,q]=P,ok=true
     for(let [u,d]of cuts){
        let x=dot(p,u)-d,y=dot(q,u)-d
        if(x<tolerance&&y<tolerance){ok=false;break}
        if(x*y<0){
            let t=plus(p,sub(q,p),x/(x-y))
            if(x<0)p=t;else q=t
        }
     }
     if(ok&&Math.hypot(...sub(p,q))>tolerance){
       let type=Math.abs(f.n[2])<.001?'side':Math.abs(f.n[2])>.99999?'flat':'slope'
       reports.push({body:f.f,win:g.f,p,q,type,length:Math.hypot(...sub(p,q))})
     }
   }
 }
 return reports
}
function cross37(m,w){
 let mx=planes(m).length
 let F=[...planes(m),...planes(w).map(f=>({...f,f:f.f+mx}))].map(f=>{
    let vn=f.n,q=[-vn[1],vn[0]],t=f.xyz.map(x=>x[0]*q[0]+x[1]*q[1])
    return {f,a:Math.min(...t),b:Math.max(...t),q,t,box:limits(f.xyz.flat())}
 }).sort((a,b)=>a.box[0][0]-b.box[0][0])
 let signs=[],eps=.0001
 for(let i=0;i<F.length;i++){
    let A=F[i],s=A.f.n,bb=A.box
    for(let j=i+1;j<F.length;j++){
       let B=F[j],r=B.f.n,c=B.box
       if(c[0][0]>=bb[1][0]+eps)break
       if((A.f.f>=mx)===(B.f.f>=mx))continue
       if(c[0][1]>bb[1][1]+eps||c[1][1]<bb[0][1]-eps||c[0][2]>bb[1][2]-eps||c[1][2]<bb[0][2]+eps)continue
       if(Math.abs(s[2])+Math.abs(r[2])>.001)continue
       let det=s[0]*r[1]-s[1]*r[0]
       if(Math.abs(det)<.001)continue
       let x=(A.f.w*r[1]-B.f.w*s[1])/det,y=(B.f.w*s[0]-A.f.w*r[0])/det
       function zext(C){
          let t=x*C.q[0]+y*C.q[1]
          if(t<=C.a+eps||t>=C.b-eps)return null
          let Z=[]
          for(let a=0;a<3;a++){
             let b=(a+1)%3,h=C.t[a]-t,k=C.t[b]-t
             if(h*k<=0&&h!==k)Z.push(C.f.xyz[a][2]+(C.f.xyz[b][2]-C.f.xyz[a][2])*h/(h-k))
          }
          return [Math.min(...Z),Math.max(...Z)]
       }
       let z=zext(A),w=zext(B)
       if(z&&w&&Math.max(w[0],z[0])<Math.min(w[1],z[1])-eps)
        signs.push([A.f.f,B.f.f,x,y,Math.max(w[0],z[0]),Math.min(w[1],z[1])])
    }
 }
 return signs.map(([a,b,...s])=>a>=mx?[b,a-mx,...s]:[a,b-mx,...s])
}
function paneMeets14(m){
 let F=planes(m).map(f=>{
    let vn=f.n,q=[-vn[1],vn[0]],t=f.xyz.map(x=>x[0]*q[0]+x[1]*q[1])
    return {f,a:Math.min(...t),b:Math.max(...t),q,t,box:limits(f.xyz.flat())}
 }).sort((a,b)=>a.box[0][0]-b.box[0][0])
 let signs=[],eps=.0001
 for(let i=0;i<F.length;i++){
    let A=F[i],s=A.f.n,bb=A.box
    for(let j=i+1;j<F.length;j++){
       let B=F[j],r=B.f.n,c=B.box
       if(c[0][0]>=bb[1][0]+eps)break
       if(c[0][1]>bb[1][1]+eps||c[1][1]<bb[0][1]-eps||c[0][2]>bb[1][2]-eps||c[1][2]<bb[0][2]+eps)continue
       if(Math.abs(s[2])+Math.abs(r[2])>.001)continue
       let det=s[0]*r[1]-s[1]*r[0]
       if(Math.abs(det)<.001)continue
       let x=(A.f.w*r[1]-B.f.w*s[1])/det,y=(B.f.w*s[0]-A.f.w*r[0])/det
       function zext(C){
          let t=x*C.q[0]+y*C.q[1]
          if(t<=C.a+eps||t>=C.b-eps)return null
          let Z=[]
          for(let a=0;a<3;a++){
             let b=(a+1)%3,h=C.t[a]-t,k=C.t[b]-t
             if(h*k<=0&&h!==k)Z.push(C.f.xyz[a][2]+(C.f.xyz[b][2]-C.f.xyz[a][2])*h/(h-k))
          }
          return [Math.min(...Z),Math.max(...Z)]
       }
       let z=zext(A),w=zext(B)
       if(z&&w&&Math.max(w[0],z[0])<Math.min(w[1],z[1])-eps)
        signs.push([A.f.f,B.f.f,x,y,Math.max(w[0],z[0]),Math.min(w[1],z[1])])
    }
 }
 return signs
}
function profile(m,g,z){
 let {step,W,H,origin,off}=g
 let P=[W,H].map(n=>[new Float64Array(n).fill(Infinity),new Float64Array(n).fill(-Infinity)])
 let length=0,edges=0
 for(let f of planes(m)){
   let s=[],paint=m.mask?.marked.has(f.f)
   for(let j=0;j<3;j++){
     let p=f.xyz[j],q=f.xyz[(j+1)%3]
     if((p[2]<z)===(q[2]<z))continue
     let t=(z-p[2])/(q[2]-p[2]),D=plus(p,sub(q,p),t)
     if(paint){let u=f.uv[j],v=f.uv[(j+1)%3];D.push(...plus(u,sub(v,u),t))}
     s.push(D)
   }
   if(s.length!==2)continue
   edges++;length+=Math.hypot(s[0][0]-s[1][0],s[0][1]-s[1][1])
   for(let i=0;i<2;i++){
     let n=i?H:W,x0=origin[i]+(off[i]-n/2)*step,a=s[0],b=s[1]
     if(a[i]>b[i]){a=s[1];b=s[0]}
     if(b[i]-a[i]<1e-10)continue
     let left=Math.max(0,Math.ceil((a[i]-x0)/step)),right=Math.min(n-1,Math.floor((b[i]-x0)/step))
     for(let k=left;k<=right;k++){
        let t=(x0+k*step-a[i])/(b[i]-a[i]),y=a[1-i]+(b[1-i]-a[1-i])*t
        if(paint&&m.mask.masked(a[3]+(b[3]-a[3])*t,a[4]+(b[4]-a[4])*t))continue
        if(y<P[i][0][k])P[i][0][k]=y
        if(y>P[i][1][k])P[i][1][k]=y
     }
   }
 }
 return {P,edges,length:+length.toFixed(4)}
}
function contourStats(ms,grid,pairs=[[0,1],[1,2]],levels=[.0157,.0751,.2503,1.2001]){
 return levels.map(z=>{
    let data=ms.map(m=>profile(m,grid,z))
    let stats=pairs.map(([i,j])=>{
      let p=data[i].P,q=data[j].P,matched=0,absent=0,extra=0,diff=[],gt02=0,gt05=0,peak=-1,at=null,sum=0
      for(let axis of [0,1])for(let side of [0,1])for(let [k,a]of p[axis][side].entries()){
        let b=q[axis][side][k]
        if(!isFinite(a)&&!isFinite(b))continue
        if(!isFinite(a)){extra++;continue}
        if(!isFinite(b)){absent++;continue}
        matched++
        let d=Math.abs(a-b)
        diff.push(d);sum+=d
        if(d>.02)gt02++
        if(d>.05)gt05++
        if(d>peak){
          let n=p[axis][side].length
          peak=d;at={axis,side,along:+(grid.origin[axis]+grid.step*(k+grid.off[axis]-n/2)).toFixed(5),extreme:nd([a,b],5)}
        }
      }
      return {pair:''+i+j,matched,absent,extra,gt02,gt05,mean:matched?+(sum/matched).toFixed(6):null,abs_m:quant(diff,[.5,.95,.99,1],6),at}
    })
    return {z,edges:data.map(v=>v.edges),length:data.map(v=>v.length),stats}
 })
}
function gridSpec(ms,off=[.321752,.64196]){
 let [p,q]=limits(ms.flatMap(m=>limits(m.p).flat()))
 let w=q[0]-p[0],h=q[1]-p[1],step=Math.max(.036,Math.ceil(1000*Math.max(Math.sqrt(w*h/520000),Math.max(w,h)/1340))/1000)
 let W=Math.ceil(w/step)+4,H=Math.ceil(h/step)+4,origin=[(q[0]+p[0])/2,(q[1]+p[1])/2,0]
 return {W,H,origin,w:W*step,h:H*step,step,off}
}
function topAndBottom(m,grid){
 let {W,H,w,h,origin,step,off}=grid
 let u=new Float64Array(W*H).fill(-Infinity),d=new Float64Array(W*H).fill(Infinity)
 let uf=new Int32Array(W*H).fill(-1),df=new Int32Array(W*H).fill(-1)
 let x0=origin[0]+step*(off[0]-W/2),y0=origin[1]+step*(off[1]-H/2)
 for(let f of planes(m)){
    let paint=m.mask?.marked.has(f.f)
    let [a,b,c]=f.xyz,X=(a[0]-x0)/step,Y=(a[1]-y0)/step
    let x=(b[0]-a[0])/step,y=(b[1]-a[1])/step,p=(c[0]-a[0])/step,q=(c[1]-a[1])/step
    let det=x*q-y*p,dx=b[2]-a[2],dy=c[2]-a[2]
    if(Math.abs(det)<1.e-10)continue
    let x1=Math.max(0,Math.ceil(X+Math.min(0,x,p)-1e-7)),x2=Math.min(W-1,Math.floor(X+Math.max(0,x,p)+1e-7))
    let y1=Math.max(0,Math.ceil(Y+Math.min(0,y,q)-1e-7)),y2=Math.min(H-1,Math.floor(Y+Math.max(0,y,q)+1e-7))
    for(let j=y1;j<=y2;j++)for(let i=x1;i<=x2;i++){
       let A=((i-X)*q-(j-Y)*p)/det,B=(x*(j-Y)-y*(i-X))/det
       if(A< -1.e-8||B< -1.e-8||A+B>1.00000001)continue
       if(paint){
         let [L,T,R]=f.uv
         if(m.mask.masked(L[0]+A*(T[0]-L[0])+B*(R[0]-L[0]),L[1]+A*(T[1]-L[1])+B*(R[1]-L[1])))continue
       }
       let z=a[2]+A*dx+B*dy,k=i+W*j
       if(z>u[k]){u[k]=z;uf[k]=f.f}
       if(z<d[k]){d[k]=z;df[k]=f.f}
    }
 }
 return {u,d,df,uf}
}
function summarizePatches(mask,kinds,g,A,B,L,R){
 let {W,H,origin,off,step}=g,results=[],seen={},queue=new Int32Array(mask.length)
 let pos=(x,y)=>[origin[0]+(x+off[0]-W/2)*step,origin[1]+(y+off[1]-H/2)*step]
 for(let p=0;p<mask.length;p++){
    let mark=mask[p];if(!mark)continue
    let first=0,last=1,left=W,right=-1,low=H,top=-1,gap=-1,at=p
    queue[0]=p;mask[p]=0
    while(first<last){
       let k=queue[first++],x=k%W,y=(k/W)|0
       if(x<left)left=x;if(x>right)right=x;if(y<low)low=y;if(y>top)top=y
       let delta=isFinite(A[k])&&isFinite(B[k])?Math.abs(A[k]-B[k]):0
       if(delta>gap+1e-9){gap=delta;at=k}
       if(x>0&&mask[k-1]===mark){queue[last++]=k-1;mask[k-1]=0}
       if(x+1<W&&mask[k+1]===mark){queue[last++]=k+1;mask[k+1]=0}
       if(y>0&&mask[k-W]===mark){queue[last++]=k-W;mask[k-W]=0}
       if(y+1<H&&mask[k+W]===mark){queue[last++]=k+W;mask[k+W]=0}
    }
    let key=kinds[mark],group=seen[key]??={parts:0,big:[]}
    group.parts++
    if(group.big.length===3&&group.big[2].cells>=last)continue
    let w={cells:last,m2:+(last*step*step).toFixed(5),extent:[nd(pos(left,low),4),nd(pos(right,top),4)],probe:nd(pos(at%W,Math.floor(at/W)),7),z:[A[at],B[at]].map(q=>isFinite(q)?+q.toFixed(6):null),faces:[L[at],R[at]]}
    group.big.push(w);group.big.sort((a,b)=>b.cells-a.cells);group.big.length=Math.min(group.big.length,3)
 }
 return seen
}
function gridSurvey(ms,grid,full=true){
 const types=['quiet','threshold','elevated','base','lostFoot','newFoot','lostAbove','newAbove']
 let sections=ms.map(m=>topAndBottom(m,grid)),rows=[]
 for(let [i,j]of [[0,1],[1,2]]){
   let a=sections[i],b=sections[j],N=grid.W*grid.H
   let codes=new Uint8Array(N),roof=new Uint8Array(N)
   let counts=Object.fromEntries(types.map(k=>[k,0]))
   let common=0,contactA=0,contactB=0,lowChanges=0,top_gt_1m=0,roof_gt_1m=0,roofRise=0,lowerPeak=0,topPeak=0
   for(let k=0;k<N;k++){
      let x=a.d[k],y=b.d[k],A=a.u[k],B=b.u[k],m=x<=.05,n=y<=.05
      if(m)contactA++
      if(n)contactB++
      if(!isFinite(A)&&!isFinite(B))continue
      if(!isFinite(A))codes[k]=n?5:7
      else if(!isFinite(B))codes[k]=m?4:6
      else{
         common++
         let d=Math.abs(x-y),t=Math.abs(A-B)
         lowerPeak=Math.max(lowerPeak,d);topPeak=Math.max(topPeak,t)
         if(m!==n)lowChanges++
         if(d>.05)codes[k]=m!==n?1:m?3:2
         if(t>1){
            top_gt_1m++
            if(Math.min(A,B)>2){roof_gt_1m++;if(B>A)roofRise++;roof[k]=B>A?2:1}
         }
      }
      counts[types[codes[k]]]++
   }
   assert(common===counts.quiet+counts.threshold+counts.elevated+counts.base)
   let cases=contactB-contactA-counts.newFoot+counts.lostFoot
   assert(Math.abs(cases)<=lowChanges&&(lowChanges+cases)%2===0)
   let cells={...counts,common,contactA,contactB,lowChanges,contactGain:(lowChanges+cases)/2,contactLoss:(lowChanges-cases)/2,lower_gt_5cm:counts.threshold+counts.elevated+counts.base,top_gt_1m,roof_gt_1m,roofRise}
   let m2=Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,+(v*grid.step**2).toFixed(5)]))
   let q={pair:''+i+j,m2}
   if(full)Object.assign(q,{cells,lowerPeak:+lowerPeak.toFixed(6),topPeak:+topPeak.toFixed(6),ground:summarizePatches(codes,types,grid,a.d,b.d,a.df,b.df),roof:summarizePatches(roof,[null,'roofLoss','roofGain'],grid,a.u,b.u,a.uf,b.uf)})
   rows.push(q)
 }
 return rows
}


function recheck67(F,m){
 let V=planes(m),r={faces:V.length,errors:0,geometry:0,uv:0}
 assert(V.length===F.length,'number of triangles '+m.f+' '+V.length+' '+F.length)
 for(let [i,f]of V.entries())for(let j=0;j<3;j++){
    let a=Math.hypot(...sub(f.xyz[j],F[i].xyz[j])),b=Math.hypot(...sub(f.uv[j],F[i].uv[j]))
    r.geometry=Math.max(r.geometry,a);r.uv=Math.max(r.uv,b)
    if(a>1e-6||b>1e-7)r.errors++
 }
 assert(r.errors===0,'surface drift '+m.f)
 return r
}
function compactContact67(m){
 let {examples,...stats}=contact11(m)
 return {...stats,examples:examples.slice(0,4)}
}
function windows67(m,w,trial,t){
 let C=segments52(m,w),p=paneCheck9(m,w,9,!trial)
 return {t,trial,uv:aq72(w),coincident:compactContact67(w),glass_intersections:paneMeets14(w).length,opaque_vertical_pairs:cross37(m,w).length,
   any_orientation:C.length,pair_type:Object.fromEntries(['side','slope','flat'].map(k=>[k,C.filter(p=>p.type===k).length])),p}
}

function patchGroups12(m,target){
 let fs=planes(m),used=new Map,mp=new Map
 let key=f=>{
   let l=f.xyz.map((p,i)=>Math.hypot(...sub(p,f.xyz[(i+1)%3]))),j=l.indexOf(Math.max(...l))
   let x=f.xyz[j].join(','),y=f.xyz[(j+1)%3].join(',')
   return [j,x+'_'+y,y+'_'+x]
 }
 for(let f of fs) {
   let [i,k]=key(f)
   if(!mp.has(k))mp.set(k,[])
   mp.get(k).push([i,f])
 }
 const orient=f=>{let u=f.n.map(Math.abs),i=u.indexOf(Math.max(...u)),a=(i+1)%3,b=(i+2)%3;return {i,a,b,sg:Math.sign(f.n[i])}}
 for(let ix of target){
   if(used.has(ix))continue
   let f=fs[ix],{i,a,b,sg}=orient(f),[j,k,q]=key(f)
   let pair=null,ray=0
   function corner(g,l){return {p:g.xyz[l%3],uv:g.uv[l%3]}}
   for(let [r,g]of mp.get(q)||[]){
     if(used.has(g.f)||dot(g.n,f.n)<.999999999||Math.abs(dot(f.n,g.xyz[(r+2)%3])-f.w)>.00001)continue
     let A=corner(f,j),B=corner(f,j+1),C=corner(f,j+2),D=corner(g,r+2)
     if(Math.hypot(...sub(add(C.p,D.p),add(A.p,B.p)))>.00002||
      Math.hypot(...sub(A.uv,corner(g,r+1).uv))>1.e-6||Math.hypot(...sub(B.uv,corner(g,r).uv))>1.e-6||
      Math.hypot(...sub(add(C.uv,D.uv),add(A.uv,B.uv)))>.00001)continue
     pair={f,other:g,points:[A,D,B,C],a,b,i,sg,area:f.area+g.area,hit:new Set,sign:Math.sign(ar(f.uv)),ix}
     break
   }
   let o=pair||{f,points:[0,1,2].map(j=>corner(f,j)),a,b,i,sg,area:f.area,hit:new Set,sign:Math.sign(ar(f.uv)),ix}
   used.set(f.f,o)
   if(pair)used.set(pair.other.f,o)
 }
 return used
}
function reduce12(m,remove,prec=.000004){
 let C=contact11(m).examples.filter(([i,j,s])=>s==='same'&&!remove.has(i)&&!remove.has(j))
 let wanted=new Set(C.flatMap(q=>q.slice(0,2))),G=patchGroups12(m,wanted)
 let parts=[...new Set(G.values())]
 for(let [i,j] of C){
    let a=G.get(i),b=G.get(j)
    if(a===b)continue
    if(a.area>b.area||a.area===b.area&&a.ix<b.ix)b.hit.add(a);else a.hit.add(b)
 }
 let rep=new Map(),tally={pairs:C.length,polygons:parts.length,duos:parts.filter(a=>a.other).length,originals:0,after:0,removed_m2:0,rescue:0,rescueArea:0,maxU:0,tiny:0}
 for(let w of parts){
   if(!w.hit.size)continue
   let {a,b,i,sg,points}=w
   let area=P=>P.slice(2).reduce((v,p,j)=>v+Math.hypot(...cross(sub(P[j+1].p,P[0].p),sub(p.p,P[0].p)))/2,0)
   function cut(P,u,v){
      let x=u.p,y=v.p,da=y[a]-x[a],db=y[b]-x[b],s=sg/Math.hypot(da,db)
      const d=p=>((p[b]-x[b])*da-(p[a]-x[a])*db)*s
      let left=[],right=[],D=P.map(q=>d(q.p)).map(r=>Math.abs(r)<prec?0:r)
      if(D.every(x=>x>=0))return [P,[]]
      if(D.every(x=>x<=0))return [[],P]
      for(let j=0;j<P.length;j++){
        let r=(j+1)%P.length,A=P[j],B=P[r]
        if(D[j]<=0)right.push(A)
        if(D[j]>=0)left.push(A)
        if(D[j]*D[r]>=0)continue
        let t=D[j]/(D[j]-D[r])
        let q={p:plus(A.p,sub(B.p,A.p),t),uv:plus(A.uv,sub(B.uv,A.uv),t)}
        left.push(q);right.push(q)
      }
      return [left,right]
   }
   function minus(P,Q){
      let R=P,off=[]
      for(let j=0;j<Q.length;j++){
         let [inside,outside]=cut(R,Q[j],Q[(j+1)%Q.length])
         if(inside.length<3)return [P]
         R=inside
         if(outside.length>2)off.push(outside)
      }
      if(area(R)<1.e-11)return [P]
      return off
   }
   let work=[points]
   for(let q of w.hit)work=work.flatMap(P=>minus(P,q.points))
   let next=[]
   for(let P of work){
     let L=area(P)
     if(L<1.0e-9){tally.tiny+=L;continue}
     let T=tri8(P,w.f.n,w.sign,'trim')
     if(!T){T=adjust93(P,w.f.n,w.sign,'trim');if(T){tally.rescue++;tally.rescueArea+=L;tally.maxU=Math.max(tally.maxU,T.delta)}}
     if(!T){
        let base=P.reduce((s,q)=>add(s,q.uv),[0,0]).map(v=>v/P.length)
        let offset=[0,0]
        outer:for(let k of [1,2,3,4,6,8,15])for(let d of [0,-1,1,-2,2])for(let e of [0,-1,1,-2,2]){
          let f=[d/8192,e/8192],v=P.map(q=>({p:q.p,uv:add(plus(base,sub(q.uv,base),k),f)}))
          if(v.some(q=>q.uv.some(x=>x<0||x>1)))continue
          T=tri8(v,w.f.n,w.sign,'trim')
          if(T){tally.maxU=Math.max(tally.maxU,...v.map((q,j)=>Math.hypot(...sub(q.uv,P[j].uv))));break outer}
        }
        tally.rescue++;tally.rescueArea+=L
        if(!T&&L<=.0000001){tally.tiny+=L;continue}if(!T)throw Error('trim '+w.ix+' '+JSON.stringify([L,P]))
     }
     next.push(...T.out)
   }
   tally.originals+=w.other?2:1;tally.after+=next.length
   tally.removed_m2+=w.area-work.reduce((a,P)=>a+area(P),0)
   rep.set(w.f.f,next)
   if(w.other)rep.set(w.other.f,[])
 }
 return {rep,tally}
}
function adjust93(P,n,sign,tag='cut'){
 const N=P.length
 const variants=P.map(({uv,p})=>{
   let var1=u=>{
     let h=Math.f16round(u),t=Math.max(2**-24,2**(Math.floor(Math.log2(Math.max(1e-10,Math.abs(h))))-10))
     let a=Math.f16round(h-t*.6),b=Math.f16round(h+t*.6)
     let choices=[u,(a+h)/2-t*.035,(b+h)/2+t*.035]
     return choices.map(Math.fround).filter(v=>v>0&&v<1)
   }
   let pset=var1(uv[0]).flatMap(x=>var1(uv[1]).map(y=>({p,uv:[x,y],cost:(x-uv[0])**2+(y-uv[1])**2,h:[Math.f16round(x),Math.f16round(y)]})))
   return pset.sort((a,b)=>a.cost-b.cost)
 })
 let best=Infinity,result=null
 const good=(a,b,c)=>ar([a.uv,b.uv,c.uv])*sign>2.1e-9&&ar([a.h,b.h,c.h])*sign>2.1e-9
 for(let offset=0;offset<N;offset++){
   let A=variants.slice(offset).concat(variants.slice(0,offset))
   for(let v of A[0]){
      if(v.cost>=best)continue
      let prev=A[1].map(o=>({q:[v,o],cost:v.cost+o.cost}))
      for(let i=2;i<N;i++){
         let next=[]
         for(let q of A[i]){
            let win=null,price=best
            for(let p of prev)if(p.cost+q.cost<price&&good(v,p.q.at(-1),q)){price=p.cost+q.cost;win=p.q}
            if(win)next.push({q:[...win,q],cost:price})
         }
         prev=next
      }
      for(let {q,cost}of prev)if(cost<best){
         let m=tri8(q,n,sign,tag)
         if(m){result=m;best=cost}
      }
   }
 }
 return result&&{...result,delta:Math.sqrt(best)}
}
function scrub94(src){
 let out=src,passes=[]
 for(let tol of [.000004,.000000001]){
   let q=surfaces15(out),clip=reduce12(q,new Set,tol)
   if(!clip.tally.pairs)break
   let orig=out
   out=orig.flatMap((f,i)=>clip.rep.get(i)?.map(v=>({...v,origin_index:f.origin_index}))||[f])
   passes.push(clip.tally)
 }
 return {out,passes}
}
function float94(m){
 let bad=[],nr=0,uv=0,zero=0,thin=0,dp=1,amin=Infinity
 for(let f of planes(m)){
    let [a,b,c]=f.xyz.map(p=>p.map(Math.fround)),q=cross(sub(b,a),sub(c,a)),t=Math.hypot(...q)*.5
    let k=t?dot(f.n,unit(q)):-1,h=ar(f.uv.map(t=>t.map(Math.fround)))
    if(t<1e-10)zero++
    if(k<.999)nr++
    if(t<1.e-7)thin++
    if(Math.abs(h)<1e-12)uv++
    amin=Math.min(amin,t);dp=Math.min(dp,k)
    if((k<.999||t<1.e-8||Math.abs(h)<1e-12)&&bad.length<6)bad.push([f.f,t,k,nd(f.xyz.flat(),8)])
 }
 return {nr,uv,zero,thin,dp,amin,bad}
}
function orient98(a,b,c){
 return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
}
function hull98(P){
 let K=[...new Map(P.map(x=>[nd(x,5).join(','),x])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 function side(k){
   let q=[]
   for(let p of k){while(q.length>1&&orient98(q.at(-2),q.at(-1),p)<=1e-7)q.pop();q.push(p)}
   return q.slice(0,-1)
 }
 return side(K).concat(side(K.reverse()))
}
function region98(P,evalBound){
 let R=[]
 for(let i=0;i<P.length;i++){
   let p=P[i],q=P[(i+1)%P.length],a=evalBound(p),b=evalBound(q)
   if(Math.abs(a)<1e-6)a=0
   if(Math.abs(b)<1e-6)b=0
   if(a>=0)R.push(p)
   if(a*b<0)R.push(plus(p,sub(q,p),a/(a-b)))
 }
 return R
}
function planeTri98(P,Q,H){
 const count=P.length,K=Q.map(p=>p.map(Math.f16round))
 const cost=(i,j,k)=>{
    let u=orient98(P[i],P[j],P[k]),v=orient98(Q[i],Q[j],Q[k]),w=orient98(K[i],K[j],K[k])
    if(Math.min(u,v,w)<=1e-11)return 0
    return Math.min(u,1e-2)*Math.min(w/v,v/w,1)
 }
 let scores=Array.from({length:count},()=>[]),tri=[]
 for(let i=0;i<count-1;i++)scores[i][i+1]={q:1,at:-1}
 for(let span=2;span<count;span++)for(let i=0;i+span<count;i++){
    let j=i+span,Z=scores[i][j]={q:0,at:-1}
    for(let k=i+1;k<j;k++){
       let r=Math.min(scores[i][k].q,scores[k][j].q,cost(i,k,j))
       if(r>Z.q){Z.q=r;Z.at=k}
    }
 }
 function partition(i,j){
   if(j-i<2)return
   let k=scores[i][j].at;assert(k>=0,'UV tessellation '+H+' '+i+' '+j)
   tri.push([i,k,j]);partition(i,k);partition(k,j)
 }
 partition(0,count-1)
 return tri
}

function adjust98(list){
 let changes=[]
 for(let [i,f]of list.entries()){
    let a=ar(f.uv),h=ar(f.uv.map(x=>x.map(Math.f16round)))
    if(a*h>0&&Math.abs(h)>2.1e-9&&Math.abs(a)>2.1e-9)continue
    let n=unit(cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0])))
    let T=adjust93(f.xyz.map((p,j)=>({p,uv:f.uv[j]})),n,Math.sign(a),'patch')
    assert(T,'cannot adjust '+i+' '+JSON.stringify({a,h,uv:f.uv}))
    let u=T.out[0],uv=f.xyz.map(p=>u.uv[u.xyz.indexOf(p)])
    let delta=Math.max(...f.uv.map((p,j)=>Math.hypot(...sub(p,uv[j]))))
    list[i]={...f,uv,orig:undefined};changes.push({index:i,was:f.origin_index,delta})
 }
 return changes
}

function mip109(tex,k){
 if(k===1)return tex
 let {W,H,c,colors}=tex,d=new Uint8ClampedArray(colors.length/(k*k))
 for(let y=0;y<H;y+=k)for(let x=0;x<W;x+=k){
   let i=c*(x/k+y/k*(W/k))
   for(let j=0;j<c;j++){
     let q=0
     for(let dx=0;dx<k;dx++)for(let dy=0;dy<k;dy++)q+=colors[(x+dx+(y+dy)*W)*c+j]
     d[i+j]=q/(k*k)
   }
 }
 return {colors:d,W:W/k,H:H/k,c}
}
function filter109(tex){
 return (f,a,b)=>{let x=f.uv[0],y=f.uv[1],z=f.uv[2];return sample52(tex,x[0]*(1-a-b)+y[0]*a+z[0]*b,x[1]*(1-a-b)+y[1]*a+z[1]*b,3)>127.5}
}
function win109(m,w,t){
 let B=scene32(m),test=t?filter109(t):null,n=0,visible=0,over=0,back=0,clear=0,fractions=[],D=[]
 for(let g of groupFaces(w)){
    let count=0,k=0
    for(let f of g.arr)for(let i=0;i<18;i++)for(let j=0;j<18-i;j++){
       let a=(i+.231)/18,b=(j+.416)/18
       let p=rayBlend32(f.xyz,b,1-a-b)
       let d=B.intersect(p,mul(f.n,-1),.202,test).d,h=B.intersect(p,f.n,.395,test).i<0
       if(d>.0009&&d<=.201){back++;if(d<.051)clear++}
       else if(h)over++
       n++;count++;D.push(d)
       if(h){visible++;k++}
    }
    fractions.push(k/count)
 }
 return {panes:fractions.length,n,visible,over,back,clear,min:Math.min(...fractions),hidden:fractions.filter(x=>!x).length,depth_m:quant(D,[0,.5,.95,1],7)}
}

function equad111(out,P,n,uv,section){
 let good=dot(cross(sub(P[1],P[0]),sub(P[2],P[0])),n)>0
 for(let i=1;i<P.length-1;i++){
    let S=good?[0,i,i+1]:[0,i+1,i]
    out.push({xyz:S.map(j=>P[j]),uv:S.map(j=>uv[j]),section})
 }
}
function ebridge111(out){
 for(let sign of [-1,1]){
    let front=sign<0?-9.55:-4.95,rear=front-sign*.428
    const n=[0,sign,0],a=[[-24.85,4.2],[-20.85,4.2],[-20.85,6],[-24.85,6]],b=[[-24,4.55],[-21.7,4.55],[-21.7,5.55],[-24,5.55]]
    const ndx=[0,1,2,3],offset=[.001,.001],UV=([x,z])=>[.001+.06225*(sign<0?(x+24.85):(-20.85-x)),.001+.06225*(z-4.2)]
    for(let j of ndx){
       let k=(j+1)%4,P=[a[j],a[k],b[k],b[j]]
       equad111(out,P.map(([x,z])=>[x,front,z]),n,P.map(UV),'west')
       let [x,z]=b[j],[X,Z]=b[k],M=[z-Z,0,X-x],d=Math.hypot(...M)*.06225,h=.428*.06225
       let Q=[[x,front,z],[X,front,Z],[X,rear,Z],[x,rear,z]]
       equad111(out,Q,M,[[0,0],[d,0],[d,h],[0,h]].map(p=>plus(p,offset,1)),'west')
    }
 }
}
function eCovered111(G,skip){
 let M=new Map,boxes=[],d=2
 for(let g of G){
   if(g.arr.length!==12||g.first===skip||g.arr.some(f=>Math.max(...f.n.map(Math.abs))<.9999999))continue
   let [a,b]=bbox(g)
   if(!g.arr.every(f=>f.xyz.every(p=>p.every((x,i)=>Math.min(Math.abs(a[i]-x),Math.abs(b[i]-x))<.00004))))continue
   let vol=g.arr.reduce((s,f)=>s+dot(sub(f.xyz[0],a),f.n)*f.area/3,0)
   if(Math.abs(vol/(b[0]-a[0])/(b[1]-a[1])/(b[2]-a[2])-1)>.0009)continue
   for(let i=Math.floor(a[0]/d);i<=Math.floor(b[0]/d);i++)for(let j=Math.floor(a[1]/d);j<=Math.floor(b[1]/d);j++){
     let k=i*1000+j
     if(!M.has(k))M.set(k,[])
     M.get(k).push([a,b,g.first])
   }
   boxes.push(g.first)
 }
 return (f,g)=>{
    let [x,y]=f.xyz[0],L=M.get(Math.floor(x/d)*1000+Math.floor(y/d))
    if(!L)return false
    for(let [a,b,i]of L){
      if(i===g)continue
      if(f.xyz.every(p=>p.every((q,j)=>q>=a[j]+.00005&&q<=b[j]-.00005)))return true
      if(f.xyz.every(p=>p.every((q,j)=>q>=a[j]-.000014&&q<=b[j]+.000014))&&f.xyz.every(p=>p.every((q,j)=>q+f.n[j]*.0002>=a[j]-.000012&&q+f.n[j]*.0002<=b[j]+.000012))&&
      f.xyz.some(p=>p.every((q,j)=>q+f.n[j]*.0002>a[j]+.00002&&q+f.n[j]*.0002<b[j]-.00002)))return true
    }
    return false
 }
}
function outside111(m,w,angles){
 let F=planes(m),W=planes(w),G=groupFaces(w),of=W.map((v,i)=>G.find(g=>g.arr.includes(v))?.first)
 let R={};for(let g of G)R[g.first]={hits:0,seen:0,angles:0,best:[0],xu:Infinity,xv:-Infinity,zu:Infinity,zv:-Infinity}
 for(let a of angles){
    let cam=camera34(a),r=screen52(m,cam,{front:true}),z=screen52(w,cam,{front:true}),count={}
    for(let i=0;i<r.depth.length;i++){
      if(z.ids[i]<0)continue
      let id=of[z.ids[i]],q=R[id];q.hits++
      if(z.depth[i]<r.depth[i]+.0001)continue
      let p=plus(plus(plus(cam.origin,cam.x,((i%cam.W+.421)/cam.W-.5)*cam.w),cam.y,((Math.floor(i/cam.W)+.637)/cam.H-.5)*cam.h),cam.view,z.depth[i])
      let x=Math.abs(W[z.ids[i]].n[0])>.95?p[1]:p[0]
      q.xu=Math.min(q.xu,x);q.xv=Math.max(q.xv,x);q.zu=Math.min(q.zu,p[2]);q.zv=Math.max(q.zv,p[2])
      q.seen++;count[id]=(count[id]||0)+1
    }
    for(let [id,t]of Object.entries(count)){
       let q=R[id];q.angles++
       if(t>q.best[0])q.best=[t,cam.az,cam.el]
    }
 }
 for(let v of Object.values(R))if(!v.seen){v.xu=v.xv=v.zu=v.zv=null}
 return R
}
function round111(){
 return [0,12,25,40,58,74].flatMap(el=>Array.from({length:16},(_,j)=>({az:j*22.5,el,w:75,origin:[0,0,12],W:446,H:337})))
}
function exterior111(M,R,L,config){
 let {origin,w,W,H,rings}=config,lists=[],sum=[],changed={}
 const cams=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,w,W,H,origin})))
 const nearIndex=0
 function report(m,s,cam,j){
    let test=m.mask?(u,v)=>m.mask.masked(u,v):null
    let body=screen52(m,cam,{front:true,cut:test}),windows=screen52(s,cam,{front:true})
    let k=sum[j]??={probes:0,culledDepthLoss:0,culledMissing:0,occluded:0,peak:0,first:[]}
    let two=screen52(m,cam,{cut:test})
    for(let i=0;i<body.depth.length;i++){
       let d=two.depth[i]-body.depth[i]
       if(two.ids[i]>=0)k.probes++
       if(!(d>.002))continue
       if(body.ids[i]<0)k.culledMissing++
       else{k.culledDepthLoss++;k.peak=Math.max(k.peak,d)}
       if(k.first.length<4)k.first.push([two.ids[i],body.ids[i],cam.az,cam.el,Number.isFinite(d)?+d.toFixed(5):'miss'])
    }
    return {body,windows}
 }
 for(let [idx,c] of cams.entries()){
    let cam=camera34(c),A=[]
    for(let j=0;j<M.length;j++){
       if(idx%2&&L[j]==='near')continue
       A[j]=report(M[j],R[j],cam,j)
    }
    let row={cam:c}
    for(let [j,k]of [[0,1],[2,3],[4,5],[0,2],[1,3],[2,4],[3,5],[3,4]]){
       if(!A[j]||!A[k])continue
       const id=''+j+k,v=A[j].body,g=A[k].body
       row[id]={body:screen35(A[j],A[k],false),window:screen35(A[j],A[k],true)}
       if(j%2||k!==j+1)continue
       let info=changed[id]??={disappeared:0,retreated:0,advanced:0,opened:0,peak:0,first:[]}
       for(let i=0;i<v.depth.length;i++){
          let delta=v.depth[i]-g.depth[i]
          if(v.ids[i]<0&&g.ids[i]>=0)info.opened++
          else if(delta>.002){
             if(g.ids[i]<0)info.disappeared++
             else{info.retreated++;info.peak=Math.max(info.peak,delta)}
             if(info.first.length<9)info.first.push([v.ids[i],g.ids[i],cam.az,cam.el,Number.isFinite(delta)?+delta.toFixed(5):'miss'])
          }else if(delta<-.002)info.advanced++
       }
    }
    lists.push(row)
 }
 let stats={}
 for(let id of Object.keys(lists[0]))if(id!=='cam'){
    let records=lists.filter(v=>v[id])
    stats[id]={n:records.length}
    for(let tag of ['body','window']){
       let row=records.map(v=>v[id][tag])
       stats[id][tag]={iou:p35(row.map(r=>r.iou).filter(x=>x!=null)),gt_1m:row.reduce((s,r)=>s+r.gt_1m,0),meanError:p35(row.map(r=>r.mean_abs_m).filter(x=>x!=null))}
    }
 }
 return {stats,sum,changed,lists}
}
function fastViews111(m,config,want){
 const N=planes(m).length,X=new Float64Array(9*N)
 for(let f of planes(m))for(let j=0;j<3;j++){
   let p=f.xyz[j],o=f.f*9+3*j
   X[o]=p[0];X[o+1]=p[1];X[o+2]=p[2]
 }
 let back=0,missing=0,probes=0,ang=[],issues={},B=0
 for(let c of config){
   let cam=camera34(c),{origin,view,W,H,w,h,x,y}=cam
   let HN=H*W,F=new Float64Array(HN).fill(-1e6),R=new Float64Array(HN).fill(-1e6),front=new Int32Array(HN).fill(-1),rev=new Int32Array(HN).fill(-1)
   let C0=x[0]*W/w,C1=x[1]*W/w,C2=x[2]*W/w,C3=W/2-.421-dot(x,origin)*W/w
   let Q0=y[0]*H/h,Q1=y[1]*H/h,Q2=y[2]*H/h,Q3=H/2-.637-dot(y,origin)*H/h
   let J0=view[0],J1=view[1],J2=view[2],J3=dot(view,origin)
   for(let t=0,i=0;t<N;t++,i+=9){
     let a=X[i],b=X[i+1],d=X[i+2],x0=a*C0+b*C1+d*C2+C3,y0=a*Q0+b*Q1+d*Q2+Q3
     let u=X[i+3]-a,v=X[i+4]-b,e=X[i+5]-d,l=X[i+6]-a,k=X[i+7]-b,r=X[i+8]-d
     let ax=u*C0+v*C1+e*C2,ay=u*Q0+v*Q1+e*Q2,bx=l*C0+k*C1+r*C2,by=l*Q0+k*Q1+r*Q2,D=ax*by-bx*ay
     if(Math.abs(D)<1.e-10)continue
     let xs=Math.max(0,Math.ceil(x0+Math.min(0,ax,bx)-1.e-7)),xe=Math.min(W-1,Math.floor(x0+Math.max(0,ax,bx)+1.e-7))
     if(xs>xe)continue
     let ys=Math.max(0,Math.ceil(y0+Math.min(0,ay,by)-1.e-7)),ye=Math.min(H-1,Math.floor(y0+Math.max(0,ay,by)+1.e-7))
     if(ys>ye)continue
     let z0=a*J0+b*J1+d*J2-J3,az=u*J0+v*J1+e*J2,bz=l*J0+k*J1+r*J2
     let ids=D>0?front:rev,A=D>0?F:R
     for(let row=ys;row<=ye;row++)for(let col=xs;col<=xe;col++){
        let g=((col-x0)*by-(row-y0)*bx)/D,j=(ax*(row-y0)-ay*(col-x0))/D
        if(g< -1.e-8||j< -1.e-8||g+j>1.00000001)continue
        let z=z0+g*az+j*bz,at=row*W+col
        if(z>A[at]){A[at]=z;ids[at]=t}
     }
   }
   let k=0,miss=0
   for(let i=0;i<HN;i++){
     if(F[i]<-1.e5&&R[i]<-1.e5)continue
     probes++
     if(R[i]<F[i]+.0003)continue
     k++;let id=rev[i],drop=front[i]===-1
     if(drop)miss++
     let q=issues[id]??={n:0,lost:0,max:0,example:[]}
     q.n++
     if(drop)q.lost++
     else q.max=Math.max(q.max,R[i]-F[i])
     if(!q.example.length){
       let p=plus(plus(plus(cam.origin,cam.x,((i%W+.421)/W-.5)*w),cam.y,((Math.floor(i/W)+.637)/H-.5)*h),cam.view,R[i])
       q.example=[cam.az,cam.el,nd(p,5),front[i]]
     }
   }
   back+=k;missing+=miss
   ang.push([c.az,c.el,k,miss])
 }
 let sorted=Object.entries(issues).sort((a,b)=>b[1].n-a[1].n)
 return {views:config.length,back,missing,probes,ang,cases:sorted.length,top:sorted.slice(0,want||10)}
}
function sweep111(n=24,zs=[0,10,23,36,50,67,84],width=72,origin=[0,0,12],W=558,H=468){
 return zs.flatMap(el=>Array.from({length:n},(_,i)=>({az:i*360/n,el,w:width,origin,W,H})))
}
function eLocal111(n=12){
 let A=[]
 for(let x of [-14.85,-1.85,16.15])for(let az of [39,75,100,114,135,168,201,232,252,272,304,328])for(let el of [4,18,36,54,72]){
    A.push({az,el,w:14,W:390,H:390,origin:[x,-14,19]})
 }
 return A
}
function clEffect118(m,test,w,proposed,p,sweep){
 let out={},hidden=0,retained=0,visible=0,blocked=0,moved=0,newly=0,f0=[],f1=[]
 for(let g of groupFaces(w)){
    out[g.first]={visible:0,lost:0,newly:0,max:0,where:null}
    for(let f of g.arr)f0[f.f]=g.first
 }
 for(let row of p.info)for(let i=row.start;i<row.start+row.faces;i++)f1[i]=row.id
 for(let c of sweep){
    let cam=camera34(c),s=screen52(m,cam,{front:true}),t=screen52(test,cam,{front:true}),a=screen52(w,cam,{front:true}),b=screen52(proposed,cam,{front:true}),V={}
    for(let i=0;i<a.ids.length;i++){
       let ia=a.ids[i],ib=b.ids[i],A=ia>=0&&a.depth[i]>=s.depth[i]+.0001,B=ib>=0&&b.depth[i]>=t.depth[i]+.0001
       if(A){
          let k=f0[ia],v=out[k]
          visible++;v.visible++
          if(!B||f1[ib]!==k){
             v.lost++;V[k]=(V[k]||0)+1
             if(B)moved++
             else blocked++
          }else retained++
       }
       if(B&&(!A||f0[ia]!==f1[ib])){out[f1[ib]].newly++;newly++}
    }
    for(let [k,n]of Object.entries(V))if(n>out[k].max){out[k].max=n;out[k].where=[c.az,c.el]}
 }
 return {visible,retained,blocked,moved,newly,results:out}
}
function edge111(m){
 let E=new Map()
 for(let f of planes(m))for(let i=0;i<3;i++){
   let a=f.v[i],b=f.v[(i+1)%3],id=Math.min(a,b)*1e6+Math.max(a,b);if(!E.has(id))E.set(id,[])
   E.get(id).push([a<b?1:-1,f.f])
 }
 return [...E.values()].filter(h=>h.length===2&&h[0][0]===h[1][0]).map(q=>q.map(([z,i])=>[i,nd(planes(m)[i].xyz.flat(),4),nd(planes(m)[i].n,3)]))
}
function eCheck111(m,w){
 const p=win109(m,w,null),c=segments52(m,w),r=paneMeets14(w)
 return {p,contacts:compactContact67(m),windowUV:aq72(w),contactsWin:compactContact67(w),crossings:c.length,glass:r.length}
}

function standardTail(d,doc){
 let end=doc.nodes.at(-1).end,at=end+(doc.version>=7500?25:13),base=at+20,pad=16-base%16
 assert(d.length===base+pad+140&&u32(d,d.length-140)===doc.version,'FBX padding')
 assert(d.subarray(end,at).every(x=>x===0)&&d[at]===250&&d[at+1]===188&&d[at+15]===126)
 assert(d.subarray(at+16,d.length-140).every(x=>x===0),'footer fill')
 return pad
}

const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0))
const w32=(a,i,x)=>{a[i]=x;a[i+1]=x>>>8;a[i+2]=x>>>16;a[i+3]=x>>>24},w16=(a,i,x)=>{a[i]=x;a[i+1]=x>>>8}
const be32=(a,i,x)=>{a[i]=x>>>24;a[i+1]=x>>>16;a[i+2]=x>>>8;a[i+3]=x}

const zwrite=(d,level=9)=>new Uint8Array(deflateSync(d,{level}))
function rebuild5(d,doc,update,level=9){
 const wide=doc.version===7500,nt=wide?25:13,sz=wide?8:4,A=[d.subarray(0,27)];let off=27
 function add(b){A.push(b);off+=b.length}
 function walk(g){
    const i=g.begin,a=d.slice(i,i+nt+d[i+nt-1]),p0=i+a.length,p1=p0+u32(d,i+sz*2)
    add(a)
    let edit=update(g)
    if(edit==null)add(d.subarray(p0,p1))
    else if(edit instanceof Uint8Array){add(edit);w32(a,sz*2,edit.length)}
    else{
       assert(g.props.length===1&&edit.BYTES_PER_ELEMENT&&(edit instanceof Float64Array&&d[p0]===100||edit instanceof Int32Array&&d[p0]===105||edit instanceof Float32Array&&d[p0]===102),'type '+g.name)
       let raw=new Uint8Array(edit.buffer,edit.byteOffset,edit.byteLength),B=d.slice(p0,p0+13),encode=raw.length>128
       let u=encode?zwrite(raw,level):raw;w32(B,1,edit.length);w32(B,5,+encode);w32(B,9,u.length)
       add(B);add(u);w32(a,sz*2,13+u.length)
    }
    for(let h of g.nodes)walk(h)
    let end=g.nodes.length?g.nodes.at(-1).end:p1
    assert(g.end===end||g.end===end+nt,'node tail '+g.name)
    add(d.subarray(end,g.end));w32(a,0,off)
 }
 for(let g of doc.nodes)walk(g)
 let E=doc.nodes.at(-1).end
 add(d.subarray(E,E+nt+20))
 let pad=16-off%16
 add(new Uint8Array(pad));add(d.subarray(d.length-140))
 return link32(A)
}

// Preserve the original FBX object, connections, axes and images. Replace only mesh arrays.
function writeMesh(src,list){
 const g=src.g,doc=src.doc,tangent=val(g,"LayerElementTangent/Tangents"),binormal=val(g,"LayerElementBinormal/Binormals")
 const m=list.length*3
 const T=new Int32Array(m),N=new Int32Array(m),U=new Int32Array(m)
 const tangents=tangent?new Float64Array(m*3):null,bitangents=tangent?new Float64Array(m*3):null
 const positions=[],normals=[],uv=[],pids=new Map,nids=new Map,uids=new Map,edges=new Map
 const idx=(map,A,key,v)=>{let id=map.get(key);if(id===undefined){id=map.size;map.set(key,id);for(let a of v){assert(Number.isFinite(a));A.push(a)}}return id}
 function local(p){let a=src.axis,u=[0,0,0];for(let i=0;i<3;i++)u[a.p[i]]=p[i]*a.sign[i];return u}
 function key(v){return v.join(',')}
 function tangentPair(n,e1,e2,delta1,delta2){
   const det=delta1[0]*delta2[1]-delta1[1]*delta2[0]
   assert(Math.abs(det)>1.e-13,'zero UV area')
   let tangent=mul(sub(mul(e1,delta2[1]),mul(e2,delta1[1])),1/det)
   let tx=unit(plus(tangent,n,-dot(tangent,n)))
   return [local(tx),local(mul(cross(n,tx),Math.sign(det)))]
 }
 for(let i=0;i<list.length;i++){
    let f=list[i],A=f.xyz,B=f.uv,P=3*i
    let e1=sub(A[1],A[0]),e2=sub(A[2],A[0]),normal=unit(cross(e1,e2))
    let d1=sub(B[1],B[0]),d2=sub(B[2],B[0])
    for(let j=0;j<3;j++){
       let k=P+j,p=A[j],n=f.nrm?f.nrm[j]:normal
       let v=f.v&&Number.isSafeInteger(f.v[j])?'s'+f.v[j]:'c'+(f.section??'all')
       let u=B[j],ns=local(n)
       T[k]=idx(pids,positions,v+'/'+key(p),local(p))
       N[k]=idx(nids,normals,key(ns),ns)
       U[k]=idx(uids,uv,key(u),u)
       if(tangent){
          if(f.orig!=null&&f.nrm){
             tangents.set(idx3(tangent,3*f.orig+j),k*3)
             bitangents.set(idx3(binormal,3*f.orig+j),k*3)
          }else{
             let [tx,ty]=tangentPair(n,e1,e2,d1,d2)
             tangents.set(tx,k*3);bitangents.set(ty,k*3)
          }
       }
    }
    for(let j=0;j<3;j++){
       let a=T[P+j],b=T[P+(j+1)%3],v=Math.min(a,b)*m+Math.max(a,b)
       assert(a!==b,'zero edge')
       if(!edges.has(v))edges.set(v,P+j)
    }
    T[P+2]=~T[P+2]
 }
 let vars=new Map
 const set=(path,q)=>{let h=node(g,path);assert(h&&h.props.length===1,'missing array '+path);vars.set(h,q)}
 set("Vertices",Float64Array.from(positions));set("PolygonVertexIndex",T);set("Edges",Int32Array.from(edges.values()))
 set("LayerElementNormal/Normals",Float64Array.from(normals));set("LayerElementNormal/NormalsIndex",N)
 set("LayerElementUV/UV",Float64Array.from(uv));set("LayerElementUV/UVIndex",U)
 if(tangent){set("LayerElementTangent/Tangents",tangents);set("LayerElementBinormal/Binormals",bitangents)}
 let material=val(g,"LayerElementMaterial/Materials")
 if(material&&material.length>1){
    assert(material.every(v=>v===material[0]),'multiple materials')
    set("LayerElementMaterial/Materials",new Int32Array(list.length).fill(material[0]))
 }
 const bytes=rebuild5(src.bytes,doc,n=>vars.get(n)),sha=shaFile(bytes)
 let arrays=readMesh(bytes)
 assert(arrays.length===1&&arrays[0].doc.version===doc.version)
 let ref={...src.ref,bounds:limits(positions).map((p,i)=>p),bytes:bytes.length,sha,triangles:list.length}
 const L=ref.bounds
 ref.bounds=[0,1].map(i=>src.axis.p.map((j,k)=>L[src.axis.sign[k]>0?i:1-i][j]*src.axis.sign[k]))
 let r=oriented33({...arrays[0],f:src.f,ref,bytes,sha})
 standardTail(bytes,r.doc)
 check35(r.axis.tr,src.axis.tr,'axis')
 check35(images34(r),src.ref.images,'images')
 recheck67(list,r)
 return r
}

function pngChunk(name,b){
 let a=new Uint8Array(12+b.length);a.set(ascii(name),4);a.set(b,8);be32(a,0,b.length);be32(a,b.length+8,crc32(a.subarray(4,b.length+8)));return a
}
function pngBytes5(W,H,colors,c){
 const pitch=W*c,raw=new Uint8Array(H*(pitch+1)),rows=Array.from({length:5},()=>new Uint8Array(pitch))
 const score=n=>n>127?256-n:n
 for(let i=0;i<H;i++){
    let scores=[0,0,0,0,0]
    for(let k=0;k<pitch;k++){
       const g=i*pitch+k,a=k<c?0:colors[g-c],b=i?colors[g-pitch]:0,d=k>=c&&i?colors[g-pitch-c]:0,v=colors[g],px=Math.abs(b-d),py=Math.abs(a-d),pz=Math.abs(a+b-2*d)
       scores[0]+=score(rows[0][k]=v)
       scores[1]+=score(rows[1][k]=(v-a)&255)
       scores[2]+=score(rows[2][k]=(v-b)&255)
       scores[3]+=score(rows[3][k]=(v-((a+b)>>>1))&255)
       scores[4]+=score(rows[4][k]=(v-(px<=py&&px<=pz?a:py<=pz?b:d))&255)
    }
    let best=0
    for(let t of [2,1,3,4])if(scores[t]<scores[best])best=t
    raw[i*(pitch+1)]=best;raw.set(rows[best],i*(pitch+1)+1)
 }
 return raw
}
function png4(W,H,colors,c=3){
 assert(colors.length===W*H*c&&(c===3||c===4))
 const header=new Uint8Array(13);be32(header,0,W);be32(header,4,H);header[8]=8;header[9]=c===3?2:6
 const raw=pngBytes5(W,H,colors,c),z=zwrite(raw,8)
 return link32([Uint8Array.of(137,80,78,71,13,10,26,10),pngChunk("IHDR",header),pngChunk("IDAT",z),pngChunk("IEND",new Uint8Array)])
}
// Write to memory and verify the actual exported arrays. Different DEFLATE
// versions can give different streams for the same array or filtered row.
function verifyWriter(source,plan,trial){
 const m=writeMesh(source,plan)
 let paths=['Vertices','PolygonVertexIndex','Edges','LayerElementNormal/Normals','LayerElementNormal/NormalsIndex','LayerElementUV/UV','LayerElementUV/UVIndex','LayerElementTangent/Tangents','LayerElementBinormal/Binormals','LayerElementMaterial/Materials']
 for(let k of paths){
    const a=val(m.g,k),b=val(trial.g,k)
    if(a==null&&b==null)continue
    assert(a.constructor===b.constructor&&a.length===b.length&&a.every((x,i)=>x===b[i]),m.f+' regenerated '+k)
 }
}
function verifyMaps(info,b,texture,ss){
 let files={}
 for(let [tag,out]of Object.entries(b.result)){
    const name=info.base+'_LOD2_'+tag+'.png',loaded=texture(tag,true)
    let id=shaFile(out),png=png4(loaded.W,loaded.H,out,loaded.c)
    assert(id===shaFile(loaded.colors)&&id===shaFile(png34(png).colors),'re-bake '+name)
    files[tag]={sha:info.final[name],bytes:info.changed[name].bytes,pixels:id}
 }
 return {info:files,stats:b.stats,ss}
}
function countEdges120(m){
 let E=new Map(),step=m.p.length/3
 for(let i=0;i<m.t.length;i+=3)for(let j=0;j<3;j++){
    let a=m.t[i+j],b=m.t[i+(j+1)%3],k=Math.min(a,b)*step+Math.max(a,b)
    E.set(k,(E.get(k)||0)+(a>b?1000:1))
 }
 let out=[E.size,0,0,0]
 for(let v of E.values()){
    let q=v%1000+Math.floor(v/1000)
    if(q===1)out[1]++;else if(q>2)out[2]++;else if(v!==1001)out[3]++
 }
 return out
}
// An undirected edge requires an actual triangle contact in object space.
// AABB alone never joins components. Fully enclosed shells may remain separate.
function physical122(m,eps=.00001,keep=32){
 let G=groupFaces(m,.000002),A=G.map(g=>bbox(g)),root=G.map((g,i)=>i),edges=[]
 let tri=[],init=f=>{
   let [a,b,c]=f.xyz
   return tri[f.f]??={lo:a.map((q,j)=>Math.min(q,b[j],c[j])),hi:a.map((q,j)=>Math.max(q,b[j],c[j])),e:[sub(b,a),sub(c,b),sub(a,c)]}
 }
 function contact(a,b){
    let x=init(a),y=init(b)
    for(let i=0;i<3;i++)if(x.hi[i]+eps<y.lo[i]||y.hi[i]+eps<x.lo[i])return false
    let l=a.xyz,r=b.xyz
    function separated(n){
       let u=dot(l[0],n),v=dot(l[1],n),w=dot(l[2],n),g=dot(r[0],n),h=dot(r[1],n),i=dot(r[2],n)
       let e=eps*Math.sqrt(dot(n,n))
       return Math.min(u,v,w)>Math.max(g,h,i)+e||Math.min(g,h,i)>Math.max(u,v,w)+e
    }
    if(separated(a.n)||separated(b.n))return false
    for(let e of x.e)for(let f of y.e)if(separated(cross(e,f)))return false
    if(Math.abs(dot(a.n,b.n))>.999999){
       for(let e of x.e)if(separated(cross(e,a.n)))return false
       for(let e of y.e)if(separated(cross(e,b.n)))return false
    }
    return true
 }
 function index(i){while(i!==root[i]){root[i]=root[root[i]];i=root[i]}return i}
 let order=G.map((g,i)=>i).sort((i,j)=>A[i][0][0]-A[j][0][0])
 for(let [p,i] of order.entries()){
    let [l,h]=A[i]
    next:for(let q=p+1;q<order.length;q++){
       let j=order[q],[a,b]=A[j]
       if(a[0]>h[0]+eps)break
       if(a[1]>h[1]+eps||a[2]>h[2]+eps||l[1]>b[1]+eps||l[2]>b[2]+eps||index(i)===index(j))continue
       for(let f of G[i].arr)for(let g of G[j].arr)if(contact(f,g)){
          root[index(i)]=index(j);edges.push([f.f,g.f]);continue next
       }
    }
 }
 let components=new Map
 for(let [i,g] of G.entries()){
    let k=index(i)
    if(!components.has(k))components.set(k,[])
    components.get(k).push(i)
 }
 let pieces=[...components.values()].map(L=>{
    let B=L.map(i=>A[i])
    let min=[0,1,2].map(j=>Math.min(...B.map(q=>q[0][j]))),max=[0,1,2].map(j=>Math.max(...B.map(q=>q[1][j])))
    return {triangles:L.reduce((a,i)=>a+G[i].arr.length,0),ground:min[2]<=eps,groups:L.length,firsts:L.slice(0,9).map(i=>G[i].first),lower:nd(min,6),upper:nd(max,6)}
 }).sort((a,b)=>b.triangles-a.triangles)
 return {eps,groups:G.length,joined:edges.length,components:pieces.length,offGround:pieces.filter(g=>!g.ground).length,first:pieces.slice(0,keep)}
}

function input126(m){return m}

function lightTop6(m,grid){
 let {W,H,w,h,origin,step,off}=grid
 let u=new Float64Array(W*H).fill(-Infinity),d=new Float64Array(W*H).fill(Infinity)
 let uf=new Int32Array(W*H).fill(-1),df=new Int32Array(W*H).fill(-1)
 let x0=origin[0]+step*(off[0]-W/2),y0=origin[1]+step*(off[1]-H/2)
 for(let j6=0;j6<m.t.length;j6+=3){
    let f={f:j6/3}
    let paint=m.mask?.marked.has(f.f)
    let a=idx3(m.p,m.t[j6]),b=idx3(m.p,m.t[j6+1]),c=idx3(m.p,m.t[j6+2]),X=(a[0]-x0)/step,Y=(a[1]-y0)/step
    let x=(b[0]-a[0])/step,y=(b[1]-a[1])/step,p=(c[0]-a[0])/step,q=(c[1]-a[1])/step
    let det=x*q-y*p,dx=b[2]-a[2],dy=c[2]-a[2]
    if(Math.abs(det)<1.e-10)continue
    let x1=Math.max(0,Math.ceil(X+Math.min(0,x,p)-1e-7)),x2=Math.min(W-1,Math.floor(X+Math.max(0,x,p)+1e-7))
    let y1=Math.max(0,Math.ceil(Y+Math.min(0,y,q)-1e-7)),y2=Math.min(H-1,Math.floor(Y+Math.max(0,y,q)+1e-7))
    for(let j=y1;j<=y2;j++)for(let i=x1;i<=x2;i++){
       let A=((i-X)*q-(j-Y)*p)/det,B=(x*(j-Y)-y*(i-X))/det
       if(A< -1.e-8||B< -1.e-8||A+B>1.00000001)continue
       if(paint){
         let [L,T,R]=tableF(m.q.subarray(j6*2,j6*2+6),2)
         if(m.mask.masked(L[0]+A*(T[0]-L[0])+B*(R[0]-L[0]),L[1]+A*(T[1]-L[1])+B*(R[1]-L[1])))continue
       }
       let z=a[2]+A*dx+B*dy,k=i+W*j
       if(z>u[k]){u[k]=z;uf[k]=f.f}
       if(z<d[k]){d[k]=z;df[k]=f.f}
    }
 }
 return {u,d,df,uf}
}
function lightSurvey6(ms,grid,full=true){
 const types=['quiet','threshold','elevated','base','lostFoot','newFoot','lostAbove','newAbove']
 let sections=ms.map(m=>lightTop6(m,grid)),rows=[]
 for(let [i,j]of [[0,1],[1,2]]){
   let a=sections[i],b=sections[j],N=grid.W*grid.H
   let codes=new Uint8Array(N),roof=new Uint8Array(N)
   let counts=Object.fromEntries(types.map(k=>[k,0]))
   let common=0,contactA=0,contactB=0,lowChanges=0,top_gt_1m=0,roof_gt_1m=0,roofRise=0,lowerPeak=0,topPeak=0
   for(let k=0;k<N;k++){
      let x=a.d[k],y=b.d[k],A=a.u[k],B=b.u[k],m=x<=.05,n=y<=.05
      if(m)contactA++
      if(n)contactB++
      if(!isFinite(A)&&!isFinite(B))continue
      if(!isFinite(A))codes[k]=n?5:7
      else if(!isFinite(B))codes[k]=m?4:6
      else{
         common++
         let d=Math.abs(x-y),t=Math.abs(A-B)
         lowerPeak=Math.max(lowerPeak,d);topPeak=Math.max(topPeak,t)
         if(m!==n)lowChanges++
         if(d>.05)codes[k]=m!==n?1:m?3:2
         if(t>1){
            top_gt_1m++
            if(Math.min(A,B)>2){roof_gt_1m++;if(B>A)roofRise++;roof[k]=B>A?2:1}
         }
      }
      counts[types[codes[k]]]++
   }
   assert(common===counts.quiet+counts.threshold+counts.elevated+counts.base)
   let cases=contactB-contactA-counts.newFoot+counts.lostFoot
   assert(Math.abs(cases)<=lowChanges&&(lowChanges+cases)%2===0)
   let cells={...counts,common,contactA,contactB,lowChanges,contactGain:(lowChanges+cases)/2,contactLoss:(lowChanges-cases)/2,lower_gt_5cm:counts.threshold+counts.elevated+counts.base,top_gt_1m,roof_gt_1m,roofRise}
   let m2=Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,+(v*grid.step**2).toFixed(5)]))
   let q={pair:''+i+j,m2}
   if(full)Object.assign(q,{cells,lowerPeak:+lowerPeak.toFixed(6),topPeak:+topPeak.toFixed(6),ground:summarizePatches(codes,types,grid,a.d,b.d,a.df,b.df),roof:summarizePatches(roof,[null,'roofLoss','roofGain'],grid,a.u,b.u,a.uf,b.uf)})
   rows.push(q)
 }
 return rows
}



function grade6(get,trial){
 let A=[0,1,2].map(t=>lean123(get(t,'',trial)))
 let bounds=A.map(m=>limits(m.p))
 let scans=[[.321752,.64196],[.821752,.14196],[.1761,.2754],[.6761,.7754]].map((off,i)=>{
   let G=gridSpec(A,off)
   let rows=lightSurvey6(A,G,i===0)
   return {G,rows}
 })
 return {bounds,scans}
}
function feature6(m,lower,upper){
 const L=[],T=m.t,P=m.p
 for(let i=0;i<T.length;i+=3){
   let ok=true
   for(let a=0;a<3;a++){
       let p=P[T[i]*3+a],q=P[T[i+1]*3+a],r=P[T[i+2]*3+a]
       if(Math.max(p,q,r)<lower[a]||Math.min(p,q,r)>upper[a]){ok=false;break}
   }
   if(ok)L.push(T[i],T[i+1],T[i+2])
 }
 return scene32({p:P,t:Int32Array.from(L),q:new Float64Array(L.length*2)})
}

function depth123(m,c){
 const {W,H,origin,x,y,view,w,h}=c
 const {p,t}=m,d=new Float64Array(W*H).fill(-Infinity),a=new Float64Array(p.length)
 for(let i=0;i<p.length;i+=3){
   let X=p[i]-origin[0],Y=p[i+1]-origin[1],Z=p[i+2]-origin[2]
   a[i]=((X*x[0]+Y*x[1]+Z*x[2])/w+.5)*W-.421
   a[i+1]=((X*y[0]+Y*y[1]+Z*y[2])/h+.5)*H-.637
   a[i+2]=X*view[0]+Y*view[1]+Z*view[2]
 }
 for(let k=0;k<t.length;k+=3){
   let A=t[k]*3,B=t[k+1]*3,C=t[k+2]*3
   let ox=a[A],oy=a[A+1],ax=a[B]-ox,bx=a[C]-ox,ay=a[B+1]-oy,by=a[C+1]-oy,det=ax*by-ay*bx
   if(det<1.e-10)continue
   let z0=a[A+2],az=a[B+2]-z0,bz=a[C+2]-z0
   let i0=Math.max(0,Math.ceil(ox+Math.min(0,ax,bx)-1e-7)),i1=Math.min(W-1,Math.floor(ox+Math.max(0,ax,bx)+1e-7)),j0=Math.max(0,Math.ceil(oy+Math.min(0,ay,by)-1e-7)),j1=Math.min(H-1,Math.floor(oy+Math.max(0,ay,by)+1e-7))
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let u=((i-ox)*by-(j-oy)*bx)/det,v=(ax*(j-oy)-ay*(i-ox))/det
      if(u< -1.e-8||v< -1.e-8||u+v>1.00000001)continue
      let z=z0+u*az+v*bz,o=i+W*j
      if(z>d[o])d[o]=z
   }
 }
 return {depth:d}
}
function lean123(m){return {p:m.p,t:m.t,q:m.q}}
function switch123(get,cameras=sweep111(16,[4,21,48],64,[1,2,12.7],525,456)){
 let level=[0,0,1,1,2,2],M=level.map((t,i)=>[lean123(get(t,'',i%2)),lean123(get(t,'_Win',i%2))])
 let keys=['01','23','45','02','13','24','35'],data=Object.fromEntries(keys.map(k=>[k,[]]))
 for(let [i,r]of cameras.entries()){
    let c=camera34(r),P=M.map(([m,w])=>({body:depth123(m,c),windows:depth123(w,c)}))
    if(!i){
       let z=screen52(M[5][0],c,{front:true}).depth
       assert(z.every((v,j)=>P[5].body.depth[j]===v||Math.abs(P[5].body.depth[j]-v)<.000001),'depth axis')
    }
    for(let code of keys){
       let A=P[+code[0]],B=P[+code[1]]
       data[code].push({body:screen35(A,B,false),win:screen35(A,B,true)})
    }
 }
 let stats={}
 function pack(S){
    let sum=f=>S.reduce((s,q)=>s+q[f],0)
    return {iou:p35(S.map(z=>z.iou).filter(x=>x!=null)),gt_1m:sum('gt_1m'),gt_5cm:sum('gt_5cm'),ref:sum('ref'),common:sum('common'),other:sum('other'),error:p35(S.map(z=>z.mean_abs_m).filter(x=>x!=null))}
 }
 for(let [k,V]of Object.entries(data))stats[k]={body:pack(V.map(q=>q.body)),win:pack(V.map(q=>q.win))}
 return {cameras,data,stats}
}

function windowSupport123(m,w,n=7){
 let B=scene32(m),G=groupFaces(w),rows=[],total=0,over=0,clear=0,hidden=0
 for(let g of G){
   let k=0,e=0,h=0,c=0,dmax=0,dmin=1
   for(let f of g.arr)for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){
      let a=(i+.23)/n,b=(j+.38)/n,p=rayBlend32(f.xyz,b,1-a-b)
      let front=B.intersect(p,f.n,.38),back=B.intersect(p,mul(f.n,-1),.202),ok=back.i>=0&&back.d>=.0009
      k++
      if(front.i>=0)h++
      if(!ok)e++
      if(back.i>=0&&back.d<=.05&&ok)c++
      dmin=Math.min(dmin,back.d);dmax=Math.max(dmax,back.d)
   }
   rows.push([g.first,k,e,c,h,+dmin.toFixed(6),+dmax.toFixed(6)])
   total+=k;over+=e;clear+=c;hidden+=h
 }
 return {total,over,clear,hidden,concealed:rows.filter(g=>g[1]===g[4]).length,rows}
}

function factors126(tri,s) {
 const [a,b,c]=tri,v=sub(b,a),u=sub(c,a),t=sub(s,a)
 let vv=dot(v,v),uu=dot(u,u),vu=dot(v,u),ut=dot(u,t),vt=dot(v,t),det=vv*uu-vu*vu
 let i=(vt*uu-ut*vu)/det,j=(ut*vv-vt*vu)/det
 if(i<-.000001||j<-.000001||i+j>1.000001)return null
 return [1-i-j,i,j]
}
function mix126(tri,r){
 return tri[0].map((x,j)=>x*r[0]+r[1]*tri[1][j]+r[2]*tri[2][j])
}

function walls127(m){
 let F=planes(m),mp=new Map,images=[],diag=new Map
 for(let f of F){
    let abs=f.n.map(Math.abs),k=abs.indexOf(Math.max(...abs))
    if(abs[k]<.9999999)continue
    let axes=[(k+1)%3,(k+2)%3],s=Math.sign(f.n[k]),pts=f.xyz.map(p=>axes.map(i=>p[i]))
    let [lo,hi]=limits(pts.flat(),2)
    let width=hi[0]-lo[0],height=hi[1]-lo[1],area=width*height
    if(width<.0001||height<.0001||Math.abs(2*f.area-area)>.00008*Math.max(1,width+height))continue
    let K=pts.map(p=>p.map((v,i)=>Math.abs(v-lo[i])<.000035?0:Math.abs(v-hi[i])<.000035?1:null))
    if(K.some(p=>p.some(v=>v==null)))continue
    let corner=K.map(([a,b])=>b?3-a:a)
    if(new Set(corner).size!==3)continue
    let i=corner.findIndex((a,i)=>Math.abs(a-corner[(i+1)%3])===2)
    if(i<0)continue
    let ids=[f.v[i],f.v[(i+1)%3]].sort((a,b)=>a-b),key=k+'/'+s+'/'+ids.join(',')
    if(!diag.has(key)){diag.set(key,{f,corner,lo,hi});continue}
    let H=diag.get(key)
    if(Math.max(...sub(H.lo,lo).map(Math.abs),...sub(H.hi,hi).map(Math.abs))>.000035)continue
    let P=[],T=[],I=[],pass=true
    for(let q of [H,{f,corner}])for(let j=0;j<3;j++){
       let a=q.corner[j],u=q.f.uv[j]
       if(T[a]&&Math.hypot(...sub(T[a],u))>1.e-6)pass=false
       P[a]=q.f.xyz[j];T[a]=u;I[a]=q.f.v[j]
    }
    if(!pass||Object.keys(T).length!==4||Math.hypot(...sub(add(T[0],T[2]),add(T[1],T[3])))>1.e-5)continue
    let ids2=[H.f.f,f.f],w={ids:ids2,k,s,axes,lo,hi,area,P,T,I}
    for(let i of ids2)mp.set(i,w)
    images.push(w)
 }
 return {mp,images}
}
function region127(m,method='ordered',exception=[]){
 const {mp}=walls127(m),F=planes(m),E=new Set(exception),affected=new Map,mark=(a,b)=>{
   if(!affected.has(a))affected.set(a,new Set)
   affected.get(a).add(b)
 }
 for(let [i,j,dir,area] of contact11(m).examples){
    let a=mp.get(i),b=mp.get(j)
    if(method==='sides'&&(F[i].n[2]<-.9||F[i].n[2]>.9&&F[i].xyz[0][2]<1))continue
    if(!a||!b||a===b||dir!=='same'||a.k!==b.k||E.has(i)||E.has(j))continue
    if(a.area>b.area+1e-5||Math.abs(a.area-b.area)<1e-5&&a.ids[0]>b.ids[0])mark(a,b)
    else mark(b,a)
 }
 let changes=new Map(),info=[],registry=new Map
 let key=p=>p.map(x=>Math.round(1e4*x)).join()
 for(let i=0;i<m.p.length/3;i++){
    let p=idx3(m.p,i)
    if(!registry.has(key(p)))registry.set(key(p),{p,i})
 }
 let stop=1e6,ids127=new Map(),aRef127=A=>A.ids[0],aId127=(id,k)=>{let v=id+'#'+k;if(!ids127.has(v))ids127.set(v,ids127.size);return ids127.get(v)}
 function at(A,p){
   let [x,y]=p.map((q,i)=>Math.max(0,Math.min(1,(q-A.lo[i])/(A.hi[i]-A.lo[i]))))
   function sample(T){return T[0].map((v,i)=>v*(1-x)*(1-y)+T[1][i]*x*(1-y)+T[3][i]*y*(1-x)+T[2][i]*x*y)}
   let uv=sample(A.T),z=sample(A.P),i=A.P.findIndex(q=>Math.hypot(...sub(z,q))<.000035)
   if(i>=0)return {xyz:A.P[i],uv:A.T[i],v:A.I[i]}
   let k=key(z)
   if(!registry.has(k))registry.set(k,{p:z,i:stop++})
   let u=registry.get(k)
   assert(Math.hypot(...sub(z,u.p))<.000045,'coincident edge')
   return {xyz:u.p,uv,v:2e6+aId127(aRef127(A),k)}
 }
 for(let [a,others]of affected){
   let unique=x=>x.sort((a,b)=>a-b).filter((q,i,A)=>!i||q>A[i-1]+.000029)
   let [X,Y]=[0,1].map(d=>unique([a.lo[d],a.hi[d],...[...others].flatMap(r=>[r.lo[d],r.hi[d]]).filter(v=>v>a.lo[d]+.000029&&v<a.hi[d]-.000029)]))
   let cells=Y.slice(1).map((q,j)=>X.slice(1).map((p,i)=>{
      let x=(p+X[i])/2,y=(q+Y[j])/2
      return ![...others].some(r=>x>r.lo[0]&&x<r.hi[0]&&y>r.lo[1]&&y<r.hi[1])
   }))
   let rect=[],out=[],area=0
   for(let j=0;j<Y.length-1;j++)for(let i=0;i<X.length-1;i++)if(cells[j][i]){
     let l=i+1,h=j+1
     while(l<X.length-1&&cells[j][l])l++
     while(h<Y.length-1&&cells[h].slice(i,l).every(Boolean))h++
     for(let k=j;k<h;k++)for(let t=i;t<l;t++)cells[k][t]=false
     let pts=[[X[i],Y[j]],[X[l],Y[j]],[X[l],Y[h]],[X[i],Y[h]]]
     area+=(X[l]-X[i])*(Y[h]-Y[j])
     let corners=pts.map(p=>at(a,p))
     if(a.s<0)corners.reverse()
     for(let seq of [[0,1,2],[0,2,3]]){
        let face=Object.fromEntries(['xyz','uv','v'].map(k=>[k,seq.map(i=>corners[i][k])]))
        let [s,r,t]=face.xyz
        assert(dot(unit(cross(sub(r,s),sub(t,s))),F[a.ids[0]].n)>.9999,'orientation')
        out.push(face)
     }
     rect.push([pts[0],pts[2]])
   }
   info.push({a:a.ids,by:[...others].map(q=>q.ids),rect,from:a.area,to:area})
   changes.set(a.ids[0],out);changes.set(a.ids[1],[])
 }
 return {changes,info}
}
function apply127(m,C,drop=[]){
 let out=[],D=new Set(drop)
 for(let f of planes(m)){
   if(D.has(f.f))continue
   out.push(...(C.get(f.f)||[face33(m,f)]))
 }
 return out
}
const tags127=['BaseColor','MaskMap','Normal','Emissive','ControlMask']
function groups127(m,which){
 let Q=m.cachedGroups130??=groupFaces(m),A=which.map(i=>Q.find(g=>g.first===i))
 assert(A.every(Boolean),'anchor group '+which)
 return A
}
function transferMesh127(m,idx,shift=0,copyUV=false,base=1e7){
 return groups127(m,idx).flatMap(g=>g.arr.map(f=>({
   xyz:f.xyz.map(p=>shift?[p[0],p[1]+(p[1]<-12?shift:-shift),p[2]]:p),
   v:f.v.map(q=>q+base),uv:copyUV?f.uv:null
 })))
}
function tileSlots127(added,W,slots){
 let n=0
 for(let g of added){
    if(g.uv)continue
    let [x,y,d]=slots[Math.floor(n/2)],a=(x+3)/W,b=(y+3)/W,c=(x+d-3)/W,e=(y+d-3)/W
    assert(c>a&&e>b,'chart')
    g.uv=n++%2?[[a,b],[c,e],[a,e]]:[[a,b],[c,b],[c,e]]
 }
 assert(Math.ceil(n/2)===slots.length)
}
function room127(m,W,need,pitch,n){
 if(!need)return []
 let occ=space38(m,W,2.02).used,S=[]
 for(let i=4;i<W-pitch-2;i+=pitch+2)for(let j=4;j<W-pitch-2;j+=pitch+2){
    if(n==='JohnCrerarLibrary'&&j+pitch>252)continue
    let ok=true
    for(let y=j;y<j+pitch&&ok;y++)for(let x=i;x<i+pitch;x++)if(occ[y*W+x]){ok=false;break}
    if(ok){S.push([i,j,pitch]);if(S.length===need)return S}
 }
 throw Error('free charts '+S.length+' of '+need)
}
function panels127(m,range=.052){
 const V=groupFaces(m),F=planes(m),S=scene32(m)
 let data=[]
 for(let g of V.filter(g=>g.count===2)){
   let [a,b]=limits(g.arr.flatMap(f=>f.xyz.flat())),hit=[],indices=new Set(),norm=g.arr[0].n
   for(let f of g.arr)for(let i=0;i<15;i++)for(let j=0;j+i<15;j++){
      let j1=(i+.23)/15,j2=(j+.44)/15,p=mix126(f.xyz,[1-j1-j2,j1,j2])
      let h=S.intersect(p,mul(f.n,-1),range,null,.00005)
      if(h.i<0||dot(h.f.n,norm)<.99999)continue
      indices.add(h.i);hit.push(h.d)
   }
   data.push({i:g.first,ids:g.arr.map(f=>f.f),a,b,n:norm,hit:hit.length,d:hit.length?[Math.min(...hit),Math.max(...hit)]:null,carriers:[...indices]})
 }
 return data
}
function panelColor127(m,A,tex){
 const F=planes(m),S=scene32(m),result=[]
 for(let g of A){
   let n=0,ok=0,mask=0,delta=0,mx=0,hits=0
   for(let i of g.ids){
     let f=F[i]
     for(let u=0;u<10;u++)for(let v=0;u+v<10;v++){
       let a=(u+.23)/10,b=(v+.43)/10,r=[1-a-b,a,b],p=mix126(f.xyz,r),uv=mix126(f.uv,r),hit=S.intersect(p,mul(g.n,-1),.06,null,.00001)
       n++
       if(hit.i<0||dot(g.n,hit.f.n)<.9999)continue
       let target=mix126(hit.f.uv,[1-hit.u-hit.v,hit.u,hit.v])
       let e=Math.max(...[0,1,2,3].map(k=>Math.abs(sample52(tex,...uv,k)-sample52(tex,...target,k))))
       if(sample52(tex,...target,3)<127.5)mask++
       if(e<5)ok++
       delta+=e;mx=Math.max(mx,e);hits++
     }
   }
   result.push({id:g.i,n,hits,ok,mask,delta:delta/n,mx})
 }
 return result
}
function swatch127(tex,F){
 let C=Array.from({length:tex.c},()=>[])
 for(let f of F)for(let k of [[.4,.32,.28],[.16,.17,.67],[.21,.62,.17],[.72,.16,.12]]){
   let uv=mix126(f.uv,k)
   for(let i=0;i<tex.c;i++)C[i].push(Math.round(sample52(tex,...uv,i)))
 }
 return {channels:C.map(q=>quant(q,[0,.5,1],1)),count:C[0].length}
}
function high127(m){
 let h=limits(m.p)[1][2]
 return planes(m).filter(f=>f.xyz.some(p=>p[2]>h-.0005)).slice(0,180)
}
function opposed129(m,remove,prec=.000004){
 let C=contact11(m).examples.filter(([i,j,s])=>s==='opposite'&&!remove.has(i)&&!remove.has(j))
 let wanted=new Set(C.flatMap(q=>q.slice(0,2))),G=patchGroups12(m,wanted)
 let parts=[...new Set(G.values())]
 for(let [i,j] of C){
    let a=G.get(i),b=G.get(j)
    if(a===b)continue
    a.hit.add(b);b.hit.add(a)
 }
 let rep=new Map(),tally={pairs:C.length,polygons:parts.length,duos:parts.filter(a=>a.other).length,originals:0,after:0,removed_m2:0,rescue:0,rescueArea:0,maxU:0,tiny:0}
 for(let w of parts){
   if(!w.hit.size)continue
   let {a,b,i,sg,points}=w
   let area=P=>P.slice(2).reduce((v,p,j)=>v+Math.hypot(...cross(sub(P[j+1].p,P[0].p),sub(p.p,P[0].p)))/2,0)
   function cut(P,u,v){
      let x=u.p,y=v.p,da=y[a]-x[a],db=y[b]-x[b],s=sg/Math.hypot(da,db)
      const d=p=>((p[b]-x[b])*da-(p[a]-x[a])*db)*s
      let left=[],right=[],D=P.map(q=>d(q.p)).map(r=>Math.abs(r)<prec?0:r)
      if(D.every(x=>x>=0))return [P,[]]
      if(D.every(x=>x<=0))return [[],P]
      for(let j=0;j<P.length;j++){
        let r=(j+1)%P.length,A=P[j],B=P[r]
        if(D[j]<=0)right.push(A)
        if(D[j]>=0)left.push(A)
        if(D[j]*D[r]>=0)continue
        let t=D[j]/(D[j]-D[r])
        let q={p:plus(A.p,sub(B.p,A.p),t),uv:plus(A.uv,sub(B.uv,A.uv),t)}
        left.push(q);right.push(q)
      }
      return [left,right]
   }
   function minus(P,Q){
      let R=P,off=[]
      for(let j=0;j<Q.length;j++){
         let [inside,outside]=cut(R,Q[j],Q[(j+1)%Q.length])
         if(inside.length<3)return [P]
         R=inside
         if(outside.length>2)off.push(outside)
      }
      if(area(R)<1.e-11)return [P]
      return off
   }
   let work=[points]
   for(let q of w.hit)work=work.flatMap(P=>minus(P,[...q.points].reverse()))
   let next=[]
   for(let P of work){
     let L=area(P)
     if(L<1.0e-9){tally.tiny+=L;continue}
     let T=tri8(P,w.f.n,w.sign,'trim')
     if(!T){T=adjust93(P,w.f.n,w.sign,'trim');if(T){tally.rescue++;tally.rescueArea+=L;tally.maxU=Math.max(tally.maxU,T.delta)}}
     if(!T){
        let base=P.reduce((s,q)=>add(s,q.uv),[0,0]).map(v=>v/P.length)
        let offset=[0,0]
        outer:for(let k of [1,2,3,4,6,8,15])for(let d of [0,-1,1,-2,2])for(let e of [0,-1,1,-2,2]){
          let f=[d/8192,e/8192],v=P.map(q=>({p:q.p,uv:add(plus(base,sub(q.uv,base),k),f)}))
          if(v.some(q=>q.uv.some(x=>x<0||x>1)))continue
          T=tri8(v,w.f.n,w.sign,'trim')
          if(T){tally.maxU=Math.max(tally.maxU,...v.map((q,j)=>Math.hypot(...sub(q.uv,P[j].uv))));break outer}
        }
        tally.rescue++;tally.rescueArea+=L
        if(!T&&L<=.0000001){tally.tiny+=L;continue}if(!T)throw Error('trim '+w.ix+' '+JSON.stringify([L,P]))
     }
     next.push(...T.out)
   }
   tally.originals+=w.other?2:1;tally.after+=next.length
   tally.removed_m2+=w.area-work.reduce((a,P)=>a+area(P),0)
   rep.set(w.f.f,next)
   if(w.other)rep.set(w.other.f,[])
 }
 return {rep,tally}
}
function samples127(n,src,a,b){
 let top=swatch127(src,high127(a))
 // Separate zones receive the sampled colour and material properties of their source pieces.
 top.sample=(list)=>swatch127(src,list)
 top.source=src
 return top
}
function paint127(tag,orig,q,top){
 let {W,H,c,colors}=orig
 assert(W===q.proof.W&&H===W)
 let dst=colors.slice(),used=new Uint8Array(W*W),sources={},from=new Set
 let changed=0,delta=[0,0,0,0],palette={},walls=0
 function put(k,y){
    assert(k>=0&&k<W*W&&!used[k]&&y.length===c,'duplicate stamp '+k)
    used[k]=1
    let n=false
    for(let i=0;i<c;i++){
       let v=Math.round(y[i]),d=Math.abs(dst[c*k+i]-v)
       assert(Number.isInteger(v)&&v>=0&&v<=255)
       dst[c*k+i]=v;delta[i]=Math.max(delta[i],d)
       if(d>0)n=true
    }
    if(n)changed++
 }
 for(let [k,u,v,id,footprint]of q.transfer){
    if(q.proof.skipNormal&&tag==='Normal')continue
    let p=Array.from({length:c},(_,i)=>sample52(id==='near'?top.source:orig,u,v,i))
    if(footprint&&tag==='BaseColor'){
       let [sx,sy,lo,hi]=footprint,dst=[0,0,0]
       for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++){
          let X=Math.max(lo[0],Math.min(hi[0],u+x*sx/5)),Y=Math.max(lo[1],Math.min(hi[1],v+y*sy/5))
          for(let i=0;i<3;i++)dst[i]+=sample52(top.source,X,Y,i)
       }
       for(let i=0;i<3;i++)p[i]=dst[i]/25
    }
    if(q.proof.skipNormal&&tag==='BaseColor'&&p.length===4)assert(p[3]===255||Math.abs(p[3]-255)<.001,'opacity '+p[3])
    if(tag==='Normal'&&q.proof.n==='JohnCrerarLibrary')assert(p.slice(0,3).every((v,i)=>Math.abs([128,128,255][i]-v)<1.01),'non-flat normals')
    if(id==='louver'||id==='rail')p=top[id].channels.map(x=>Math.round(x[1]))
    put(k,p)
    if(id===-1)walls++
    else if(typeof id==='number')from.add(id)
 }
 let F=planes(q.m)
 for(let [x,y,d,material]of q.proof.plates){
   if(!palette[material]){
     let s=q.swatches[material]?top.sample(q.swatches[material]):top
     sources[material]=s
     palette[material]=s.channels.map(a=>Math.round(a[1]))
     assert(palette[material].length===c,'channels '+tag)
   }
   for(let j=y;j<y+d;j++)for(let i=x;i<x+d;i++)put((W-1-j)*W+i,palette[material])
 }
 let proof={W,H,c,changed,delta,sources,palette,walls,from:[...from].sort((a,b)=>a-b),transfer:q.transfer.length,old_hash:shaFile(colors),new_hash:shaFile(dst)}
 return {dst,proof}
}
function buildSet132(n,get,texture,cfg,t){
 let m=get(t),F=planes(m),A=[],C=new Map,Q=[],transfer=[],swatches={},context={},V=2e7
 function source(s,ids){return groups127(get(s),ids).flatMap(g=>g.arr)}
 function remove(ids){for(let f of groups127(m,ids).flatMap(g=>g.arr))Q.push(f.f)}
 function sample(tag,s,ids){swatches[tag]=source(s,ids)}
 function take(s,ids,material,transform=null){
    let f=source(s,ids)
    if(t===2&&!swatches[material])swatches[material]=f
    V+=2e6
    for(let g of f)A.push({xyz:g.xyz.map((p,j)=>transform?transform(p,g,j):p),v:g.v.map(i=>V+i),uv:t!==2?g.uv:null,material})
 }
 function solid(points,low,high,axis,material){
   const U=points.map(v=>[...v]),L=U.length
   let area=U.reduce((a,p,i)=>a+ar([[0,0],p,U[(i+1)%L]]),0)
   assert(Math.abs(area)>.00002&&high-low>.0001,'prism')
   if(area<0)U.reverse()
   let X=[low,high].flatMap(s=>U.map(([v,w])=>axis===0?[s,v,w]:axis===1?[w,s,v]:[v,w,s]))
   V+=2e6
   function tri(a,b,c){A.push({xyz:[X[a],X[b],X[c]],v:[a,b,c].map(q=>V+q),material})}
   for(let i=0;i<L;i++){let j=(i+1)%L;tri(i,j,L+j);tri(i,L+j,L+i)}
   let R=U.map((p,i)=>i)
   while(R.length>2){
     let marked=false
     for(let i=0;i<R.length;i++){
        let a=R[(i+R.length-1)%R.length],b=R[i],c=R[(i+1)%R.length]
        if(ar([U[a],U[b],U[c]])<.0000001)continue
        if(R.some(j=>j!==a&&j!==b&&j!==c&&factors126([X[a],X[b],X[c]],X[j])))continue
        tri(a,c,b);tri(L+a,L+b,L+c)
        R.splice(i,1);marked=true;break
     }
     assert(marked,'prism cap '+R)
   }
 }
 return {m,F,A,C,Q,transfer,swatches,context,t,n,cfg,get,texture,source,remove,sample,take,solid}
}
function liner132(k,candidates,distance,tol=.00003){
 let {m,F,get,texture,Q}=k
 let S=scene32(m),n=0,panel=[],mask=texture('BaseColor'),ok=0,miss=0,first=[]
 assert(mask.c===4)
 for(let g of candidates){
   let norm=g.arr[0].n
   for(let f of g.arr){
     assert(dot(norm,f.n)>.99999)
     for(let p of f.xyz){
        n++
        let h=S.intersect(p,mul(norm,-1),distance+.003,null,.000005)
        if(h.i>=0&&Math.abs(h.d-distance)<tol&&dot(norm,h.f.n)>.9999)ok++
        else{miss++;if(first.length<5)first.push([g.first,h.i,h.d])}
     }
   }
   panel.push({i:g.first,ids:g.arr.map(f=>f.f),n:norm})
 }
 let samples=panelColor127(m,panel,mask),total=samples.reduce((a,r)=>a+r.n,0)
 assert(!miss&&samples.every(r=>r.hits===r.n&&!r.mask),'carrier '+[miss,total,JSON.stringify(first)])
 for(let p of panel)Q.push(...p.ids)
 return {groups:panel.length,removed:panel.reduce((s,v)=>s+v.ids.length,0),corners:n,distance,total,samples}
}
function processSet132(k,clip='same'){
 let {m,F,A,Q,C,n,t,cfg,swatches,context,transfer}=k
 let list=apply127(m,C,Q),passes=[]
 if(clip){
   let S=scrub94(list)
   list=S.out;passes=S.passes
   if(clip==='both'){
      let z=opposed129(surfaces15(list),new Set,1e-6)
      list=list.flatMap((f,i)=>z.rep.get(i)||[f])
      passes.push({opposite:z.tally})
   }
 }
 let W=cfg.W||1024,retained=list.length
 let patches=A.filter(g=>!g.uv),space=room127(m,W,Math.ceil(patches.length/2),cfg.slot||14,n)
 tileSlots127(A,W,space)
 let plates=space.map(([x,y,d],i)=>{
    let tag=patches[2*i].material
    assert(!patches[2*i+1]||patches[2*i+1].material===tag,'material pair '+tag)
    assert(swatches[tag],'swatch '+tag)
    return [x,y,d,tag]
 })
 list.push(...A)
 assert(t!==2||list.length<=500,'budget '+list.length)
 let proof={n,t,...(context.facing?{skipNormal:true}:{}),baseline:F.length,retained,added:A.length,triangles:list.length,drop:Q,passes,W,context,plates}
 return {m,plan:list,transfer,swatches,proof}
}
function design127(n,get,texture,cfg,t=2){
 let k=buildSet132(n,get,texture,cfg,t)
 family134(k)
 return processSet132(k,k.clip===undefined?'same':k.clip)
}
function refCheck132(n,get,texture,cfg,t){
 let r=design127(n,get,texture,cfg,t),b=get(t,'',1)
 verifyWriter(r.m,r.plan,b)
 return {plan:r.proof,regen:recheck67(r.plan,b),audit:geoaudit33(b)}
}
function clip127(f,g){
 let p=f,sign=Math.sign(ar(g))
 for(let i=0;i<3;i++){
   let a=g[i],b=g[(i+1)%3],out=[]
   for(let j=0;j<p.length;j++){
      let x=p[j],y=p[(j+1)%p.length],dx=ar([a,b,x])*sign,dy=ar([a,b,y])*sign
      if(dx>=0)out.push(x)
      if((dx<0)!==(dy<0))out.push(plus(x,sub(y,x),dx/(dx-dy)))
   }
   p=out
 }
 return p
}
function exposed127(m){
 let c=contact11(m),F=planes(m),S=scene32(m),same=0,opposite=0,visible=0,found=[],total=0
 for(let [i,j,dir,area]of c.examples){
   let f=F[i],g=F[j],u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),i1=(k+1)%3,i2=(k+2)%3
   let axes=v=>[v[i1],v[i2]]
   let P=clip127(f.xyz.map(axes),g.xyz.map(axes))
   if(!P.length)continue
   let a=[0,0,0];for(let p of P){a[i1]+=p[0]/P.length;a[i2]+=p[1]/P.length}
   a[k]=(f.w-dot(f.n,a))/f.n[k]
   let n=0,ex=null
   for(let el of [2,18,42,69])for(let az=0;az<360;az+=15){
      let v=camera34({origin:[0,0,0],az,el,w:20,W:8,H:8}).view
      if(dot(v,f.n)<.0001)continue
      total++
      if(S.intersect(a,v,200,h=>h.f!==i&&h.f!==j,.00004).i<0){n++;if(!ex)ex=[az,el]}
   }
   if(n){
      visible+=n;if(dir==='same')same++;else opposite++
      if(found.length<8)found.push([i,j,dir,area,n,ex,nd(a,5)])
   }
 }
 return {same,opposite,visible,total,found}
}
function aggregate127(...ms){
 let p=new Float64Array(ms.reduce((s,m)=>s+m.p.length,0)),t=new Int32Array(ms.reduce((s,m)=>s+m.t.length,0)),q=new Float64Array(t.length*2)
 let a=0,b=0
 for(let m of ms){
    p.set(m.p,a);q.set(m.q,b*2)
    for(let i=0;i<m.t.length;i++)t[b+i]=m.t[i]+a/3
    a+=m.p.length;b+=m.t.length
 }
 return {p,t,q}
}
function surface127(n,t,cfg){
 if(cfg.glass)return t<cfg.glass?'_Gls':null
 if(cfg.none)return null
 return '_Win'
}
function glass127(get,n,t,x,cfg){
 let l=surface127(n,t,cfg)
 return l?get(t,l,x):null
}
function check127(n,t,get,texture,cfg){
 let q=design127(n,get,texture,cfg,t),m=get(t,'',1);verifyWriter(q.m,q.plan,m)
 let R={plan:q.proof,regen:recheck67(q.plan,m)}
 if(t===2){
   R.exposure=[exposed127(q.m),exposed127(m)]
   let contact=contact11(m,.00002,q.proof.retained)
   R.contact={...contact,examples:contact.examples.slice(0,6)}
   R.chart=overlapReport34(m,q.proof.retained)
   R.chart_total=[overlapReport34(q.m),overlapReport34(m)]
   R.audit=[q.m,m].map(v=>geoaudit33(v))
   R.connected=[q.m,m].map(v=>physical122(v,.00001,5))
   R.side=[q.m,m].map(v=>fastViews111(v,sweep111(12,[2,18,39,75],cfg.w,cfg.origin,288,288),5))
 }else{
   let fs=planes(m),p=q.proof.retained
   let pair={same:0,opposite:0,examples:[]}
   for(let i=p;i<fs.length;i++){
     let f=fs[i],axis=f.n.map(Math.abs),k=axis.indexOf(Math.max(...axis)),xy=g=>g.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
     for(let j=0;j<i;j++){
       let g=fs[j]
       if(Math.abs(dot(f.n,g.n))<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<.00002))continue
       let a=overlap34(xy(f),xy(g))/axis[k]
       if(a>1e-7){
          let z=dot(f.n,g.n)>0?'same':'opposite';pair[z]++
          if(pair.examples.length<5)pair.examples.push([i,j,a])
       }
     }
   }
   R.contact=pair
 }
 return R
}
function range127(n,get,cfg){
 let {w,origin}=cfg
 let M=(t,s,trial)=>s?(glass127(get,n,t,trial,cfg)||{p:[],t:[],q:[]}):get(t,'',trial)
 let Q=switch123(M,sweep111(16,[4,21,48],w,origin,288,288))
 return {cameras:Q.cameras,stats:Q.stats}
}
function peak127(n,get,cfg){
 let near=get(0),groups=groups127(near,cfg.near),prior=scene32(near),rows=[]
 for(let [t,trial]of [[0,0],...(cfg.both?[[0,1]]:[]),[1,0],...(cfg.middle||cfg.both?[[1,1]]:[]),[2,0],[2,1]]){
   let m=get(t,'',trial),S=scene32(m),v=[]
   for(let g of groups){
     let U=[],C=[],miss=[],up=0,exterior=0
     for(let f of g.arr){
        if(f.n[2]<.001)continue
        for(let i=0;i<14;i++)for(let j=0;j+i<14;j++){
           let u=(i+.42)/14,b=(j+.23)/14,p=mix126(f.xyz,[1-u-b,u,b])
           let x=[p[0],p[1],p[2]+3],a=prior.intersect(x,[0,0,-1])
           up++
           if(a.i<0||Math.abs(a.d-3)>.00005)continue
           exterior++
           let h=S.intersect(x,[0,0,-1])
           if(h.i===-1){miss.push(p);continue}
           U.push(3-h.d)
           if(Math.abs(h.d-3)<.0001)C.push(h.i)
        }
     }
     let [a,b]=limits(g.arr.flatMap(f=>f.xyz.flat()))
     v.push({id:g.first,a,b,up,exterior,same_01mm:C.length,missing:miss.length,deviation:quant(U),over1cm:U.filter(x=>Math.abs(x)>.01).length,maxAbsolute:U.reduce((v,r)=>Math.max(v,Math.abs(r)),0)})
   }
   rows.push({t,trial,bounds:limits(m.p),rows:v})
 }
 return rows
}
function event127(n,t,get,cfg){
 let arr=[]
 for(let trial of t===2||t===1&&cfg.middle||cfg.both||cfg.windows?[0,1]:[0]){
   let m=get(t,'',trial),w=glass127(get,n,t,trial,cfg),windows=null
   if(w){
      let R=segments52(m,w)
      windows={name:w.f,tris:w.t.length/3,sha:w.sha,n:R.length,span:R.reduce((v,g)=>v+g.length,0),examples:R.slice(0,3)}
      if(surface127(n,t,cfg)==='_Win'){
         let S=windowSupport123(m,w,5)
         windows.support={...S,rows:S.rows.filter(v=>v[2]>0).slice(0,6).map(r=>r.map(v=>Number.isFinite(v)?v:null))}
      }
   }
   arr.push({trial,triangles:m.t.length/3,bounds:limits(m.p),sha:m.sha,windows})
 }
 return arr
}
function grade127(get,n,cfg,x){
 let A=(t,s,b)=>{
    let m=get(t,'',b),w=cfg.glass&&glass127(get,n,t,b,cfg)
    return w?aggregate127(m,w):m
 }
 return grade6(A,x)
}

function tasks127(n,get,texture,cfg){
 let tasks={far:()=>check127(n,2,get,texture,cfg),range:()=>range127(n,get,cfg),peak:()=>peak127(n,get,cfg)}
 for(let b of [0,1])tasks['grade'+b]=()=>grade127(get,n,cfg,b)
 for(let t of [0,1,2])tasks['model'+t]=()=>event127(n,t,get,cfg)
 if(cfg.middle||cfg.both)for(let t of cfg.both?[0,1]:[1])tasks['check'+t]=()=>refCheck132(n,get,texture,cfg,t)
 if(cfg.windows)tasks.windows=()=>[0,1,2].map(t=>verifyPane132(n,get,t,cfg))
 if(cfg.joints)for(let t of [0,1,2])tasks['joint'+t]=()=>edge134(n,get,t)
 if(cfg.focus)tasks.focus=()=>focus132(n,get,cfg)
 return tasks
}
function measure35(info,get,texture){
 const n=info.key.split('/')[1],cfg=info.config,run=tasks127(n,get,texture,cfg),stats={}
 for(let [key,f]of Object.entries(run))stats[key]=f()
 let q=design127(n,get,texture,cfg,2)
 if(q.proof.plates.length||q.transfer.length)for(let tag of tags127){
    let a=texture(tag),w=texture(tag,true),C=samples127(n,texture(tag,false,true),get(0),get(1))
    let {dst,proof}=paint127(tag,a,q,C)
    assert(w.W===a.W&&w.H===a.H&&w.c===a.c&&shaFile(w.colors)===proof.new_hash,'pixels '+tag)
    stats['chart'+tag]=proof
 }
 return stats
}
function importSet131(report,read){
 const name=report.base,final=report.final
 let X=read('settings.json',true),cfg=JSON.parse(str(X,0,X.length)),a=cfg.sharedAssets||{},seen=new Set,refs=0,total=0,images={}
 check35(cfg,report.size.rebuilt.trial.settings,'shared settings')
 assert(report.original['settings.json']===final['settings.json'])
 for(let [f,h]of Object.entries(final)){
    assert(!/[/\\]/.test(f)&&!seen.has(f.toLowerCase()),'ambiguous filename')
    seen.add(f.toLowerCase())
    if(f.endsWith('.fbx')){
       let q=report.source_readback[f]
       for(let p of q.images){
         assert(final[a[p]||p]&&/^[^/\\]+\.png$/.test(p),'relative image '+p)
         refs++
       }
       total++
    }
    if(f.endsWith('.png')){
       let d=read(f,true),q=chunks34(d)
       assert(d[0]===137&&str(d,1,3)==="PNG"&&q.W===q.H&&q.W>0&&!(q.W&(q.W-1))&&q.c&&d[24]===8&&!d[26]&&!d[27]&&!d[28],f)
       let n=(q.W*q.c+1)*q.H,z=zblock(q.z,n)
       assert(z.length===n,'raster data '+f)
       for(let i=0;i<q.H;i++)assert(z[i*(q.W*q.c+1)]<5,'PNG filter '+f)
       images[f]=[q.W,q.c]
    }
 }
 for(let [n,p]of Object.entries(a))assert(!final[n]&&images[p],'alias '+n)
 let hashes=[]
 for(let stem of [name,name+'_LOD1',name+'_LOD2']){
    assert(final[stem+'.fbx'],'missing LOD')
    for(let role of tags127){
       let f=stem+'_'+role+'.png';assert(images[a[f]||f],'texture '+f)
    }
    let w=stem+'_Win.fbx';if(final[w])hashes.push(report.changed[w]?.uv_sha256||report.source_readback[w].uv_sha)
 }
 assert(hashes.length===0||hashes.length===3&&new Set(hashes).size===1,'pane UV')
 return {meshes:total,refs,images,uniqueWindowSHA:hashes[0]||null}
}
function pair132(w,g){
 const P=m=>groupFaces(m).map(h=>({id:h.first,count:h.arr.length,n:h.arr[0].n,b:limits(h.arr.flatMap(f=>f.xyz.flat()))}))
 const p=P(w),q=P(g)
 const rows=p.map(a=>{
   let b=q.filter(t=>t.count===a.count&&dot(t.n,a.n)>.99999&&a.b.every((v,j)=>Math.hypot(...cross(a.n,sub(v,t.b[j])))<.00005))
   return {a,b}
 })
 return {p,q,rows,miss:rows.filter(r=>r.b.length!==1),unused:q.filter(t=>!rows.some(r=>r.b.includes(t)))}
}
function opposed129(m,remove,prec=.000004){
 let C=contact11(m).examples.filter(([i,j,s])=>s==='opposite'&&!remove.has(i)&&!remove.has(j))
 let wanted=new Set(C.flatMap(q=>q.slice(0,2))),G=patchGroups12(m,wanted)
 let parts=[...new Set(G.values())]
 for(let [i,j] of C){
    let a=G.get(i),b=G.get(j)
    if(a===b)continue
    a.hit.add(b);b.hit.add(a)
 }
 let rep=new Map(),tally={pairs:C.length,polygons:parts.length,duos:parts.filter(a=>a.other).length,originals:0,after:0,removed_m2:0,rescue:0,rescueArea:0,maxU:0,tiny:0}
 for(let w of parts){
   if(!w.hit.size)continue
   let {a,b,i,sg,points}=w
   let area=P=>P.slice(2).reduce((v,p,j)=>v+Math.hypot(...cross(sub(P[j+1].p,P[0].p),sub(p.p,P[0].p)))/2,0)
   function cut(P,u,v){
      let x=u.p,y=v.p,da=y[a]-x[a],db=y[b]-x[b],s=sg/Math.hypot(da,db)
      const d=p=>((p[b]-x[b])*da-(p[a]-x[a])*db)*s
      let left=[],right=[],D=P.map(q=>d(q.p)).map(r=>Math.abs(r)<prec?0:r)
      if(D.every(x=>x>=0))return [P,[]]
      if(D.every(x=>x<=0))return [[],P]
      for(let j=0;j<P.length;j++){
        let r=(j+1)%P.length,A=P[j],B=P[r]
        if(D[j]<=0)right.push(A)
        if(D[j]>=0)left.push(A)
        if(D[j]*D[r]>=0)continue
        let t=D[j]/(D[j]-D[r])
        let q={p:plus(A.p,sub(B.p,A.p),t),uv:plus(A.uv,sub(B.uv,A.uv),t)}
        left.push(q);right.push(q)
      }
      return [left,right]
   }
   function minus(P,Q){
      let R=P,off=[]
      for(let j=0;j<Q.length;j++){
         let [inside,outside]=cut(R,Q[j],Q[(j+1)%Q.length])
         if(inside.length<3)return [P]
         R=inside
         if(outside.length>2)off.push(outside)
      }
      if(area(R)<1.e-11)return [P]
      return off
   }
   let work=[points]
   for(let q of w.hit)work=work.flatMap(P=>minus(P,[...q.points].reverse()))
   let next=[]
   for(let P of work){
     let L=area(P)
     if(L<1.0e-9){tally.tiny+=L;continue}
     let T=tri8(P,w.f.n,w.sign,'trim')
     if(!T){T=adjust93(P,w.f.n,w.sign,'trim');if(T){tally.rescue++;tally.rescueArea+=L;tally.maxU=Math.max(tally.maxU,T.delta)}}
     if(!T){
        let base=P.reduce((s,q)=>add(s,q.uv),[0,0]).map(v=>v/P.length)
        let offset=[0,0]
        outer:for(let k of [1,2,3,4,6,8,15])for(let d of [0,-1,1,-2,2])for(let e of [0,-1,1,-2,2]){
          let f=[d/8192,e/8192],v=P.map(q=>({p:q.p,uv:add(plus(base,sub(q.uv,base),k),f)}))
          if(v.some(q=>q.uv.some(x=>x<0||x>1)))continue
          T=tri8(v,w.f.n,w.sign,'trim')
          if(T){tally.maxU=Math.max(tally.maxU,...v.map((q,j)=>Math.hypot(...sub(q.uv,P[j].uv))));break outer}
        }
        tally.rescue++;tally.rescueArea+=L
        if(!T&&L<=.0000001){tally.tiny+=L;continue}if(!T)throw Error('trim '+w.ix+' '+JSON.stringify([L,P]))
     }
     next.push(...T.out)
   }
   tally.originals+=w.other?2:1;tally.after+=next.length
   tally.removed_m2+=w.area-work.reduce((a,P)=>a+area(P),0)
   rep.set(w.f.f,next)
   if(w.other)rep.set(w.other.f,[])
 }
 return {rep,tally}
}
function upperBay134(k){
 let {n,m,F,A,C,Q,source,get,swatches,context}=k
 let sides=n==="BeecherHall"?[2289,2943]:[2582,3236]
 let G=groupFaces(m).filter(g=>g.count===58)
 assert(G.length===2)
 let info=[]
 for(let [i,g]of G.entries()){
    let a=source(1,[sides[i]]),[l,h]=limits(g.arr.flatMap(f=>f.xyz.flat())),s=i?1:-1
    let x=i?h[0]:l[0],zone=g.arr.filter(f=>s*f.n[0]>.9999&&Math.abs(f.xyz[0][0]-x)>.01)
    let front=a.filter(f=>s*f.n[0]>.9999&&Math.abs(f.xyz[0][0]-x)<.0001)
    let [b,t]=limits(zone.flatMap(f=>f.xyz.flat()))
    assert(zone.length===6&&Math.abs((x-b[0])*s-.115)<.00001&&front.length,'backing')
    let P=[]
    for(let f of g.arr){
      if(f.xyz.some(p=>Math.abs(p[0]-x)>.2))continue
      Q.push(f.f);P.push(f.f)
    }
    assert(P.length===50)
    let box=(X,a,b)=>[[X,a[1],a[2]],[X,b[1],a[2]],[X,b[1],b[2]],[X,a[1],b[2]]]
    let L=box(x,l,h),M=box(x,b,t),N=box(b[0],b,t)
    let points=new Map()
    for(let f of g.arr)for(let [j,p]of f.xyz.entries())points.set(nd(p,4).join(','),f.v[j])
    let V=p=>{let j=points.get(nd(p,4).join(','));assert(j!==undefined,'corner '+p);return j}
    function quad(U,count,norm){
       let face=U.map(p=>p)
       if(dot(cross(sub(face[1],face[0]),sub(face[2],face[0])),norm)<0)face.reverse()
       let material='bay'+i+'_'+count
       swatches[material]=front
       for(let ind of [[0,1,2],[0,2,3]])A.push({xyz:ind.map(j=>face[j]),v:ind.map(j=>V(face[j])),material})
    }
    let normals=[[0,0,1],[0,-1,0],[0,0,-1],[0,1,0]]
    for(let j=0;j<4;j++){
       let e=(j+1)%4
       quad([L[j],L[e],M[e],M[j]],j,[s,0,0])
       quad([M[j],M[e],N[e],N[j]],j+4,normals[j])
    }
    quad(N,8,[s,0,0])
    info.push({id:g.first,displaced:0,removed:P.length,added:18,back:[b,t]})
 }
 context.bays=info
}
function pots134(k){
 let {m,n,t,source,cfg,get,take,context,A,swatches}=k
 let rows=[]
 for(let i of cfg.near){
    let F=source(0,[i]),[l,h]=limits(F.flatMap(f=>f.xyz.flat()))
    let V=t===2&&n==='KellyHall'?F.filter(f=>f.n[2]>-.9):F
    let U=V.length,Y=F.filter(f=>f.n[2]<-.9)
    let S=scene32(m),measure=[]
    for(let f of Y)for(let p of f.xyz){
       let hit=S.intersect(plus(p,[0,0,.10],1),[0,0,-1],.2)
       assert(hit.i>=0&&Math.abs(hit.d-.09)<.0012,'seat '+n+' '+i+' '+hit.d)
       measure.push(.1-hit.d)
    }
    assert(U===20||U===16)
    let tag='pot'+i
    if(t===2)swatches[tag]=V
    for(let f of V)A.push({xyz:f.xyz,uv:t===2?null:f.uv,v:f.v.map(q=>q+5e7),material:tag})
    rows.push({i,U,measure})
 }
 context.pots=rows
}
function family134(k){
 let {n,t}=k
 k.clip=false;toe134(k)
 if(n==='FosterHall'){
   if(t!==2)return tower134(k)
   let {F,C,context}=k,center=[-2.8375,-35.8,2.30],signs=[]
   assert(t===2&&F.length===497)
   for(let i=485;i<=496;i++){
      let f=F[i],sign=dot(f.n,sub(f.xyz[0],center))
      signs.push(sign);assert((i<=494?-1:1)*sign>.08,'winding '+i)
      if(sign<0){
         let tri={}
         for(let l of ['xyz','v','uv'])tri[l]=[0,2,1].map(j=>f[l][j])
         C.set(f.f,[tri])
      }
   }
   context.slab={center,signs}
   cap134(k)
   return
 }
 if(t===2&&['KellyHall','GreenHall'].includes(n))capEdges134(k)
 if(n==='GreenHall'&&t===2)return green134(k)
 if(n==='GreenHall'){plinth134(k);reveals134(k)}
 if(t===2&&n!=='GreenHall'){upperBay134(k);trim134(k)}
 if(n==='KellyHall')kelly134(k)
 if(n==='BeecherHall'){beecher134(k);abut134(k)}
 if(t>0)pots134(k)
}
function slice134(group,s,planes){
 let out=[]
 for(let f of group.arr){
   let P=f.xyz.map((p,i)=>({p,u:f.uv[i]}))
   for(let [axis,value,direction] of planes){
      let R=[]
      for(let [i,x]of P.entries()){
         let y=P[(i+1)%P.length],u=(x.p[axis]-value)*direction,v=(y.p[axis]-value)*direction
         if(u>=0)R.push(x)
         if((u<0)!==(v<0)){
            let a=u/(u-v)
            R.push({p:plus(x.p,sub(y.p,x.p),a),u:plus(x.u,sub(y.u,x.u),a)})
         }
      }
      P=R
   }
   for(let j=1;j<P.length-1;j++){
      let p=[P[0],P[j],P[j+1]]
      out.push({xyz:p.map(v=>plus(v.p,group.arr[0].n,s)),uv:p.map(v=>v.u),section:'pane'+group.first})
   }
 }
 return out
}
function split134(g,s,cuts,u=2){
 let [a,b]=limits(g.arr.flatMap(f=>f.xyz.flat())),norm=g.arr[0].n
 let k=Math.abs(norm[0])>.99?1:0
 let left=g.arr.flatMap(f=>f.xyz).find(p=>Math.abs(p[k]-a[k])<.000005),right=g.arr.flatMap(f=>f.xyz).find(p=>Math.abs(p[k]-b[k])<.000005)
 let l=a[k],r=b[k],low=a[2],top=b[2],out=[]
 function sample(x,z){
    let p=plus(left,sub(right,left),(x-l)/(r-l));p[2]=z
    let uv
    for(let f of g.arr){let h=factors126(f.xyz,p);if(h){uv=mix126(f.uv,h);break}}
    if(!uv){
        for(let f of g.arr)for(let [i,m]of f.xyz.entries())if(Math.hypot(...sub(m,p))<.000015){p=m;uv=f.uv[i]}
    }
    assert(uv,'UV '+g.first+' '+x+' '+z)
    return [plus(p,norm,s),uv]
 }
 for(let [x,y,z,h]of cuts(l,r,low,top)){
    if(x==null)x=l;if(y==null)y=r;if(z==null)z=low;if(h==null)h=top
    assert(y>x+.00002&&h>z+.00002&&x>=l-.00001&&y<=r+.00001&&z>=low-.00001&&h<=top+.00001,'inset '+[x,y,z,h,l,r,low,top])
    let A=[[x,z],[y,z],[y,h],[x,h]].map(v=>sample(...v))
    if(dot(cross(sub(A[1][0],A[0][0]),sub(A[2][0],A[0][0])),norm)<0)A.reverse()
    for(let v of [[0,1,2],[0,2,3]])out.push({xyz:v.map(i=>A[i][0]),uv:v.map(i=>A[i][1]),section:'pane'+g.first})
 }
 return out
}
function wingPane134(n,get,t,cfg){
 let N=get(0,'_Win'),m=get(t,'_Win'),lift=[],report=[]
 if(n==='BeecherHall'){
   let F=planes(m)
   for(let f of planes(N)){
      let q=F[f.f]
      assert(dot(q.n,f.n)>.9998&&q.xyz.every((p,i)=>Math.hypot(...cross(f.n,sub(p,f.xyz[i])))<.00005),'order')
      let a=Math.abs(Math.abs(f.n[0])-.5195)<.002&&Math.abs(Math.abs(f.n[1])-.85446)<.002
      if(f.f===1549){assert(dot(f.n,beeNormal134(f.n))>.9999&&f.area<.00006);a=true}
      lift.push({xyz:a?q.xyz.map(p=>plus(p,beeNormal134(f.n),.192)):q.xyz,v:f.v,uv:f.uv})
   }
   return {m,lift,report}
 }
 let P=pair132(N,m),G=groupFaces(N)
 assert(!P.miss.length&&!P.unused.length,'match')
 for(let [i,g]of G.entries()){
    let {a,b:[b]}=P.rows[i],s=dot(a.n,sub(b.b[0],a.b[0])),h=g.first
    let L
    if(n==='GreenHall'){
       if(Math.abs(a.n[0])>.74&&Math.abs(a.n[0])<.8){
         let left=a.n[0]<0
         L=split134(g,s,()=>left?[[null,-2.00005]]:[[11.50005,null]])
       }else if(h===232)L=split134(g,s,()=>[[null,null,null,4.12495],[14.60005,null,4.12495,null]])
       else if(h===234)L=split134(g,s,()=>[[null,null,null,4.12495],[null,10.99995,4.12495,null]])
    }
    if(n==='KellyHall')L=kellyCut134(g,t,s,kinfo134(n))
    if(!L)L=g.arr.map(f=>({xyz:f.xyz.map(p=>plus(p,a.n,s)),uv:f.uv,v:f.v}))
    else report.push([g.first,b.id,s,L.length])
    lift.push(...L)
 }
 return {m,lift,report}
}
function verifyPane132(n,get,t,cfg){
 let {m,lift,report}=wingPane134(n,get,t,cfg),b=get(t,'_Win',1)
 if(b.sha!==m.sha)verifyWriter(m,lift,b)
 return {report,audit:geoaudit33(b),regen:recheck67(lift,b)}
}
function focus132(n,get,cfg){
 let d={}
 if(n==='KellyHall'||n==='GreenHall')d.cropped=[0,1,2].map(t=>maskedAreas134(n,get,t,cfg))
 if(n==='KellyHall'||n==='GreenHall'){
    d.solo=[0,1].map(t=>[0,1].map(x=>fastViews111(get(t,'',x),sweep111(12,[2,18,39,75],cfg.w,cfg.origin,288,288),8)))
 }
 if(n==='FosterHall'){
    d.facing=[0,1].map(x=>{
      let m=get(2,'',x),F=planes(m),C=[-2.8375,-35.8,2.3],faces=F.filter(f=>f.xyz.every(p=>p[0]>-2.93&&p[0]<-2.74&&p[1]>-36.86&&p[1]<-34.74&&p[2]<4.21)).map(f=>dot(f.n,sub(f.xyz[0],C)))
      let v=fastViews111(m,sweep111(24,[1,14,30,60],6,C,272,272),6)
      let extent=fastViews111(m,sweep111(24,[1,12,27,50,72],52,cfg.origin,576,576),16)
      let {rows,...support}=windowSupport123(m,get(2,'_Win',x),9)
      let close=fastViews111(m,sweep111(36,[2,16,34,66],52,cfg.origin,512,512),12)
      return {faces,v,extent,close,support}
    })
 }
 return d
}
function kinfo134(n){
 return {step:.192}
}
function kellyCut134(g,t,s,info){
 let f=g.arr[0]
 let i=g.first
 if([38,54,116,132].includes(i))return split134(g,s,()=>[[null,-21.98915]])
 if([40,56,114,130].includes(i))return split134(g,s,()=>[[-18.21085,null]])
 if([70,72,146,148].includes(i))return split134(g,s,()=>[[null,null,null,13.45994]])
 if(Math.abs(f.n[0])>.51&&Math.abs(f.n[0])<.53){
    let v=info.step
    return g.arr.map(a=>({xyz:a.xyz.map(p=>plus(p,f.n,s+v)),uv:a.uv,v:a.v}))
 }
}
function kelly134(k){
 let {m,F,A,C,Q,t,n,get,context}=k
 let V=[]
 let G=groupFaces(get(0,'_Win')).filter(g=>Math.abs(Math.abs(g.arr[0].n[0])-.5195)<.001)
 assert(G.length===8,'chamfer')
 for(let g of G){
    let n=g.arr[0].n,w=g.arr[0].w
    for(let p of g.arr.flatMap(f=>f.xyz))V.push({p:plus(p,n,-.006),n})
 }
 let count=0,moved=new Set
 function transpose(p){
    if(p[2]<5.94||p[2]>12.06||p[1]<-21.7||p[1]>-18.5)return p
   let x=Math.abs(p[0]-5.25)-6.25, y=Math.abs(p[1]+20.1)
   if(t<2&&Math.abs(x-.63634)<.00002&&Math.abs(y-.69388)<.00003)return [p[0]+(p[0]<5?.119:-.119),p[1]+(p[1]<-20.1?-.07235:.07235),p[2]]
   if(t<2&&((Math.abs(x-.66044)<.00007&&Math.abs(y-1.147)<.001)||(Math.abs(x-.028)<.0006&&Math.abs(y-1.532)<.001))){
      let v=V.find(r=>Math.sign(r.n[1])===Math.sign(p[1]+20.1)&&Math.sign(r.n[0])===Math.sign(p[0]-5.25))
      return plus(p,v.n,kinfo134(n).step*.625)
   }
    for(let [i,v]of V.entries()){
       let d=sub(p,v.p)
       if(Math.abs(d[0])+Math.abs(d[1])+Math.abs(d[2])>.00006)continue
       moved.add(i);count++
       return plus(p,v.n,kinfo134(n).step)
    }
    return p
 }
 for(let f of F){
    let x=f.xyz.map(transpose)
    if(x.some((v,i)=>v!==f.xyz[i]))C.set(f.f,[{xyz:x,uv:f.uv,v:f.v}])
 }
 if(t===0){
   let ids=[5205,5229,7070,5720,5744,7118,5140,5164,7064,5655,5679,7112,1817,1841,3247,2333,2357,3295,1882,1906,3253,2398,2422,3301]
   let count=0,x=0
   for(let g of groups127(m,ids)){
      let d=1.665
      for(let f of g.arr){
         let inner=p=>Math.abs(p[1]+20.1)<d
         if(f.xyz.every(inner)&&Math.abs(f.n[1])<.99995){Q.push(f.f);count++;continue}
         if(!f.xyz.some(inner))continue
         let xyz=f.xyz.map(p=>inner(p)?[p[0],-20.1+Math.sign(p[1]+20.1)*d,p[2]]:p)
         C.set(f.f,[{xyz,uv:f.uv,v:f.v}]);x++
      }
   }
   context.rails={ids,count,x}
 }
 context.chamfer={count,vertices:moved.size}
}
function maskedAreas134(n,get,t,cfg){
 let b=get(t,'',1),m=get(t,'_Win'),S=scene32(b),w=get(t,'_Win',1),N=get(0,'_Win'),r=pair132(N,m)
 let G=groupFaces(m),groups=groupFaces(N),rows=[]
 for(let [i,g] of groups.entries()){
    let list,norm=g.arr[0].n,h=g.first
    if(n==='GreenHall'&&Math.abs(norm[0])>.74&&Math.abs(norm[0])<.8)list=a=>norm[0]<0?a[0]>-2.00005:a[0]<11.50005
    if(n==='GreenHall'&&h===232)list=a=>a[1]<14.60005&&a[2]>4.12495
    if(n==='GreenHall'&&h===234)list=a=>a[1]>10.99995&&a[2]>4.12495
    if(n==='KellyHall'){
       if([38,54,116,132].includes(h))list=a=>a[1]>-21.98915
       if([40,56,114,130].includes(h))list=a=>a[1]<-18.21085
       if([70,72,146,148].includes(h))list=a=>a[2]>13.45994
    }
    if(!list)continue
    let a=r.rows[i].a,o=dot(norm,sub(r.rows[i].b[0].b[0],a.b[0]))
    let front=0,miss=0,backing=0,furthest=0,bound=[],first=[]
    for(let f of g.arr)for(let j=0;j<52;j++)for(let k=0;k+j<52;k++){
       let u=(j+.363)/52,v=(k+.28)/52
       let x=mix126(f.xyz,[1-u-v,u,v])
       if(!list(x))continue
       let p=plus(x,norm,o)
       let q=S.intersect(p,norm,50,r=>dot(r.n,norm)>.00002,.000001)
       if(q.i<0){
          let b=S.intersect(p,mul(norm,-1),.08,r=>dot(r.n,norm)>.999,.000001)
          if(b.i>=0){backing++;furthest=Math.max(furthest,b.d)}else{if(first.length<2)first.push(p);miss++}
          bound.push(p)
       }else front++
    }
    rows.push({h,front,miss,backing,furthest,range:bound.length?limits(bound.flat()):null,first})
 }
 return rows
}
function trim134(k){
 let {n,F,C,m,source,context}=k
 let mods=new Map
 if(n==='KellyHall'){
   for(let f of source(2,[62,74,80]))for(let [i,p]of f.xyz.entries())mods.set(f.v[i],[p[0],p[1]+(p[1]<-20?.0012:-.0012),p[2]])
 }else if(n==='BeecherHall'){
   let z=F[7].xyz[1][2]
   for(let [i,p]of F[9].xyz.entries())if(Math.abs(p[2]-z)<.00003)mods.set(F[9].v[i],[p[0],p[1],z])
 }
 for(let f of F){
    if(f.n[2]>-.7||f.n[2]<-.95)continue
    if(!f.xyz.every(p=>p[2]>4.7999&&p[2]<5.5001))continue
    for(let [i,p]of f.xyz.entries())mods.set(f.v[i],nd(p,4))
 }
 let total=0
 for(let f of F){
    if(!f.v.some(i=>mods.has(i)))continue
    let xyz=(C.get(f.f)?.[0].xyz||f.xyz).map((p,i)=>mods.get(f.v[i])||p)
    C.set(f.f,[{xyz,uv:f.uv,v:f.v}]);total++
 }
 context.returns=total
}
function beecher134(k){
 let {n,t,F,C,m,context}=k
 let G=F.filter(f=>Math.abs(Math.abs(f.n[0])-.5195)<.001&&Math.abs(Math.abs(f.n[1])-.85446)<.001&&f.xyz.every(p=>p[2]>5.94&&p[2]<12.06)&&f.area>.5)
 assert(G.length===16,'bay')
 let v=new Map()
 for(let f of G)for(let p of f.xyz){
    let key=nd(p,4).join('/')
    v.set(key,beeNormal134(f.n))
 }
 let count=0
 for(let g of F){
    let xyz=g.xyz.map(p=>{
       if(p[2]<5.94||p[2]>12.06)return p
       let q=v.get(nd(p,4).join('/'))
       if(q){count++;return plus(p,q,.192)}
       let x=Math.abs(p[0]-3.95)-6.5,y=Math.abs(p[1]-41.75)
       if(t<2&&Math.abs(x-.63634)<.00026&&Math.abs(y-.69388)<.0003)return [p[0]+(p[0]<3.95?.119:-.119),p[1]+(p[1]<41.75?-.07235:.07235),p[2]]
       return p
    })
    if(xyz.some((p,j)=>p!==g.xyz[j]))C.set(g.f,[{xyz,v:g.v,uv:g.uv}])
 }
 context.chamfer={count,corners:v.size}
}
function beeNormal134(n){return [Math.sign(n[0])*.519514,Math.sign(n[1])*.854462,0]}
function green134(k){
 let {m,n,t,context,C,Q,F,A,source,solid,swatches,cfg,remove}=k
 let S=scene32(m),spots=[]
 function confirm(ids){
    for(let i of ids){
       let f=F[i],d=0,min=Infinity
       for(let j=0;j<=14;j++)for(let l=0;j+l<=14;l++){
          let p=mix126(f.xyz,[(14-j-l)/14,j/14,l/14])
          for(let s of [-1,1]){
             let v=mul(f.n,s),h=S.intersect(p,v,40,q=>dot(q.n,v)>.00001,.000005)
             if(h.i>=0)d++
             min=Math.min(min,h.d)
          }
       }
       spots.push({i,d,min})
       Q.push(i)
    }
 }
 confirm([56,62,68,74,113,118,28,29])
 for(let i of [184,224,264,304]){
    let [a,b]=limits(source(2,[i]).flatMap(f=>f.xyz.flat())),y=(a[1]+b[1])/2
    let [p,q]=limits(source(2,[i+12]).flatMap(f=>f.xyz.flat())),x=(a[0]+b[0])/2
    let tag='finial'+i
    let R=source(1,[cfg.mid[(i-184)/40]])
    swatches[tag]=R
    remove([i,i+12])
    let X=i<250?a[0]:b[0],X1=i<250?b[0]:a[0]
    solid([[X,y],[X1,a[1]],[X1,b[1]]],a[2],b[2],2,tag)
    solid([[p[2],x],[q[2],p[0]],[q[2],q[0]]],p[1],q[1],1,tag)
 }
 let pots=[]
 for(let i of cfg.near){
    let U=source(0,[i]),[a,b]=limits(U.flatMap(f=>f.xyz.flat())),tag='pot'+i
    swatches[tag]=U
    let base=[[a[0],a[1]],[a[0],b[1]],[b[0],b[1]],[b[0],a[1]]],j=A.length
    solid(base,a[2],b[2],2,tag)
    let W=A.splice(j),Y=W.filter(f=>f.xyz.some(p=>p[2]>a[2]+.00002)),d=[]
    for(let p of base){
       let s=S.intersect([...p,a[2]+.08],[0,0,-1],.12)
       assert(s.i>=0&&s.d<.075&&s.d>.065)
       d.push(.08-s.d)
    }
    assert(Y.length===10);A.push(...Y);pots.push({i,d,a,b})
 }
 Object.assign(context,{spots,pots})
}
function cap134(k){
 let {F,Q,C,A,m,context,source,get,t,n,swatches}=k
 let omit=[54,60,76,82,353,354,361,381,421,422,425,426,487,492],barriers=[],stitched=[],ends=[]
 Q.push(...omit)
 let S=scene32(m)
 for(let i of omit){
   let f=F[i],count=0,taken=0,least=500
   for(let j=0;j<=13;j++)for(let k=0;k+j<=13;k++){
      let p=mix126(f.xyz,[(13-j-k)/13,j/13,k/13])
      for(let s of [1,-1]){
          let d=mul(f.n,s)
          let h=S.intersect(p,d,70,q=>!omit.includes(q.f)&&dot(d,q.n)>.00001,.00002)
          if(h.i>=0){taken++;least=Math.min(h.d,least)}
          count++
      }
   }
   barriers.push({i,count,taken,least})
 }
 for(let f of F){
   let p=f.f
   if((p>=18&&p<=32)||p===429){
      let b=p<26?19.5:18.299999999999997
      let xyz=f.xyz.map(([x,y,z])=>[x,y,Math.abs(z-b)<.00004?b:z])
      if(p===429){
        for(let i of [0,2]){
          let a=f.xyz[1],edge=i?F[30].xyz[0]:F[31].xyz[1]
          xyz[i][1]=a[1]+(edge[1]-a[1])*(a[2]-19.5)/(a[2]-b)
        }
      }
      C.set(p,[{xyz,uv:f.uv,v:f.v}])
   }
   if([284,285,288,289].includes(p)){
      let xyz=f.xyz.map(([x,y,z])=>[x,y,z>19.44?19.5:z])
      C.set(p,[{xyz,v:f.v,uv:f.uv}])
   }
   if(p>=88&&p<130){
      let changed=false
      let xyz=f.xyz.map(([x,y,z])=>{


         if(p<130&&z<24.31){
            z-=.0005;changed=true
         }
         return [x,y,z]
      })
      if(changed){
         C.set(p,[{xyz,uv:f.uv,v:f.v}])
         stitched.push(p)
      }
   }
 }
 for(let i=433;i<=436;i++){
    let f=F[i],P=f.xyz[2],y=i<=434?-48.15:-36.55
    let foot=[P[0],y,f.xyz[0][2]],h=(y-f.xyz[0][1])/(P[1]-f.xyz[0][1]),T=[]
    let uv=mix126(f.uv,[(1-h)/2,(1-h)/2,h])
    for(let j=0;j<3;j++){
       let s=[j,(j+1)%3]
       T.push({xyz:[...s.map(v=>f.xyz[v]),foot],uv:[...s.map(v=>f.uv[v]),uv],v:[...s.map(v=>f.v[v]),400000+i]})
    }
    C.set(i,T)
    ends.push({i,foot,h})
 }
 for(let [f,sign]of [[409,1],[419,-1]]){
    let [a,b]=limits(F.slice(f,f+10).flatMap(q=>q.xyz.flat())),x=sign===1?a[0]:b[0],z=limits(F[1].xyz.flat())[1][2]
    let X=[[x,a[1],z],[x,b[1],z],[x,b[1],b[2]],[x,a[1],b[2]]]
    if(sign<0){
       let [p,q]=C.get(429)[0].xyz
       let right=plus(p,sub(q,p),(b[1]-p[1])/(q[1]-p[1]))
       let top=plus(p,sub(q,p),(b[2]-p[2])/(q[2]-p[2]))
       assert(top[1]>a[1]&&right[2]>z)
       A.push({xyz:[right,X[2],top],v:[504200,504201,504202],material:'joint'})
       context.throat=[right,X[2],top]
       continue
    }
    if(sign===1)X.reverse()
    for(let q of [[0,1,2],[0,2,3]])A.push({xyz:q.map(i=>X[i]),v:q.map(i=>500000+10*f+i),material:'joint'})
 }
 let B=get(1),R=scene32(B),r=[]
 for(let y=-44;y<-38.8;y+=.32)for(let z=19.62;z<21.85;z+=.26){
   let p=R.intersect([20,y,z],[-1,0,0],6.3,f=>f.n[0]>.9)
   if(p.i>=0)r.push(p.f)
 }
 assert(r.length>0,'joint material')
 swatches.joint=r
 let point=source(1,[4298])
 let side=point.filter(f=>f.n[2]>-.5)
 assert(side.length===16)
 swatches.stem=point
 for(let f of side)A.push({xyz:f.xyz,v:f.v.map(i=>600000+i),material:'stem'})
 for(let i=455;i<465;i++)Q.push(i)
 A.push(...A.splice(0,3))
 recess134(k)
 context.west={barriers,stitched,ends,material:r.length}
}
function tower134(k){
 let {m,F,A,context,t}=k,S=scene32(m)
 let ids=t?[4001,4131,9895,10059]:[12927,13357,30430,30894]
 let f=ids.map(i=>F[i])
 let P=[f[0].xyz[0],f[1].xyz[0],f[2].xyz[1],f[3].xyz[1],f[3].xyz[2]]
 let U=P.map(v=>[.03+.32*(v[0]-14.25),.24+.132*(v[1]+48.8)])
 let sig=P.map(p=>nd(p,5)),control=[],area=0,low=3,high=-1
 for(let [j,face]of f.entries()){
    let a=face.xyz[j<2?0:1],b=face.xyz[j<2?1:2],d=unit(sub(b,a))
    for(let p of [P[j],P[j+1]]){
       let dist=Math.hypot(...cross(sub(p,a),d))
       assert(dist<.000008,'edge '+dist)
       control.push(dist)
    }
 }
 for(let i=1;i<4;i++){
    let q=[0,i+1,i],xyz=q.map(i=>P[i])
    area-=ar(xyz)/2
    for(let j=0;j<31;j++)for(let l=0;l+j<31;l++){
      let u=(j+.33)/31,v=(l+.37)/31,p=mix126(xyz,[1-u-v,u,v])
      let h=S.intersect([p[0],p[1],-1],[0,0,1],4),b=S.intersect([p[0],p[1],-1],[0,0,1],4,null,1.39)
      assert(h.i>=0&&h.d>1.05&&b.i>=0&&Math.abs(b.d-1.4)<.0001,'tower basement '+h.i+' '+p)
      low=Math.min(low,h.d-1);high=Math.max(high,h.d-1)
    }
    A.push({xyz,uv:q.map(i=>U[i]),v:q.map(i=>900000+i)})
 }
 context.tower={ids,sig,control,area,low,high,probes:3*31*16}
}
function plinth134(k){
 let {m,F,A,context,t}=k,S=scene32(m),cases=[]
 let sectors=t?[[9517,1,9957,0],[10949,0,11389,1]]:[[28753,1,30193,0],[33121,0,34561,1]]
 for(let [i,[ia,a,ib,b]]of sectors.entries()){
   let x=i?11.5:-2,y=i?11.800000190734863:-2.3000001907348633
   let point=(id,j,x)=>{
     let f=F[id],p=f.xyz[j],q=f.xyz[(j+1)%3],h=(x-p[0])/(q[0]-p[0])
     assert(h>0&&h<1&&p[2]<.0001&&q[2]<.0001)
     return plus(p,sub(q,p),h)
   }
   let P=[point(ia,a,x),point(ia,a,y),point(ib,b,y),point(ib,b,x)]
   if(i)P.reverse()
   let area=0,min=100,max=0,samples=0
   for(let q of [[0,1,2],[0,2,3]]){
     let xyz=q.map(j=>P[j])
     assert(ar(xyz)<0)
     area-=ar(xyz)/2
     for(let j=0;j<60;j++)for(let u=0;u+j<60;u++){
        let p=mix126(xyz,[1-(j+u+.71)/60,(j+.31)/60,(u+.4)/60])
        let h=S.intersect([p[0],p[1],-1],[0,0,1],29)
        assert(h.i>=0&&h.d>1.05,'base '+h.i+' '+p)
        min=Math.min(min,h.d-1);max=Math.max(max,h.d-1)
        samples++
     }
     A.push({xyz,uv:xyz.map(p=>[.1+.23*Math.abs(p[0]-x),.05+(p[1]-10)*.075]),v:q.map(j=>700000+4*i+j)})
   }
   cases.push({ia,ib,area,min,max,samples,P})
 }
 context.base=cases
}
function reveals134(k){
 let {t,m,C,F,context}=k
 let start=t?12902:35194,mid=t?12930:35222
 let left=t?12908:35200,right=t?12918:35210
 let changes=[],width=0
 for(let i=start;i<mid+4;i++){
    let f=F[i]
    let half=i===left||i===left+1||i===right||i===right+1
    let pane=i>=mid
    let xyz=f.xyz.map(([x,y,z])=>{
       if(!t&&i<35218&&Math.abs(Math.abs(y-12.8)-1.223)<.00001)y=y<12.8?11.625:13.975
       if(half&&Math.abs(x+2.496)<.00001)x=-3.295
       if(pane&&Math.abs(x+3.295)<.00001)x=-2.496
       return [x,y,z]
    })
    if(!xyz.some((p,j)=>Math.hypot(...sub(p,f.xyz[j]))>.000001))continue
    let uv=f.uv
    if(half||pane){
       let j=pane?(i<mid+2?mid:mid+2):i<right?left:right
       let r=F.slice(j,j+2)
       uv=xyz.map(([x,y,z])=>{
          let p=[x,f.xyz[0][1],z]
          for(let u of r){
             let q=factors126(u.xyz,p)
             if(q)return mix126(u.uv,q)
          }
          throw Error("portal uv "+i)
       })
    }
    C.set(i,[{xyz,uv,v:f.v}])
    changes.push(i)
 }
 context.portal={changes,shoulders:[11.625,13.975],side:[-3.617,-3.295],back:[-2.496,-2.494]}
}
const wingKeys134=['FosterHall','KellyHall','GreenHall','BeecherHall']
const divs134=[[-32.9,-1,11.5],[-7.3,-1,11.5],[32.9,-2,10.45]]
function edge134(n,get,t){
 let k=wingKeys134.indexOf(n),m=get(t,'',1),S=scene32(m),rows=[]
 for(let i of [k-1,k]){
    if(!divs134[i])continue
    let [y,l,h]=divs134[i],sign=k>i?1:-1
    let test=[]
    for(let dy of [.00012,.001,.008,.022,.06,.125,.24]){
       let at=y+dy*sign,roof=[],floor=[],outer=[[],[]],above=0,low=0,voids=0,probes=0
       for(let q=0;q<244;q++){
          let x=l+(q+.357)*(h-l)/244
          let a=S.intersect([x,at,36],[0,0,-1],39,f=>f.n[2]>.0002)
          let b=S.intersect([x,at,-2],[0,0,1],39,f=>f.n[2]<-.0002)
          if(a.i>=0){roof.push(36-a.d);if(36-a.d>15.9)above++}
          if(b.i>=0){floor.push(b.d-2);if(b.d-2<.05)low++}
          let z=.02+(q+.423)*16.42/244
          for(let j=0;j<2;j++){
             let s=j?1:-1
             let u=S.intersect([s*24,at,z],[-s,0,0],32,f=>f.n[0]*s>.0002)
             if(u.i<0)voids++
             else outer[j].push(s*(24-u.d))
          }
          probes++
       }
       let summarize=a=>a.length?{n:a.length,span:[Math.min(...a),Math.max(...a)],mean:a.reduce((v,x)=>v+x,0)/a.length}:null
       test.push({dy,probes,above,low,voids,roof:summarize(roof),floor:summarize(floor),sides:outer.map(summarize)})
    }
    rows.push({k,i,y,sign,test})
 }
 return rows
}
function combine134(access,b,width=560){
 let items=wingKeys134.map(n=>access(n)),chunks=items.flatMap(get=>[get(2,'',b),get(2,'_Win',b)])
 let m=aggregate127(...chunks),[a,z]=limits(m.p),O=mul(plus(a,z,1),.5),w=1.05*Math.hypot(...sub(z,a))
 let ring=fastViews111(m,sweep111(12,[2,21,45,69],w,O,width,width),8)
 let pairs=divs134.map(([y,l,h],i)=>{
   let p=aggregate127(...chunks.slice(2*i,2*i+4)),Q=[(l+h)*.5,y,10.8]
   let screen=fastViews111(p,sweep111(8,[2,25,60],34,Q,384,384),8)
   let body=aggregate127(chunks[2*i],chunks[2*i+2]),at=chunks[2*i].t.length/3
   let contacts=contact11(body).examples.filter(([f,g])=>f<at&&g>=at)
   let paired={same:contacts.filter(c=>c[2]==='same').length,opposite:contacts.filter(c=>c[2]==='opposite').length,first:contacts.slice(0,5)}
   return {i,screen,paired}
 })
 let r=fastViews111(m,sweep111(8,[2,21],w,O,480,480),6)
 return {b,ring,pairs,r}
}
function capEdges134(k){
 let {m,F,C,n,t,context}=k
 let count=0
 for(let f of F){
    if(n==='GreenHall'&&f.f>=30||n==='KellyHall'&&f.f>=6)continue
    let xyz=f.xyz.map(([x,y,z])=>{
       if(n==='GreenHall'&&Math.abs(z-18.6)<.0001){
          if(Math.abs(y+7.3)<.0001||Math.abs(y-32.9)<.0001){
             let a=y<0?F[30]:F[32]
             z=Math.min(...a.xyz.map(p=>p[2]));count++
          }
       }
       if(n==='KellyHall'&&Math.abs(z-16.7)<.0001){
          let a=x>5?F[8]:F[9]
          z=(a.w-a.n[0]*x-a.n[1]*y)/a.n[2];count++
       }
       return [x,y,z]
    })
    if(xyz.some((p,j)=>p[2]!==f.xyz[j][2]))C.set(f.f,[{xyz,v:f.v,uv:f.uv}])
 }
 context.capEdges=count
}
function abut134(k){
 let {m,F,C,t,context}=k,u=[17577,6122,462][t]
 let edge=[2409,1037,1][t],p=F[edge].xyz.reduce((s,x)=>s[1]<x[1]?s:x)
 for(let i of [u,u+1]){
   let f=F[i]
   assert(f.n[1]<-.9999&&f.xyz.every(v=>Math.abs(v[1]-32.92)<.00001),'abutment')
   let roof=F[[5749,1693,8][t]],h=Math.min(...roof.xyz.map(v=>v[2]))
   let xyz=f.xyz.map(([x,y,z])=>[x,Math.abs(z)<.00005?p[1]:roof.xyz[0][1],Math.abs(z)<.00005?p[2]:h])
   C.set(i,[{xyz,v:f.v,uv:f.uv}])
 }
 context.end={u,edge,p}
}
function recess134(k){
 const {m,F,C,context}=k
 const base=F[372].xyz[0],joint=F[374].xyz[1],outer=F[343].xyz[1]
 let height=p=>[p[0],p[1],17],B=height(base),Q=height(joint),P=height(outer)
 let changes=[]
 for(let i of [343,344,345,346,348,351,352,372,373,374,377,378,379,380,382,383,384,385]){
    let f=F[i],xyz=f.xyz.map(([x,y,z])=>{
       if(i===345||i===346||i===382||i===383){
          if(x>-2.37)return [joint[0],joint[1],z]
       }else if(i===384||i===385?x< -2.35:Math.abs(x+2.35)<.00001&&y>-34.29&&y<-34.22)return [base[0],base[1],z]
       return [x,y,z]
    })
    if(i===372)xyz=[base,joint,outer]
    if(i===377)xyz=[B,P,Q]
    let u=unit(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0])))
    assert(dot(u,f.n)>.9999,'recess '+i)
    let v=xyz.map((p,j)=>Math.hypot(...sub(p,p[2]<10?joint:Q))<1e-6?(p[2]<10?278:285):Math.hypot(...sub(p,p[2]<10?base:B))<1e-6?(p[2]<10?274:289):Math.hypot(...sub(p,p[2]<10?outer:P))<1e-6?(p[2]<10?252:256):f.v[j])
    changes.push(i)
    C.set(i,[{xyz,v,uv:f.uv}])
 }
 context.recess={base,joint,changes}
}
function toe134(k){
 let {n,t,m,F,C,context}=k
 if(!['GreenHall','KellyHall'].includes(n))return
 let G=n==='GreenHall',limits=G?[-7.3,32.9]:[-32.9,-7.3]
 let list=F.filter(f=>f.area>90&&Math.abs(f.n[1])>.999&&limits.some(y=>Math.abs(f.xyz[0][1]-y)<.0201))
 let S=F.filter(f=>f.n[2]<-.999&&f.xyz.every(p=>p[2]<.0001)).flatMap(f=>f.xyz)
 assert(list.length===4,'closure count '+list.length)
 let bent=[]
 for(let f of list){
    assert(!C.has(f.f),'end changes')
    let xyz=f.xyz.map(([x,y,z])=>{
       let at=limits.find(a=>Math.abs(y-a)<.0201)
       if(Math.abs(z)<.001){
          let p=S.find(q=>Math.abs(q[0]-x)<.0001&&Math.abs(q[1]-at)<.0001)
          assert(p,'missing '+[x,y,z]);return p
       }
       if(G&&x< -1.999&&y>32.87){
          let edge=F.find(f=>f.n[0]<-.999&&f.xyz.some(a=>Math.abs(a[0]-x)<.0001&&Math.abs(a[1]-at)<.0001&&Math.abs(a[2]-z)<.21))
          assert(edge,'edge')
          let w=edge.xyz.find(a=>Math.abs(a[0]-x)<.0001&&Math.abs(a[1]-at)<.0001&&Math.abs(a[2]-z)<.21)
          return [x,w[1],z]
       }
       return [x,y,z]
    })
    C.set(f.f,[{xyz,v:f.v,uv:f.uv}])
    bent.push([f.f,xyz])
 }
 context.endCaps=bent
}
function file35(f,trial=false){
 const meta=trial?report.final:report.original
 assert(meta[f]&&f.split(/[\\/]/).length===1,'not listed')
 const bytes=loadData(join(root[trial?1:0],report.key,f))
 assert(shaFile(bytes)===meta[f],'wrong file '+f)
 return bytes
}
const validatedMeshes = new Map()
function source35(l,layer='',trial=false){
 const f=report.base+['','_LOD1','_LOD2'][l]+layer+'.fbx'
 const label=report.key+'/'+f+'/'+(trial?report.final:report.original)[f]
 if(validatedMeshes.has(label))return validatedMeshes.get(label)
 const bytes=file35(f,trial),sha=shaFile(bytes)
 let ref=report.source_readback[f],w=trial?report.changed[f]:null
 const expected=w?w.uv_sha256:ref.uv_sha
 if(w)ref={...ref,bounds:w.bounds_m,triangles:w.triangles,bytes:w.bytes,sha}
 assert(sha===ref.sha&&bytes.length===ref.bytes)
 const records=readMesh(bytes)
 assert(records.length===1&&records[0].doc.version===ref.version)
 let m=oriented33({...input126(records[0],sha,ref),bytes,ref,sha,f})
 assert(shaFile(new Uint8Array(new Float32Array(m.q).buffer))===expected&&m.t.length===3*ref.triangles,'array '+f)
 check35(images34(m),ref.images,'image names')
 if(w)standardTail(bytes,m.doc)
 if(w)check35(geoaudit33(m),w,'model '+f)
 validatedMeshes.set(label,m)
 return m
}
function texture35(tag,trial=false,near=false){return png34(file35(report.base+(near?'_':'_LOD2_')+tag+'.png',trial))}
function start35(){
 for(let f of Object.keys(report.final)){
  if(f.endsWith('.fbx')){
    let ext=f.slice(report.base.length,-4),l=ext.startsWith('_LOD2')?2:ext.startsWith('_LOD1')?1:0
    let layer=ext.replace(/^_LOD[12]/,'')
    source35(l,layer)
    if(report.changed[f])source35(l,layer,true)
    else file35(f,true)
  }else {file35(f);file35(f,true)}
 }
 check35(importSet131(report,file35),report.importSet,'project directory')
 let result=measure35(report,source35,texture35)
 if(report.assembly){
    const own=report
    function access(n){
       const peer=n===own.base?own:JSON.parse(readFileSync(new URL('./evidence/'+n+'.json',import.meta.url),'utf8'))
       return (...a)=>{report=peer;try{return source35(...a)}finally{report=own}}
    }
    for(let b of [0,1])check35(combine134(access,b),report.assembly[b],'assembly '+b)
 }



 check35(result,report.test,'evidence')
 let proof=verifyViews55(report,source35,texture35,k=>{
   assert(/^[A-Za-z]+$/.test(k))
   let svg=readFileSync(new URL('./views/'+k+'.svg',import.meta.url),'utf8')
   let data=svg.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)
   return png34(new Uint8Array(Buffer.from(data[1],'base64')))
 })
 console.log(JSON.stringify(proof))
 console.log(JSON.stringify({key:report.key,sha256:Object.values(report.changed).map(x=>x.sha256),offline:true,blender:'separate',game:'separate'}))
}
start35()


