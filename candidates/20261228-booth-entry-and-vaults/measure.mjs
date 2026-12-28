// Local FBX measurements in metres. Inputs must match the recorded complete file hashes.
// Read-only. Run on the reference tree and the extracted trial tree.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
const shaFile=d=>createHash('sha256').update(d).digest('hex')
const zblock=(d,n)=>new Uint8Array(inflateSync(d,{maxOutputLength:n}))
const loadData=file=>new Uint8Array(readFileSync(file))
const assert=(x,t="invalid FBX")=>{if(!x)throw Error(String(t))}
const root=process.argv.slice(2)
if(root.length!==3||!/^[a-zA-Z0-9_]+$/.test(root[2]))throw Error('node measure.mjs ORIGINAL_ROOT TRIAL_ROOT ASSET')
const report=JSON.parse(readFileSync(new URL('./evidence/'+root[2]+'.json',import.meta.url),'utf8'))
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
 let glass=m.glass&&!shot.bare?screen52(m.glass,cam,{front:true}):null,GP=m.glass&&planes(m.glass)
 let list=planes(m),sky=unit(options.sun||[.31,-.53,.77]),views=[],pixels=new Uint8Array(3*W*H),z=body.depth
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    let rgb=[0,0,0]
    for(let k=0;k<ratio;k++)for(let l=0;l<ratio;l++){
       let ix=i*ratio+l,iy=j*ratio+k,g=ix+cam.W*iy,id=body.ids[g],a=body.U[g],b=body.V[g]
       let clear=1
       if(glass&&glass.ids[g]>=0&&glass.depth[g]>Math.max(z[g],windows?.depth[g]??-Infinity)+.0008){
          let n=GP[glass.ids[g]].n,d=Math.abs(dot(n,cam.view)),f=Math.max(0,dot(n,sky)),v=.43+.22*(1-d)
          let c=[95+65*f,153+54*f,175+54*f]
          for(let t=0;t<3;t++)rgb[t]+=c[t]*v
          clear-=v
       }
       if(windows&&windows.depth[g]>body.depth[g]+.0007){rgb[0]+=50*clear;rgb[1]+=91*clear;rgb[2]+=114*clear;continue}
       if(id<0){rgb[0]+=231*clear;rgb[1]+=236*clear;rgb[2]+=239*clear;continue}
       let t=list[id],n=t.n
       let intensity=.52+.54*Math.max(0,dot(n,sky))+.096*Math.max(0,n[2])+.06*Math.max(0,dot(cam.view,n))
       let d0=7*shot.w/cam.W
       if(ix>0&&z[g-1]-z[g]>d0)intensity*=.93
       if(iy+1<cam.H&&z[g+cam.W]-z[g]>d0)intensity*=.93
       for(let c=0;c<3;c++)rgb[c]+=sample52(tex,a,b,c)*intensity*clear
    }
    let k=3*(i+W*(H-1-j));for(let c=0;c<3;c++)pixels[k+c]=Math.min(255,Math.max(0,Math.round(rgb[c]/ratio**2)))
 }
 return {pixels,W,H}
}

function verifyViews55(info,get,texture,sheet){
 let views=info.view_files.map(sheet),count=0,max=0,bad=0,total=0
 for(let l of [0,1,2])for(let trial of [0,1]){
    let m=get(l,'',trial),win=get(l,'_Win',trial),base=texture('BaseColor',trial,l!==2)
    m.glass=get(l,'_Gls')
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
function affine18(f,p){
 let X=sub(f.xyz[1],f.xyz[0]),Y=sub(f.xyz[2],f.xyz[0]),D=sub(p,f.xyz[0]),n=cross(X,Y)
 let u=dot(n,cross(D,Y))/dot(n,n),v=dot(n,cross(X,D))/dot(n,n)
 return rayBlend32(f.uv,u,v)
}
function bay18(m,limit=.000002,metres=.035){
 const F=planes(m),L=[]
 for(let o of aggregates(F,q=>[...q.n,q.w],4)){
    let A=o.arr,first=A[0],x=[-first.n[1],first.n[0],0]
    assert(Math.abs(first.n[2])<1e-5,'vertical')
    let R=A.map(f=>({f,q:f.xyz.map(p=>[dot(p,x),p[2]])}))
    for(let r of R)r.box=limits(r.q.flat(),2)
    R.sort((a,b)=>b.f.area-a.f.area)
    let used=new Set
    for(let r of R){
       if(used.has(r.f.f))continue
       let ref=r.f,arr=[r.f],extent=r.box.map(a=>a.slice())
       used.add(ref.f)
       for(let change=true;change;){
         change=false
         for(let a of R){
            if(used.has(a.f.f))continue
            let [P,Q]=a.box,[U,V]=extent
            if(P[0]>V[0]+metres||P[1]>V[1]+metres||Q[0]<U[0]-metres||Q[1]<U[1]-metres)continue
            let g=a.f
            if(g.xyz.some((p,j)=>Math.abs(dot(p,ref.n)-ref.w)>.00001||Math.hypot(...sub(affine18(ref,p),g.uv[j]))>limit))continue
            for(let k of [0,1]){U[k]=Math.min(U[k],P[k]);V[k]=Math.max(V[k],Q[k])}
            arr.push(g);used.add(g.f);change=true
         }
       }
       let [u,v]=extent,B=(v[0]-u[0])*(v[1]-u[1]),area=arr.reduce((a,g)=>a+g.area,0)
       L.push({id:ref.f,arr,ref,x,extent,area,raw:B,delta:B-area})
    }
 }
 return L
}
function layer18(m,o,r,uv=false){
 let [a,b]=r.extent,t=r.ref,f=t.xyz[0],u=r.x
 let p=plus(f,u,o[0]-dot(f,u));p[2]=o[1]
 return uv?{p,uv:affine18(t,p)}:p
}

function rim13(F,e=.00004){
 let input=F.map(f=>f.xyz.map(p=>p.slice(0,2)))
 let T=input.map(p=>({p,b:limits(p.flat(),2),E:p.map((a,i)=>{let b=p[(i+1)%3],d=unit(sub(b,a));return [a,b,d]})}))
 let segments=[]
 for(let [i,r]of T.entries()){
    assert(ar(r.p)>0,'front')
    for(let [a,b,d]of r.E){
      let V=sub(b,a),s=Math.hypot(...V),inters=[]
      let m=[-d[1],d[0]]
      let nb=limits([...a,...b],2)
      for(let [j,{p,b:B,E}]of T.entries()){
         if(i===j||nb[0][0]>B[1][0]+e||nb[0][1]>B[1][1]+e||nb[1][0]<B[0][0]-e||nb[1][1]<B[0][1]-e)continue
         let lo=0,hi=s
         for(let [x,y,k]of E){
            let A=ar([x,y,a])/Math.hypot(...sub(x,y)),R=ar([x,y,b])/Math.hypot(...sub(x,y)),D=(R-A)/s
            if(Math.abs(A)<e&&Math.abs(R)<e){if(dot(d,k)>0&&j>i){hi=-1;break}continue}
            if(D>1e-10)lo=Math.max(lo,-A/D)
            else if(D< -1e-10)hi=Math.min(hi,-A/D)
            else if(A<0){hi=-1;break}
            if(hi<=lo)break
         }
         if(hi>lo)inters.push([lo,hi])
      }
      let pos=0;inters.push([s,s])
      for(let [l,h]of inters.sort((a,b)=>a[0]-b[0])){
         if(l>pos+e)segments.push([plus(a,d,pos),plus(a,d,l)])
         if(h>pos)pos=h
      }
    }
 }
 return segments
}
function chain13(segs,tol=.002){
 let needed=new Set(segs),loops=[],maxjoin=0,opened=[]
 while(needed.size){
   let [first]=needed,current=first,Q=[],closed=false
   while(current){
      Q.push(current[0])
      needed.delete(current)
      let p=current[1],m=tol,next=null
      for(let f of [first,...needed]){
         let d=Math.hypot(...sub(f[0],p))
         if(d<m){m=d;next=f}
      }
      if(next)maxjoin=Math.max(m,maxjoin)
      if(next===first){closed=true;break}
      if(!next)Q.push(current[1])
      current=next
   }
   if(closed)loops.push(Q);else opened.push(Q)
 }
 return {loops,opened,maxjoin}
}
function simplify13(p,eps=.0005){
 let pts=p.slice(),L=pts.length
 while(L>3){
    let at=-1,best=eps
    for(let j=0;j<L;j++){
       let a=pts[(j+L-1)%L],b=pts[j],c=pts[(j+1)%L],l=sub(c,a),t=Math.min(1,Math.max(0,dot(sub(b,a),l)/dot(l,l))),gap=Math.hypot(...sub(b,plus(a,l,t)))
       if(gap<best){best=gap;at=j}
    }
    if(at===-1)break
    pts.splice(at,1);L--
 }
 return pts
}
function outline14(s,tol=.00015){
 let rem=s.slice(),active=[],nodes=[],degree=[],edges=[]
 let node=q=>{
   let i=nodes.findIndex(p=>Math.hypot(...sub(q,p))<tol)
   if(i>=0)return i
   degree.push([[],[]]);return nodes.push(q)-1
 }
 let lines=s.map(([a,b])=>[node(a),node(b)])
 for(let [A,B]of lines){
   let start=nodes[A],end=nodes[B],V=sub(end,start),length=Math.hypot(...V)
   if(length<tol)continue
   let f=[[A,0],[B,1]]
   for(let i=0;i<nodes.length;i++){
     if(i===A||i===B)continue
     let v=nodes[i],r=dot(sub(v,start),V)/(length*length)
     if(r<=0||r>=1||Math.hypot(...sub(v,plus(start,V,r)))>tol)continue
     f.push([i,r])
   }
   f.sort((a,b)=>a[1]-b[1])
   for(let j=0;j<f.length-1;j++){
     let a=f[j][0],b=f[j+1][0]
     if(!degree[a][1].includes(b)){degree[a][1].push(b);degree[b][0].push(a)}
   }
 }
 for(let i=0;i<nodes.length;i++){
   let [orig,dest]=degree[i]
   for(let j of dest.slice())if(degree[j][1].includes(i)){
      for(let [a,b]of [[i,j],[j,i]]){
        degree[a][1]=degree[a][1].filter(x=>x!==b);degree[b][0]=degree[b][0].filter(x=>x!==a)
      }
   }
 }
 let orphan=[]
 for(;;){
   let i=degree.findIndex(([l,r])=>l.length+r.length>0&&l.length*r.length===0)
   if(i<0)break
   orphan.push(nodes[i])
   for(let j of degree[i][0])degree[j][1]=degree[j][1].filter(x=>x!==i)
   for(let j of degree[i][1])degree[j][0]=degree[j][0].filter(x=>x!==i)
   degree[i]=[[],[]]
 }
 let complex=degree.filter(([l,r])=>l.length>1||r.length>1).length
 let pairs=degree.flatMap(([l,r],i)=>r.map(j=>[nodes[i],nodes[j]]))
 return {...chain13(pairs,tol),orphan,complex}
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
function loops18(r,tol=.00011,eps=.00004){
 let A=r.arr.map(f=>({xyz:f.xyz.map(p=>[dot(p,r.x),p[2],0])}))
 let ux=outline14(rim13(A,eps),tol)
 let loops=ux.loops.filter(q=>q.length>=3).map(P=>simplify13(P,.0001))
 return {open:ux.opened.length,lost:ux.orphan.length,loops}
}
function total19(P){return P.reduce((a,q,i)=>{let v=P[(i+1)%P.length];return a+(q[0]*v[1]-q[1]*v[0])},0)/2}
function glass18(w,opt={}){
 let fs=planes(w),rs=bay18(w),out=[],log=[],subtotal=0,removed=0,added=0,relaxed=0,clip=0,change=0,omit=[],problem=[],fold=0,badfaces=iq72(fs.map(f=>({q:f.uv.map(q=>q.map(Math.f16round)),sign:Math.sign(ar(f.uv)),l:0}))).bad
 for(let r of rs){
    let {id,arr,ref,extent,delta,area}=r,active=arr.some(q=>badfaces.has(q.f)),sig=Math.sign(ar(ref.uv)),kk=out.length
    let kind='',failed=false,uvError=0
    function emit(pts,key=0){
       let q=pts.map(p=>layer18(null,p,r,true))
       let idx=opt.t
       function adjust(key,val){for(let a of q)if(Math.abs(a.uv[0]-key)<.000001)a.uv[0]=val}
       if([699,226,796].includes(id))adjust(.6589939,.65893)
       if(idx===1&&id===1995)adjust(.9632724,.963129)
       if(idx===1&&id===2213)adjust(.8409131,.841070)
       if([2589,3302,977].includes(id))adjust(.9856045,.985585)
       let T=tri8(q,ref.n,sig,'bay'+id+'-'+key)
       if(!T){
          failed=true
          omit.push([id,key,q.map(v=>nd(v.uv,7)),q.map(v=>nd(v.uv.map(Math.f16round),7)),pts])
          return
       }
       out.push(...T.out)
    }
    let [A,B]=extent
    if(opt.t===1&&[188,855,3378].includes(id)){
       let j={188:[23.26961,23.34365],855:[-.22962,-.15558],3378:[12.02083,12.09487]}[id],k=0
       kind='trim'
       for(let [l,h]of [[A[0],j[0]],[j[1],B[0]]]){
          if(h-l>.00005)emit([[l,A[1]],[h,A[1]],[h,B[1]],[l,B[1]]],k++)
       }
    }else if((arr.length>2||active)&&Math.abs(delta)<(active?(opt.threshold??.0002):.0002)){
       kind='box'
       emit([A,[B[0],A[1]],B,[A[0],B[1]]])
    }else if(active){
       let {open,lost,loops}=loops18(r,.000025,.000011)
       let total=loops.reduce((s,p)=>s+total19(p),0)
       if(!open&&!lost&&loops.length&&Math.abs(total-area)<.0001){
          kind='perimeter'
          for(let [k,q]of loops.entries()){
            if(total19(q)<0){failed=true;break}
            emit(q,k)
          }
       }else failed=true
    }
    if(failed){
       problem.push([id,arr.length,area,delta,kind])
       out.length=kk;kind=''
    }
    if(!kind)for(let f of arr)out.push(face33(w,f))
    let sum=0
    for(let j=kk;j<out.length;j++){
       let [a,b,c]=out[j].xyz
       sum+=Math.hypot(...cross(sub(a,b),sub(c,b)))/2
    }
    if(kind){if(sum>area)added+=sum-area;else removed+=area-sum}
    log.push({id,k:kk,b:out.length,why:failed?'failed':kind,was:arr.length})
 }
 return {out,log,omit,problem,added,removed,failed:problem}
}
function low18(m,low,high,dark=false,eps=.00006){
 let A=planes(m).filter(f=>Math.abs(f.n[2])<.0001&&(!dark||f.uv.every(q=>q[1]>.98))&&Math.abs(Math.min(...f.xyz.map(p=>p[2]))-low)<eps&&Math.abs(Math.max(...f.xyz.map(p=>p[2]))-high)<eps)
 let S=[]
 for(let f of A)for(let [j,a] of f.xyz.entries()){
   let b=f.xyz[(j+1)%3];if(Math.abs(a[2]-low)<eps&&Math.abs(b[2]-low)<eps)S.push([a.slice(0,2),b.slice(0,2)])
 }
 let C=outline14(S,.0003)
 return {A,S,C,loops:C.loops.map(q=>simplify13(q,.0005))}
}
function podium21(m){
 let P=planes(m),g=groupFaces(m).find(q=>q.first===0)
 const base=outline14(rim13(g.arr.filter(q=>q.n[2]>.99&&Math.abs(q.xyz[0][2]-.05)<.001)),.0002)
 const exact=A=>A.map(p=>p.map(q=>nd(q,4)))
 let W=exact(base.loops.map(a=>simplify13(a,.0005))).sort((a,b)=>b.length-a.length)
 let U=exact(low18(m,7,10.2).loops).sort((a,b)=>b.length-a.length)
 let E=exact(low18(m,.05,2.15).loops).sort((a,b)=>b.length-a.length),V=exact(low18(m,5.6,7).loops).sort((a,b)=>b.length-a.length)
 assert(W[0].length===24&&W[1].length===4&&U[0].length===18&&U[1].length===4)
 assert(E[0].length===33&&V[0].length===18)
 return {W,U,E,V}
}
function profiles21(m){
 let P=podium21(m),A=[P.W[0],P.E[1]],B=[P.U[0],P.V[1]]
 let walls=[]
 for(let [t,Q]of [A,B].entries())for(let [inner,X]of Q.entries()){
    for(let [k,a]of X.entries()){
       let b=X[(k+1)%X.length],u=unit(sub(b,a)),n=[u[1],-u[0]],l=dot(a,u),h=dot(b,u)
       walls.push({t,inner,k,index:walls.length,a,b,u,n,l,h,w:dot(a,n),count:0,min:Infinity,max:-Infinity})
    }
 }
 return {walls,P,A,B}
}

// The stairs are measured from the near export. Nominal FBX axes have ~20 µm drift.
function front21(near){
 let g=groupFaces(near),st=g.find(g=>g.first===12732)
 assert(st.count===108,'source stair stack')
 let samples=st.arr.filter(f=>f.n[2]>.99999).map(f=>limits(f.xyz.flat())).sort((a,b)=>a[0][2]-b[0][2])
 let rise=samples.filter((v,i)=>i%2===0).map(([a,b])=>[a[0],a[2]])
 assert(rise.length===9)
 for(let [i,[x,z]]of rise.entries())assert(Math.abs(x+50.72-5*i/9)<.000045&&Math.abs(z-(i+1)*.17)<.000045)
 let posts=[],bars=[]
 for(let h of [12945,12987,13029]){
    let b=g.find(x=>x.first===h);assert(b.arr.length===12);bars.push(b)
    for(let j=1;j<=6;j++){
       let v=g.find(x=>x.first===h+j*6);assert(v&&v.count===12)
       posts.push(v)
    }
 }
 let doors=g.filter(v=>[12804,12851,12898].includes(v.first))
 assert(doors.length===3&&doors.every(g=>Math.abs(bbox(g)[0][2]-1.53)<.00005))
 let jambs=g.filter(v=>[12786,12792].includes(v.first))
 assert(jambs.length===2&&jambs.every(g=>Math.abs(bbox(g)[1][0]+44.87)<.00005))
 return {posts,bars,doors,rise,st}
}
function uv21(kind){
 let [x,y,X,Y]=({stone:[.004,.004,.246,.496],metal:[.754,.004,.996,.496],dark:[.26953125,.98828125,.27734375,.99609375],door:[.254,.504,.496,.996],room:[.004,.504,.246,.996],wallE:[268/512,12/512,310/512,124/512],wallA:[326/512,12/512,372/512,124/512],wallB:[268/512,148/512,372/512,240/512],wallC:[268/512,272/512,372/512,364/512],wallD:[268/512,396/512,280/512,489/512],wallWest:[296/512,396/512,372/512,489/512]})[kind]
 return [[x,y],[X,y],[X,Y],[x,Y]]
}
function quad21(F,Q,s,k='stone',uv=null){
 let R=uv||uv21(k)
 for(let a of [[0,1,2],[0,2,3]])F.push({xyz:a.map(i=>Q[i]),uv:a.map(i=>R[i]),section:s})
}
function stair21(ref,steps=9,closed=true,back=-44.87,floor=.05){
 let F=[],side=[[back,floor]],lo=7.4592,hi=25.4592
 if(floor>0)side.push([-45.720002,floor],[-45.720002,0])
 let seq=[]
 for(let i=0;i<steps;i++){
   let x=-50.72+5*i/steps,z=1.53*(i+1)/steps
   seq.push([x,z-1.53/steps],[x,z])
 }
 let P=[...side,...seq,[back,1.53]]
 if(Math.abs(back+45.72)<1e-7&&floor>0)P=P.slice(2)
 let front=(p,y)=>[p[0],y,p[1]],uvs=p=>[.008+(p[0]+50.72)*.039,.008+p[1]*.31],s='westStair'
 for(let [j,a] of P.entries()){
   let b=P[(j+1)%P.length]
   if(!closed&&(j<side.length||j===P.length-1))continue
   quad21(F,[front(a,lo),front(b,lo),front(b,hi),front(a,hi)],s)
 }
 for(let [y,k]of [[lo,-1],[hi,1]]){
    let D=P.map(p=>({p:front(p,y),uv:uvs(p)}))
    if(k<0)D.reverse()
    let r=tri8(D,[0,k,0],-k,s)
    assert(r,'stair section '+k)
    F.push(...r.out)
 }
 return F
}
function body21(m,t,ref,restore=true){
 let groups=groupFaces(m),g=groups.find(q=>q.first===(t?6224:12732))
 assert(g.count===(t?48:108))
 let mask=new Set(g.arr.map(q=>q.f)),F=planes(m).filter(f=>!mask.has(f.f)).map(f=>face33(m,f)),start=F.length
 let st=stair21(ref,9,true,-44.8698,.0498)
 F.push(...st)
 let postStart=F.length
 let shiftY=i=>[.026,0,-.026][i]
 let posts=new Map(),bars=new Map()
 for(let [l,h] of ref.posts.entries())for(let g of h.arr)posts.set(g.f,l)
 for(let [i,h] of (t?[6359,6365,6371].map(id=>groups.find(g=>g.first===id)):ref.bars).entries()){
    assert(h.count===12)
    for(let g of h.arr)bars.set(g.f,i)
 }
 function post(q,l){
    let i=Math.floor(l/6),k=l%6,u=k===0?.031:k===5?-.031:0
    return q.xyz.map(p=>{
      let Z=[.17,.34,.68,1.02,1.36,1.53][k]
      let z=p[2]<k*.3+.5?Z-.007:.95+(k+u)*.31
      return [p[0]+.027+u,p[1]+shiftY(i),z]
    })
 }
 if(t===1&&restore)for(let [l,g]of ref.posts.entries())for(let f of g.arr)F.push({xyz:post(f,l),uv:f.uv,section:'post'+g.first})
 for(let i=0;i<start;i++){
    let q=F[i]
    if(bars.has(q.orig)){
       q.xyz=q.xyz.map(([x,y,z])=>[x+.027,y+shiftY(bars.get(q.orig)),z])
    }
    if(t===0&&posts.has(q.orig)){
       q.xyz=post(q,posts.get(q.orig))
       delete q.orig
    }
 }
 return {out:F,start,postStart,count:st.length,cut:g.count}
}
function top22(F,loops,z,k,sign,s){
 let P=loops[0].slice()
 if(loops.length>1){
   let H=loops[1].slice(),best=Infinity,id
   for(let [i,a] of P.entries())for(let [j,b]of H.entries()){
      let L=Math.hypot(...sub(a,b))
      if(L<best){best=L;id=[i,j]}
   }
   let [i,j]=id
   P=[...P.slice(0,i+1),...H.slice(j),...H.slice(0,j+1),...P.slice(i)]
 }
 if(sign<0)P.reverse()
 let [a,b]=limits(P.flat(),2),[u,,v]=uv21(k),D=P.map(x=>({p:[...x,z],uv:x.map((q,i)=>u[i]+(v[i]-u[i])*(q-a[i])/(b[i]-a[i]))}))
 let r=tri8(D,[0,0,sign],sign,s)
 assert(r,'slab '+s)
 let area=loops.reduce((a,p)=>a+total19(p),0)
 assert(Math.abs(area-r.out.reduce((a,x)=>a+Math.abs(ar(x.xyz))/2,0))<.00001,'cap area')
 F.push(...r.out)
}
function side22(F,P,l,h,k,s){
 for(let [i,a] of P.entries()){
   let b=P[(i+1)%P.length],role=typeof k==='function'?k(i):k
   if(!role)continue
   quad21(F,[[...a,l],[...b,l],[...b,h],[...a,h]],s,role)
 }
}
function box22(F,a,b,k,s,B=false,T=true,r='metal'){
 let [x,y,z]=a,[X,Y,Z]=b,P=[[x,y],[X,y],[X,Y],[x,Y]]
 side22(F,P,z,Z,k,s)
 if(B)top22(F,[P],z,r,-1,s)
 if(T)top22(F,[P],Z,r,1,s)
}
function texture22(atlas){
 let C=atlas.colors.slice(),W=atlas.W
 assert(W===512&&[3,4].includes(atlas.c))
 let ink=atlas.sample(.2725,.991),stone=atlas.sample(.83,.233)
 for(let [kind,row,span]of [['wallE',2.1001,10.1501],['wallA',2.15,5.6],['wallB',1.4,4.6],['wallC',4.35,4.63],['wallD',3.27,3.52],['wallWest',2.15,5.6]]){
   let [[u,v],,[U,V]]=uv21(kind).map(q=>mul(q,W))
   for(let y=v-6;y<V+6;y++)for(let x=u-6;x<U+6;x++){
       let Y=(y+.5-v)*span/(V-v),X=Math.max(0,Math.min(1,(x+.5-u)/(U-u)))
       let P=kind==='wallE'?((Y<2.21||Y>5.44&&Y<7.06)?ink:atlas.sample(.014+.211*X,.04+.012*Y)):Y<row+.063?ink:kind==='wallA'||kind==='wallB'?atlas.sample(.007+.234*X,.008+.48*(Y-row)/(span-row)):stone
       if(kind==='wallWest'){
          let e=28.4592-X*39.72
          if(Y>=1.53&&Y<=4.05&&e>13.2592&&e<19.6592){
             let door=Math.floor((e-13.2592)/2.2),d=e-13.2592-door*2.2
             P=d<2?atlas.sample(.254+.242*d/2,.504+.492*(Y-1.53)/2.52):atlas.sample(.12,.24)
          }else if(Y>row+.063)P=atlas.sample(.007+.234*X,.008+.48*(Y-row)/(span-row))
       }
       let K=atlas.c*(x+W*(W-1-y));for(let c=0;c<atlas.c;c++)C[K+c]=Math.round(P[c])
   }
 }
 return C
}
function offices22(F,m,config={}){
 let Q=[]
 let upper=[10.2,14.83,18.35],top=[14.83,18.35,22.5],windows=[14.55,18.1,22.5],code=['wallC','wallD','dark']
 let plates=upper.map((z,i)=>low18(m,z,windows[i]).loops.map(P=>P.map(x=>nd(x,4))))
 assert(plates[0].length===9&&plates[1].length===4&&plates[2].length===1)
 let i=0
 for(let [j,L]of plates.entries()){
   for(let [n,P]of L.entries()){
      let s='office'+(i++)
      let [a,b]=limits(P.flat(),2)
      let touches=j>0?plates[j-1].find(p=>p.some(v=>v[0]===a[0]&&v[1]===a[1])):null
      let needs=(j===1&&n!==3||j===2||j===0&&(n===1||n===2))
      let lip=j===0&&(n===1||n===2)
      let base=lip?9.95:upper[j]
      if(config.soffit&&needs){
         let Q=lip?low18(m,9.95,10.2).loops[n].map(x=>nd(x,4)):P
         top22(F,[Q],base,j>0?'metal':'room',-1,s)
      }
      side22(F,P,base,top[j],code[j],s)
      let cap=P
      if(j===0&&n===6){
          let ceiling=limits(plates[1][3].flat(),2)
          assert(ceiling[0][0]===a[0]&&ceiling[1][0]===b[0]&&ceiling[0][1]===a[1])
          cap=P.map(([x,y])=>[x,Math.max(y,ceiling[1][1])])
      }
      top22(F,[cap],top[j],j===2?'room':'metal',1,s)
      Q.push([s,upper[j],top[j],a,b])
   }
 }
 let G=groupFaces(m)
 for(let j of [825,831,837,843,849]){
    let [a,b]=bbox(G.find(g=>g.first===j)),s='service'+j
    if(j===831||j===837)a[2]=14.83
    box22(F,a,b,'metal',s,j===843&&!!config.soffit)
 }
 return Q
}
function entry33(F){
 // LOD2 uses a linear middle run between the bottom and top treads.
 let x=t=>-50.72+5*t/9
 let P=[[-44.87,0],[x(0),0],[x(0),.17],[x(.5),.17],[x(8.5),1.53],[-44.87,1.53]]
 let front=(p,y)=>[p[0],y,p[1]],au=p=>[.008+(p[0]+50.72)*.039,.008+p[1]*.31]
 let lo=7.4592,hi=25.4592
 for(let i=0;i<P.length-1;i++){
    let [a,b]=P.slice(i,i+2)
    if(i===0)a=[-45.72,0]
    quad21(F,[front(a,lo),front(b,lo),front(b,hi),front(a,hi)],'flight')
 }
 for(let [y,k]of [[lo,-1],[hi,1]]){
    let D=P.map(p=>({p:front(p,y),uv:au(p)}))
    if(k<0)D.reverse()
    let r=tri8(D,[0,k,0],-k,'flight')
    assert(r,'section '+k)
    F.push(...r.out)
 }
 for(let [y,k]of [[13.1592,1],[19.7592,-1]]){
   let Q=[[-45.72,y,1.53],[-45.72,y,4.105],[-44.87,y,4.105],[-44.87,y,1.53]]
   quad21(F,k===1?Q:Q.reverse(),'reveals')
 }
 for(let [a,b]of [[28.4592,19.7592],[13.1592,-11.2608]])quad21(F,[[-45.72,a,2.15],[-45.72,b,2.15],[-45.72,b,5.6],[-45.72,a,5.6]],'face')
 quad21(F,[[-45.72,13.1592,4.105],[-44.87,13.1592,4.105],[-44.87,19.7592,4.105],[-45.72,19.7592,4.105]].reverse(),'header','stone')
 quad21(F,[[-45.72,19.7592,4.105],[-45.72,13.1592,4.105],[-45.72,13.1592,5.6],[-45.72,19.7592,5.6]],'lintel','stone')
}
function far23(m,w,ref,opt={}){
 let out=[],steps=[],G=groupFaces(m),part=s=>steps.push([s,out.length-(steps.at(-1)?.[2]||0),out.length])
 let F=out,{A,B,walls,P}=profiles21(m)
 if(opt.keepLow)A[0]=P.E[0].map(q=>q.slice())
 if(opt.reduce){
    let Q=A[0];Q[2]=[-29.87,40.4592];Q[6]=[-44.87,28.4592];Q[21]=[33.72,-61.3292]
    A[0]=Q.filter((_,i)=>![3,7,22].includes(i))
 }
 if(opt.keepHigh)B[0]=P.V[0]
 // Core follows the inside glazing on both storeys.
 top22(F,[P.W[0]],0,'stone',-1,'podium')
 for(let [i,X] of A.entries()){
    if(i===0&&opt.keepLow){
       let active=low18(m,.05,2.15,true)
       side22(F,X,0,5.6,k=>{
          let a=X[k],b=X[(k+1)%X.length],u=unit(sub(b,a)),n=[u[1],-u[0]]
          let hit=active.S.some(([p,q])=>dot(sub(q,p),u)>0&&Math.abs(dot(sub(p,a),n))<.0001&&dot(p,u)<dot(b,u)-1e-4&&dot(q,u)>dot(a,u)+1e-4)
          return opt.bakeDoors&&Math.abs(a[0]+44.87)<.0001&&Math.abs(b[0]+44.87)<.0001?'wallWest':hit?'wallA':'stone'
       },'podium')
    }
    else side22(F,X,.0499,10.2,'wallE','podium')
 }
 if(opt.split){
    for(let loop of diff23(P.W[0],P.U[0]).panels)top22(F,[loop],5.6,'stone',1,'podium')
 }else top22(F,[P.W[0],A[1]],5.6,'stone',1,'podium')
 part('base')
 side22(F,B[0],5.6,10.2,'wallB','belt')

 top22(F,P.U,10.2,'stone',1,'belt')
 part('belt')
 let offices=offices22(F,m,opt)
 part('offices')
 entry33(F)
 part('entrance')
 let z=.16
 top22(F,[A[1].slice().reverse()],z,'stone',1,'court')
 for(let j of [855,861,867,873]){
   let [a,b]=bbox(G.find(g=>g.first===j));a[2]=z;b[2]=14.1584
   box22(F,a,b,'metal','column'+j,false,!!opt.crown)
 }
 part('atrium')
 if(opt.seatLow){
   let shade=P.W[0].slice()
   if(opt.trim){
      shade[2]=[-30.72,28.4592]
      shade[5]=[-45.72,-11.2608]
      shade[7]=[-30.72,-29.2608]
      shade=shade.filter((_,i)=>i!==3&&i!==6)
   }
   let i=shade.findIndex(q=>q[0]===-45.72&&q[1]===28.4592)
   assert(i>=0)
   shade[i]=[-44.87,28.4592];shade[i+1]=[-44.87,-11.2608]
   top22(F,[shade,P.W[1]],2.15,'stone',1,'overhangLower')
 }
 let frame=(x,y,s)=>[[x,-y],[-x,-y],[-x,y],[x,y]].map(([i,j])=>[i,16.4592+j,s])
 let H=frame(14.7054,14.7054,25.3734),J=frame(14.6304,14.6304,25.2984)
 if(opt.rim)for(let k=0;k<4;k++)quad21(F,[H[k],J[k],J[(k+1)%4],H[(k+1)%4]],'roofRail','metal')
 if(opt.seatHigh)top22(F,P.U,7,'stone',1,'overhangUpper')
 part('sunshades')
 assert(out.every(g=>g.xyz.flat().every(Number.isFinite)),'coordinates')
 return {out,T:w,steps,offices}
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


function diff23(A,B,reverse=false){
 let [X,Y]=[0,1].map(i=>Array.from(new Set([A,B].flat().map(p=>p[i]))).sort((a,b)=>a-b))
 let grid=Array.from({length:X.length},(_,i)=>new Uint8Array(Y.length)),E=new Map,area=0
 function inside(x,y,r){
   let t=0
   for(let [i,a]of r.entries()){
     let b=r[(i+1)%r.length]
     assert(a[0]===b[0]||a[1]===b[1],'nonrectangular')
     if((a[1]>y)!==(b[1]>y)&&a[0]>x)t^=1
   }
   return t
 }
 function link(a,b){
   let u=a.join(','),v=b.join(',')
   if(!E.delete(v+' '+u))E.set(u+' '+v,[a,b])
 }
 for(let i=0;i+1<X.length;i++)for(let j=0;j+1<Y.length;j++){
    let x=X[i],y=Y[j],u=X[i+1],v=Y[j+1],xx=(x+u)/2,yy=(y+v)/2
    if(!inside(xx,yy,A)||inside(xx,yy,B))continue
    area+=(u-x)*(v-y)
    let P=[[x,y],[u,y],[u,v],[x,v]]
    for(let k=0;k<4;k++)link(P[k],P[(k+1)%4])
 }
 let r=outline14([...E.values()],.00004)
 assert(!r.opened.length&&!r.orphan.length)
 let panels=r.loops.map(Q=>simplify13(Q,.0001))
 return {panels,area}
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
function links9(w,x,N=7){
 let res=[],S=scene32(x)
 let v={points:0,missed:0,mismatch:0,max_delta:0,max_m:0,area:0,wrong_uv_m2:0,lost_m2:0,lost_faces:[],uv_examples:[]}
 for(let f of planes(w)){
    let missing=0,bad=0,count=0
    for(let i=0;i<N;i++)for(let j=0;i+j<N;j++){
        let a=(i+.416)/N,b=(j+.253)/N,p=rayBlend32(f.xyz,a,b),h=S.closest(p,f.n,.6,.99)
        v.points++;count++
        if(h.i<0){v.missed++;missing++;continue}
        let u=rayBlend32(f.uv,a,b),q=rayBlend32(h.f.uv,h.u,h.v)
        let shift=Math.max(Math.abs(u[0]-q[0]),Math.abs(u[1]-q[1]))
        v.max_delta=Math.max(v.max_delta,shift);v.max_m=Math.max(v.max_m,Math.abs(h.d))
        if(shift>.0001){v.mismatch++;bad++;if(v.uv_examples.length<6)v.uv_examples.push([f.f,h.i,nd(u,7),nd(q,7)])}
    }
    v.area+=f.area;v.lost_m2+=missing*f.area/count;v.wrong_uv_m2+=bad*f.area/count
    if(missing)v.lost_faces.push([f.f,missing])
 }
 return v
}
function compare9(m,expected){
 let f=planes(m),xyz=0,uv=0
 assert(f.length===expected.length,'replay length')
 for(let q of f)for(let j=0;j<3;j++){
   let t=expected[q.f]
   xyz=Math.max(xyz,Math.hypot(...sub(q.xyz[j],t.xyz[j])))
   uv=Math.max(uv,Math.hypot(...sub(q.uv[j],t.uv[j])))
 }
 assert(xyz<.00001&&uv<1e-7,'replay coordinates')
 return {faces:f.length,xyz,uv}
}
function view9(info,A,B,U,V){
 let {origin,w,W,H,rings,locals}=info
 let standard=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,origin,w,W,H})))
 let rows=[]
 for(let c of [...standard,...locals]){
   let cam=camera34(c)
   let p=compute35(A[1],U[1],cam),q=compute35(B[1],V[1],cam),x=compute35(A[2],U[2],cam),y=compute35(B[2],V[2],cam)
   let comp=v=>[screen35(p,x,v),screen35(q,y,v)]
   rows.push({cam:c,body:comp(false),window:comp(true),baseline:screen35(p,q,true),far_repeat:screen35(x,y,true)})
 }
 return {standard:summarizeViews35(rows.slice(0,standard.length)),locals:summarizeViews35(rows.slice(standard.length)),rows}
}
function checkPiers9(m,prior,trial,r){
 const scenes=[m,prior,trial].map(x=>scene32(x)),result=[]
 for(let [idx,section]of newTopology39(trial,r.piers).components.slice(0,10).entries()){
    let [[x,y,z],[a,b,d]]=section.box,sign=x<0?-1:1,position=sign===1?a:x
    let total=0,height=[],max=0,low=[],reach=[],fail=[],wall=[]
    for(let i=0;i<11;i++)for(let j=0;j<7;j++){
      let p=[x+(a-x)*(i+.278)/11,y+(b-y)*(j+.719)/7,-1]
      let q=scenes.map(s=>s.intersect(p,[0,0,1],1.2))
      low.push(q.map(h=>h.i<0?null:h.d-1))
      let v=scenes.map(s=>s.intersect([p[0],p[1],13.49],[0,0,-1],1.0))
      height.push(v.map(h=>h.i<0?null:13.49-h.d))
    }
    for(let k=0;k<27;k++)for(let l=0;l<101;l++){
      let y0=y+(b-y)*(k+.337)/27,z0=d*(l+.613)/101,p=[position+sign,y0,z0],dir=[-sign,0,0]
      let q=scenes.map(s=>s.intersect(p,dir,2.1))
      total++
      let s=signed=>Math.abs(signed.d-q[0].d)
      reach.push(q.map(h=>h.i<0?null:s(h)))
      let obj=scenes[2].intersect(p,dir,2.1,f=>f.f<r.first&&dot(f.n,dir)<-.99)
      if(obj.i<0)fail.push(p);else wall.push(obj.d-1)
    }
    let reduce=a=>[0,1,2].map(k=>{let R=a.map(q=>q[k]).filter(x=>x!==null);return {count:a.length,miss:a.length-R.length,q:R.length?quant(R,[0,.5,.95,1],7):[],large:R.filter(x=>x>.05).length}})
    result.push({index:idx,limits:section.box,reach:reduce(reach),ground:reduce(low),cap:reduce(height),behind:quant(wall,[0,.5,1]),missing:fail.length})
 }
 return result
}
function supportBars9(m,w,first){
 let r=scene32(m),u=scene32(w),wall=[],pane=[],misses=[],noGlass=[],idx=planes(m).slice(first)
 for(let f of idx)for(let i=0;i<11;i++)for(let j=0;i+j<11;j++){
    let p=rayBlend32(f.xyz,(i+.183)/11,(j+.332)/11),dir=mul(f.n,-1)
    let t=r.intersect(p,dir,.42,g=>g.f<first&&dot(g.n,f.n)>.95)
    if(t.i<0)misses.push([f.f,nd(p,4)]);else wall.push(t.d)
    let h=u.intersect(p,dir,.42,g=>dot(g.n,f.n)>.95)
    if(h.i<0)noGlass.push([f.f,nd(p,4)]);else pane.push(h.d)
 }
 return {count:wall.length+misses.length,misses:misses.length,wall:quant(wall,[0,.5,1]),pane:quant(pane,[0,.5,1]),noGlass:noGlass.length,examples:misses.slice(0,4),onEdge:noGlass.slice(0,4)}
}
function textureDiff9(m,b,a,T){
 let near=T("BaseColor",false,true),old=T("BaseColor"),trial=T("BaseColor",true),stats=[]
 for(let g of facade8(b)){
    let {a:x}=sampleSurface8(m,g,2),{a:y}=sampleSurface8(b,g,2),{a:z}=sampleSurface8(a,g,2)
    let rows=[y,z].map((r,j)=>{
       let count=0,err=0,falseDark=0,missDark=0,dark=0
       let tests=[x,r],maps=[near,j?trial:old]
       for(let l=0;l<r.ids.length;l++){
          if(r.ids[l]<0||x.ids[l]<0)continue
          let tone=[0,0]
          for(let c of [0,1,2]){
             let p=sample52(maps[0],x.U[l],x.V[l],c),q=sample52(maps[1],r.U[l],r.V[l],c)
             tone[0]+=p;tone[1]+=q;err+=Math.abs(p-q)
          }
          if(tone[0]<240)dark++
          if(tone[0]>390&&tone[1]<240)falseDark++
          if(tone[0]<240&&tone[1]>390)missDark++
          count++
       }
       return {count,mean:+(err/3/count).toFixed(6),dark,falseDark,missDark}
    })
    stats.push({wall:g.pair[0],rows})
 }
 return stats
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
function coating29(m,w,atlas,bands=7){
 let S=scene32(m),fail=0,errors=[],notDark=0,dim=0,miss=0,far=0,counts=0,all=[],col={},bad=new Set,delta=0
 for(let f of planes(w))for(let i=0;i<bands;i++)for(let j=0;i+j<bands;j++){
    let p=rayBlend32(f.xyz,(i+.398)/bands,(j+.237)/bands),h=S.intersect(p,mul(f.n,-1),.15,g=>dot(f.n,g.n)>.88)
    counts++
    if(h.i<0){miss++;if(errors.length<5)errors.push([f.f,p]);continue}
    let uv=rayBlend32(h.f.uv,h.u,h.v),rgb=atlas.sample(...uv),d=Math.hypot(...sub(rgb,[56,64,68,255]))
    all.push(h.d);if(h.d>.04)far++
    if(rgb[3]<254.9)dim++
    delta=Math.max(delta,d)
    if(d>.3){
      notDark++
      bad.add(f.f)
      col[h.i]=(col[h.i]||0)+1
      if(errors.length<8)errors.push([f.f,h.i,nd(p,4),nd(uv,5),nd(rgb,2)])
    }
 }
 return {counts,miss,notDark,bad:bad.size,dim,delta,far,col,errors,distance:quant(all,[0,.05,.5,.95,1],8)}
}
function rails31(m,ref,t,revised){
 let groups=groupFaces(m)
 let rows=[]
 for(let i=0;i<3;i++){
   let shift=revised?[.026,0,-.026][i]:0,lo=7.4592+9*i+shift
   let set=groups.filter(g=>g.count===12&&g.arr[0].xyz[0][0]<-45.62&&Math.abs(g.arr[0].xyz[0][1]-lo)<.078)
   let rail=set.filter(q=>{let [a,b]=bbox(q);return b[0]-a[0]>4.9&&b[2]>2.48&&a[2]>.924})
   let posts=set.filter(q=>{let [a,b]=bbox(q);return b[0]-a[0]<.042&&b[2]-a[2]>.5})
   assert(rail.length===1,'rail count '+[i,t,revised,rail.length])
   let S=scene32({faces:rail[0].arr}),D=scene32({faces:planes(m).filter(f=>f.n[2]>.9999&&f.area>=.15&&f.xyz[0][2]<1.6&&f.xyz[0][2]>0)})
   let gaps=[],feet=[],loose=0,feetMisses=0,atTop=0,total=0,headGaps=0
   for(let post of posts){
      let [a,b]=limits(post.arr.flatMap(f=>f.xyz.flat()))
      for(let [x,y]of [[0,0],[.017,0],[-.017,0],[0,.017],[0,-.017],[.008,.008],[-.008,.008],[.008,-.008],[-.008,-.008]]){
         let u=(a[0]+b[0])*.5+x,v=(a[1]+b[1])*.5+y
         let h=S.intersect([u,v,b[2]-.20],[0,0,1],.5),r=S.intersect([u,v,b[2]+.15],[0,0,-1],.4)
         let f=D.intersect([u,v,a[2]+.45],[0,0,-1],.6)
         total++
         if(h.i<0||r.i<0){loose++;continue}
         gaps.push(h.d-.20)
         if(h.d>.2001)headGaps++
         if(.15-r.d<-.0001)atTop++
         if(f.i<0)feetMisses++
         else feet.push(f.d-.45)
      }
   }
   rows.push({axis:lo,posts:posts.length,rail:bbox(rail[0]),total,loose,headGaps,atTop,feetMisses,gap:quant(gaps),feet:quant(feet)})
 }
 return rows
}
function routes31(A,B){
 function targets(m){return scene32({faces:planes(m).filter(g=>g.n[2]>.94&&g.area>=.15&&g.xyz[0][2]<1.56&&g.xyz[0][2]>-.004)})}
 let S=[...A,...B].map(targets),runs=[]
 for(let [x1,x2,y1,y2,n,j]of [[-45.72,-44.93,13.2592,19.6592,79,320],[-45.72,-44.87,7.4592,25.4592,43,147],[-50.72,-45.72,7.4592,25.4592,247,49]]){
    let z=S.map(()=>[]),missing=S.map(()=>0),landing=S.map(()=>0),pairs=[[0,1],[1,2],[3,4],[4,5],[0,3]],diff=pairs.map(()=>[])
    for(let i=0;i<n;i++)for(let l=0;l<j;l++){
       let p=[x1+(x2-x1)*(i+.385)/n,y1+(y2-y1)*(l+.422)/j,2.35]
       let h=S.map((s,k)=>{
          let q=s.intersect(p,[0,0,-1],3)
          if(q.i<0){missing[k]++;return null}
          let b=2.35-q.d;z[k].push(b)
          if(Math.abs(b-1.53)<.0001)landing[k]++
          return b
       })
       for(let [d,[a,b]] of pairs.entries())if(h[a]!=null&&h[b]!=null)diff[d].push(Math.abs(h[a]-h[b]))
    }
    runs.push({extent:[x1,x2,y1,y2],count:n*j,missing,landing,z:z.map(q=>quant(q)),pairs,delta:diff.map(q=>quant(q)),mean_m:diff.map(q=>q.length?q.reduce((s,v)=>s+v,0)/q.length:null)})
 }
 return runs
}
function surfaces15(out){
 return {faces:out.map((r,f)=>{
  let [a,b,c]=r.xyz,h=cross(sub(b,a),sub(c,a)),n=unit(h),area=Math.hypot(...h)*.5
  return {...r,f,n,area,w:dot(n,a)}
 })}
}
function clean15(m,mid,opts){
 let {out,parts}=home15(m,mid,opts),work=surfaces15(out),r=reduce12(work,new Set)
 let result=out.flatMap((q,i)=>r.rep.get(i)||[q])
 return {out:result,parts,changed:[...r.rep.keys()],tally:r.tally}
}
function fix32(m,t,ref){
 const R=body21(m,t,ref),fs=R.out,records=[],stats={nodes:0,contacts:0,locked:0,moves:0,planes:0,max:0,motion:{},keys:[]}
 for(let f of fs)if(f.v){
    f.xyz=f.xyz.map(([x,y,z])=>[x,y,Math.abs(z-14.83)<.00003?14.83:z])
    f.v=f.v.slice()
 }
 // The lintel shares its lower two corner IDs with the overlapping wall.
 let A=fs.filter(f=>f.v&&f.xyz.every(([x,y,z])=>Math.abs(x+45.72)<.00004&&[13.1592,19.7592].some(v=>Math.abs(y-v)<.00004)&&z>4.0499&&z<5.6001))
 let band=A.filter(f=>f.xyz.every(p=>p[2]<4.11)),wall=A.filter(f=>f.xyz.some(p=>p[2]>5.59))
 assert(band.length===2&&wall.length===2,'header geometry '+[band.length,wall.length])
 for(let f of wall){
    let prev={uv:f.uv,xyz:f.xyz};f.xyz=f.xyz.slice();f.uv=f.uv.slice()
    for(let [j,p]of f.xyz.entries())if(p[2]<4.06){
       let corner=band.flatMap(q=>q.xyz.map((r,i)=>[r,q.v[i]])).find(([r])=>r[2]>4.10&&Math.abs(r[1]-p[1])<.00001)
       assert(corner)
       let [q,v]=corner;f.v[j]=v;f.xyz[j]=q;f.uv[j]=affine18(prev,q)
       delete f.orig;delete f.nrm
    }
 }
 let raw=surfaces15(fs),pairs=contact11(raw).examples.filter(q=>q[2]==='same')
 let F=raw.faces,U=new Map(),V=new Map(),P=new Map()
 function find(x){return U.has(x)?U.get(x)===x?x:find(U.get(x)):x}
 function link(a,b){let i=find(a),j=find(b);if(i!==j)U.set(Math.max(i,j),Math.min(i,j))}
 // Keep vertices and UV seams. Rigidly seat complete axial faces as units.
 let key=(v,k)=>v*3+k
 for(let f of F)if(f.v){
    for(let j=0;j<3;j++)for(let k=0;k<3;k++){
       let h=(j+1)%3
       if(Math.abs(f.xyz[j][k]-f.xyz[h][k])<.000018)link(key(f.v[j],k),key(f.v[h],k))
    }
 }
 function plane(f){
    if(P.has(f.f))return P.get(f.f)
    let v=f.n.map(Math.abs),k=v.indexOf(Math.max(...v))
    assert(f.v&&v[k]>.99995,'axial panel '+f.f)
    let id=find(key(f.v[0],k));assert(f.v.every(j=>find(key(j,k))===id),'axial deviation '+f.f)
    let ref=V.get(id)
    if(!ref){ref={id,k,first:f.f,w:Math.sign(f.n[k]),hit:new Set,weight:0,area:0,delta:0};V.set(id,ref)}
    P.set(f.f,ref)
    return ref
 }
 for(let [i,j,,area] of pairs){
    let a=plane(F[i]),b=plane(F[j]);stats.contacts++
    if(a===b){stats.locked++;continue}
    a.hit.add(b);b.hit.add(a)
 }
 for(let f of F)if(f.v){
    for(let k=0;k<3;k++){
       let a=V.get(find(key(f.v[0],k)))
       if(a&&Math.abs(f.n[k])>.9999)a.area+=f.area
    }
 }
 let nodes=[...V.values()].sort((a,b)=>b.area-a.area||a.first-b.first)
 for(let a of nodes){
    let level=0,busy=[...a.hit].filter(o=>o.level!=null).map(o=>o.level)
    while(busy.includes(level))level++
    a.level=level
    if(level){
       a.delta=.0025*level*a.w
       if(a.k===2&&Math.abs(F[a.first].xyz[0][2])<.0001)a.delta=.0025*level
       stats.planes++
       let tag=a.k+'/'+Math.round(F[a.first].xyz[0][a.k]*1000)/1000+'/'+a.delta
       stats.motion[tag]=(stats.motion[tag]||0)+1
    }
 }
 stats.nodes=V.size
 let off=(j,k)=>V.get(find(key(j,k)))?.delta||0
 for(let f of fs)if(f.v){
    let W=f.v.map(j=>[0,1,2].map(k=>off(j,k)))
    if(W.flat().some(x=>x)){
       f.xyz=f.xyz.map((p,j)=>add(p,W[j]))
       stats.moves++;stats.max=Math.max(stats.max,...W.map(a=>Math.hypot(...a)))
       delete f.orig;delete f.nrm
    }
 }
 return {...R,stats}
}
function edge18(group,ep=0){
 let nodes=[],ids=new Map(),edges=new Map()
 for(let f of group){
   let face=f.xyz.map((p,j)=>{
     let k=ep?p.map(v=>Math.round(v/ep)).join(','):p.join(',')
     if(!ids.has(k)){ids.set(k,nodes.length);nodes.push({p,uv:f.uv[j]})}
     return ids.get(k)
   })
   for(let j=0;j<3;j++){
      let a=face[j],b=face[(j+1)%3]
      if(!edges.delete(b+'/'+a)){if(edges.has(a+'/'+b))return null;edges.set(a+'/'+b,[a,b])}
   }
 }
 let E=new Map(edges.values()),P=[]
 if(E.size!==edges.size||E.size<3)return null
 let v=edges.values().next().value[0],initial=v
 while(E.has(v)){P.push(nodes[v]);let t=E.get(v);E.delete(v);v=t}
 if(E.size||v!==initial)return null
 return P
}
function strip18(P,geo=1.5e-5,uv=3e-7){
 let Q=P.slice()
 for(let more=true;more&&Q.length>3;){
   more=false
   for(let j=0;j<Q.length;j++){
     let a=Q[(j+Q.length-1)%Q.length],b=Q[j],c=Q[(j+1)%Q.length],v=sub(c.p,a.p),t=dot(sub(b.p,a.p),v)/dot(v,v)
     if(t<=0||t>=1||Math.hypot(...sub(plus(a.p,v,t),b.p))>geo||Math.hypot(...sub(plus(a.uv,sub(c.uv,a.uv),t),b.uv))>uv)continue
     Q.splice(j,1);more=true;break
   }
 }
 return Q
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
function cut37(P,dist){
 let Q=[]
 for(let [i,a]of P.entries()){
    let b=P[(i+1)%P.length],l=dist(a.p),h=dist(b.p)
    if(l>=0)Q.push(a)
    if(l*h<0){let t=l/(l-h)
       Q.push({p:plus(a.p,sub(b.p,a.p),t),uv:plus(a.uv,sub(b.uv,a.uv),t)})
    }
 }
 return Q
}

function cutFrames38(m,w,t){
 let r=glass18(w,{threshold:.008,t})
 let frames=cross37(m,surfaces15(r.out)),out=[],log=[],stats={before:frames.length,after:0,entries:0,removed:0,rest:[],max:0,reset:0},lost=0
 if(!frames.length)return {...r,stats}
 let idx=new Map(r.log.flatMap(o=>r.out.slice(o.k,o.b).map((_,i)=>[o.k+i,o])))
 let members=new Map(groupFaces(m).flatMap(g=>g.arr.map(f=>[f.f,g]))),sets=new Map
 for(let [id,i]of frames){
   let p=idx.get(i),g=members.get(id)
   assert(g.count===12,'unexpected frame')
   if(!sets.has(p))sets.set(p,new Set)
   sets.get(p).add(g)
 }
 for(let p of r.log){
   let K=out.length,F=r.out.slice(p.k,p.b)
   if(sets.has(p)){
     stats.entries++
     let f=planes(w)[p.id],n=f.n,x=unit([-n[1],n[0],0]),L=F.flatMap(k=>k.xyz),h=dot(n,f.xyz[0]),cuts=[]
     let [a,b]=limits(L.flatMap(u=>[dot(x,u),u[2]]),2)
     for(let g of sets.get(p)){
        let [d,e]=limits(g.arr.flatMap(f=>f.xyz.flat()))
        if(d[2]>a[1]+.00005||e[2]<b[1]-.00005){stats.rest.push([p.id,g.first,'partial']);continue}
        let H=[]
        for(let q of g.arr)for(let [i,u]of q.xyz.entries()){
          let v=q.xyz[(i+1)%3],z=dot(n,u)-h,Z=dot(n,v)-h
          if(z*Z<=0&&z!==Z)H.push(dot(x,plus(u,sub(v,u),z/(z-Z))))
        }
        assert(H.length,'no frame edge')
        cuts.push([Math.min(...H)-.00002,Math.max(...H)+.00002])
     }
     let base=F.map(q=>q.xyz.map((v,i)=>({p:v,uv:q.uv[i]})))
     let E=edge18(F)
     if(E)base=[strip18(E)]
     function split(P,[u,v]){
       if(P.every(q=>dot(x,q.p)<=u)||P.every(q=>dot(x,q.p)>=v))return [P]
       return [cut37(P,q=>u-dot(x,q)),cut37(P,q=>dot(x,q)-v)].filter(Q=>Q.length>=3)
     }
     let next=base
     for(let cut of cuts)next=next.flatMap(P=>split(P,cut))
     let part=[],fail=false
     for(let a of next){
        let A=strip18(a)
        if(t===1)for(let q of A){
           if(p.id===129&&Math.abs(q.uv[0]-.912521275)<.000001)q.uv=[.91234,q.uv[1]]
           if(p.id===1013&&Math.abs(q.uv[0]-.51057178)<.000001)q.uv=[.51049,q.uv[1]]
        }
        let sign=Math.sign(ar(f.uv)),T=tri8(A,n,sign,'frame'+p.id)
        if(!T){
           let area=0
           for(let j=2;j<A.length;j++)area+=Math.hypot(...cross(sub(A[j-1].p,A[0].p),sub(A[j].p,A[0].p)))/2
           if(area<.001){lost+=area;continue}
           stats.rest.push([p.id,'tri',area,A.length]);fail=true;break
        }
        part.push(...T.out)
     }
     const area=S=>surfaces15(S).faces.reduce((s,v)=>s+v.area,0)
     if(!fail){
       let d=area(F)-area(part)
       if(d>-.0001){stats.max=Math.max(stats.max,d);stats.removed+=d;F=part}
       else stats.rest.push([p.id,'concave',d])
     }
   }
   out.push(...F)
   log.push({...p,k:K,b:out.length})
 }
 stats.after=cross37(m,surfaces15(out)).length
 stats.loss=lost
 return {...r,stats,out,log}
}
function uncover39(m,oldw,neww,N=6){
  let B=scene32(m),S=scene32(neww),counts=0,removed=0,hidden=0,miss=0,gaps=[],lost=0,clear=0,examples=[]
  for(let f of planes(oldw))for(let i=0;i<N;i++)for(let j=0;i+j<N;j++){
     counts++
     let p=rayBlend32(f.xyz,(i+.4271)/N,(j+.253)/N),h=S.closest(p,f.n,.06,.999)
     if(h.i>=0)continue
     removed++
     let a=f.area*2/N/(N+1)
     lost+=a
     let q=B.intersect(plus(p,f.n,-.000005),f.n,2.5,g=>dot(g.n,f.n)>.05)
     if(q.i>=0){hidden++;gaps.push(q.d)}
     else {miss++;clear+=a;if(examples.length<5)examples.push([f.f,nd(p,5)])}
  }
  return {counts,removed,lost,hidden,miss,clear,examples,gap:gaps.length?quant(gaps,[0,.05,.5,.95,1],7):null}
}
function opening36(m){
 let S=scene32(m),fields=[]
 for(let [label,nx,ny,d,normal,point] of [
  ['south',33,53,[0,-1,0],1,(s,t)=>[-45.72+.85*s,13.4092,1.54+2.5*t]],
  ['north',33,53,[0,1,0],1,(s,t)=>[-45.72+.85*s,19.5092,1.54+2.5*t]],
  ['head',27,119,[0,0,1],2,(s,t)=>[-45.72+.85*s,13.2342+6.45*t,3.875]],
  ['wall',265,43,[1,0,0],0,(s,t)=>[-46,-11.2608+39.72*s,4.12+1.47*t]]]){
    let a=[],miss=0
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
        let p=point((i+.419)/nx,(j+.333)/ny),h=S.intersect(p,d,1.35,f=>dot(f.n,d)<-.99)
        if(h.i<0)miss++;else a.push(p[normal]+d[normal]*h.d)
    }
    fields.push({label,rays:nx*ny,miss,span:a.length?quant(a,[0,.05,.5,.95,1],7):null})
 }
 return fields
}
function pigment36(texture){
 let log={}
 for(let tag of ['BaseColor','MaskMap','Normal','Emissive','ControlMask']){
    let a=texture(tag),r=texture(tag,true),test=texture22(a),pixels=0,channels=0
    assert(a.W===r.W&&a.H===r.H&&a.c===r.c&&test.every((v,i)=>v===r.colors[i]),'pixel rebuild '+tag)
    for(let i=0;i<test.length;i+=a.c){
       let changed=0
       for(let j=0;j<a.c;j++)if(test[i+j]!==a.colors[i+j])changed++
       if(changed)pixels++
       channels+=changed
    }
    log[tag]={pixels,channels}
 }
 return log
}
function measure35(info,get,texture){
 let A=[0,1,2].map(t=>get(t)),B=A.map((m,t)=>get(t,'',true)),U=A.map((m,t)=>get(t,'_Win')),V=A.map((m,t)=>get(t,'_Win',true)),G=A.map((m,t)=>get(t,'_Gls'))
 let ref=front21(A[0]),R=far23(A[2],planes(V[2]),ref,info.shape),compressed=compare9(B[2],R.out)
 let replay=[0,1].map(t=>{
    let x=fix32(A[t],t,ref),{out,...state}=x
    return {...state,body:compare9(B[t],out),constructed:newTopology39(B[t],x.start)}
 })
 let trial=texture('BaseColor',true),prior=texture('BaseColor'),colors=texture22(prior)
 assert(trial.colors.every((v,i)=>v===colors[i]),'atlas')
 let painted=0,alpha=0
 for(let i=0;i<colors.length;i+=4){
    if(colors[i+3]!==prior.colors[i+3])alpha++
    if([0,1,2].some(c=>colors[i+c]!==prior.colors[i+c]))painted++
 }
 let routes=routes31(A,B),rails=[A,B].map((v,i)=>v.slice(0,2).map((m,t)=>rails31(m,ref,t,!!i)))
 let contact=(m,start=0)=>{
    let {examples,...s}=contact11(m,.00002,start)
    return s
 }
 let opaque=A.map((m,t)=>({before:contact(m),after:contact(B[t],t===2?0:replay[t].start)}))
 let surface=G.map((m,t)=>({original:aq72(m),count:planes(m).length,profile:limits(m.p)}))
 let trim=U.map((w,t)=>{
   let r=cutFrames38(B[t],w,t),p=V[t],verified=compare9(p,r.out)
   let totals={}
   for(let x of r.log){
      let tag=x.why||'retained'
      let a=totals[tag]??(totals[tag]={before:0,after:0,count:0})
      a.before+=x.was;a.after+=x.b-x.k;a.count++
   }
   let shift=0
   let F=planes(w)
   for(let h of r.log)for(let q of r.out.slice(h.k,h.b))for(let j=0;j<3;j++)shift=Math.max(shift,Math.hypot(...sub(affine18(F[h.id],q.xyz[j]),q.uv[j])))
   return {t,frames:r.stats,exposure:uncover39(B[t],w,p,6),verified,totals,peak_adjustment:shift,failed:r.failed,area_gain:r.added,area_loss:r.removed,raw:aq72(w),trial:aq72(p),touch:[contact(w),contact(p)],vertical:[paneMeets14(w),paneMeets14(p)],before:paneCheck9(A[t],w,4),after:paneCheck9(B[t],p,7),coverage:[links9(w,p,3),links9(p,w,3)]}
 })
 let details=[A,B].map(x=>x.map(m=>opening36(m)))
 let pigment=pigment36(texture)
 let dark=new Array(2).fill(null).map((_,t)=>coating29(B[t],V[t],texture("BaseColor",true,true),5))
 let paintedSupport=coating29(B[2],V[2],trial,11)
 let grids=[[.321752,.64196],[.75661,.2145]].map(off=>{
   let g=gridSpec([...A,...B],off)
   return {g,before:gridSurvey(A,g),trial:gridSurvey(B,g)}
 })
 let views=view9({origin:[0,0,11],w:152,W:322,H:280,rings:[3,19,45,69],locals:info.cameras.flat()},A,B,U,V)
 return {details,pigment,dark,compressed,replay,steps:R.steps,offices:R.offices,painted,alpha,routes,rails,opaque,surface,trim,paintedSupport,grids,views}
}
function standardTail(d,doc){
 let end=doc.nodes.at(-1).end,at=end+(doc.version>=7500?25:13),base=at+20,pad=16-base%16
 assert(d.length===base+pad+140&&u32(d,d.length-140)===doc.version,'FBX padding')
 assert(d.subarray(end,at).every(x=>x===0)&&d[at]===250&&d[at+1]===188&&d[at+15]===126)
 assert(d.subarray(at+16,d.length-140).every(x=>x===0),'footer fill')
 return pad
}
function file35(f,trial=false){
 const meta=trial?report.final:report.original
 assert(meta[f]&&f.split(/[\\/]/).length===1,'not listed')
 const bytes=loadData(join(root[trial?1:0],report.key,f))
 assert(shaFile(bytes)===meta[f],'wrong file '+f)
 return bytes
}
function source35(l,layer='',trial=false){
 const f=report.base+['','_LOD1','_LOD2'][l]+layer+'.fbx'
 const bytes=file35(f,trial),sha=shaFile(bytes)
 let ref=report.source_readback[f],w=trial?report.changed[f]:null
 const expected=w?w.uv_sha256:ref.uv_sha
 if(w)ref={...ref,bounds:w.bounds_m,triangles:w.triangles,bytes:w.bytes,sha}
 assert(sha===ref.sha&&bytes.length===ref.bytes)
 const records=readMesh(bytes)
 assert(records.length===1&&records[0].doc.version===ref.version)
 let m=oriented33({...records[0],bytes,ref,sha,f})
 assert(shaFile(new Uint8Array(new Float32Array(m.q).buffer))===expected&&m.t.length===3*ref.triangles,'array '+f)
 check35(images34(m),ref.images,'image names')
 if(w)standardTail(bytes,m.doc)
 if(w)check35(geoaudit33(m),w,'model '+f)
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
 let result=measure35(report,source35,texture35)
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
