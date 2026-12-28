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
    let m=get(l,'',trial),win=get(l,'_Win',trial),base=texture('BaseColor',trial,l!==2)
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
       let T=tri8(q,ref.n,sig,'bay'+id+'-'+key)
       if(!T){
          failed=true
          omit.push([id,key,q.map(v=>nd(v.uv,7)),q.map(v=>nd(v.uv.map(Math.f16round),7)),pts])
          return
       }
       out.push(...T.out)
    }
    let [A,B]=extent
    if((arr.length>2||active)&&Math.abs(delta)<(active?(opt.threshold??.0002):.0002)){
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

function groups18(m,eps=0){
 const F=planes(m),par=F.map(a=>a.f),E=new Map
 function root(i){while(par[i]!==i)i=par[i]=par[par[i]];return i}
 const key=(f,j)=>eps?f.xyz[j].map(v=>Math.round(v/eps)).join(','):f.xyz[j].join(',')
 for(let f of F){
   let t=f.xyz.map((p,j)=>key(f,j))
   for(let j=0;j<3;j++){
     let a=t[j],b=t[(j+1)%3],l=E.get(b+'/'+a)
     if(l){
        let [g,i]=l
        let s=Math.max(Math.hypot(...sub(g.uv[i],f.uv[(j+1)%3])),Math.hypot(...sub(g.uv[(i+1)%3],f.uv[j])))
        if(dot(f.n,g.n)>.999999&&s<2e-7&&ar(f.uv)*ar(g.uv)>0){
           let x=root(f.f),y=root(g.f)
           par[Math.max(x,y)]=Math.min(x,y)
        }
     }
     E.set(a+'/'+b,[f,j])
   }
 }
 return aggregates(F,f=>root(f.f))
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
function affine18(f,p){
 let X=sub(f.xyz[1],f.xyz[0]),Y=sub(f.xyz[2],f.xyz[0]),D=sub(p,f.xyz[0]),n=cross(X,Y)
 let u=dot(n,cross(D,Y))/dot(n,n),v=dot(n,cross(X,D))/dot(n,n)
 return rayBlend32(f.uv,u,v)
}
function retile18(m,o={}){
 let out=[],log=[],failed=[],regions=groups18(m,o.eps||0)
 for(let g of regions){
   let F=g.arr,f=F.reduce((a,b)=>a.area>b.area?a:b),sign=Math.sign(ar(f.uv))
   let R=edge18(F,o.eps||0),P=R&&strip18(R,o.geo,o.uv),val=0,d=0
   for(let g of F)for(let j=0;j<3;j++){
     val=Math.max(val,Math.hypot(...sub(affine18(f,g.xyz[j]),g.uv[j])))
     d=Math.max(d,Math.abs(dot(g.xyz[j],f.n)-f.w))
   }
   let T=P&&tri8(P,f.n,sign,'panel'+g.first)
   let k=out.length
   let why=!R?'edge':(!T?'tri':val>(o.max||.000001)?'map':d>.00001?'angle':T.out.length>F.length?'grow':'')
   if(!why){
      let area=T.out.reduce((a,t)=>a+Math.hypot(...cross(sub(t.xyz[1],t.xyz[0]),sub(t.xyz[2],t.xyz[0])))/2,0)
      if(Math.abs(area-g.area)>(o.area||.000025))why='area'
   }
   if(!why&&T.out.length<F.length)out.push(...T.out)
   else {
      if(why)failed.push([g.first,F.length,why,val,d,R?.length,P?.length])
      for(let q of F)out.push(face33(m,q))
   }
   log.push({id:g.first,k,b:out.length,why,val,d,was:F.length})
 }
 return {out,log,failed}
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
function clean15(m,mid,opts){
 let {out,parts}=home15(m,mid,opts),work=surfaces15(out),r=reduce12(work,new Set)
 let result=out.flatMap((q,i)=>r.rep.get(i)||[q])
 return {out:result,parts,changed:[...r.rep.keys()],tally:r.tally}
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
function sheets71(w,eps=.000015){
 let groups=groupFaces(w).map(g=>{
   let f=g.arr.reduce((a,b)=>a.area>b.area?a:b)
   return {f,g,area:g.arr.reduce((a,b)=>a+b.area,0)}
 }).sort((a,b)=>b.f.area-a.f.area)
 let results=[]
 for(let {f,g,area} of groups){
    let r=results.find(r=>dot(r.ref.n,f.n)>.98&&g.arr.every(f=>f.xyz.every((p,j)=>Math.abs(dot(p,r.n)-r.w)<eps&&Math.hypot(...sub(affine18(r.ref,p),f.uv[j]))<.000002)))
    if(!r){let n=unit([f.n[0],f.n[1],0]),x=[-n[1],n[0],0]
       r={ref:f,id:g.first,n,x,w:dot(f.xyz[0],n),arr:[],groups:[],area:0};results.push(r)}
    r.arr.push(...g.arr);r.groups.push(g.first);r.area+=area
 }
 for(let r of results){
    let A=r.arr.flatMap(f=>f.xyz.map(p=>[dot(p,r.x),p[2]])),[a,b]=limits(A.flat(),2)
    r.delta=(b[0]-a[0])*(b[1]-a[1])-r.area;r.extent=[a,b]
    r.dev=Math.max(...r.arr.flatMap(f=>f.xyz.map(p=>Math.abs(dot(p,r.n)-r.w))))
 }
 return results
}
function shapes74(r,tol=.00018,eps=.00035){
 const nodes=[],edges=[],net=new Map(),by=new Map()
 function node(p){
   let i=nodes.findIndex(x=>Math.hypot(...sub(x,p))<=tol)
   return i<0?nodes.push(p)-1:i
 }
 let Q=r.arr.slice().sort((a,b)=>b.area-a.area).map(f=>f.xyz.map(p=>node([dot(p,r.x),p[2]])))
 function bind(i,j){
    if(i===j)return
    let k=nodes.length*Math.min(i,j)+Math.max(i,j)
    net.set(k,(net.get(k)||0)+Math.sign(j-i))
 }
 for(let q of Q)for(let j=0;j<3;j++){
    let i=q[j],k=q[(j+1)%3],p=nodes[i],z=nodes[k],d=sub(z,p),sq=dot(d,d)
    if(i===k)continue
    let steps=[[i,0],[k,1]]
    for(let [h,v] of nodes.entries()){
       if(h===i||h===k)continue
       let t=dot(sub(v,p),d)/sq
       if(t>0&&t<1&&Math.hypot(...sub(plus(p,d,t),v))<=tol)steps.push([h,t])
    }
    steps.sort((a,b)=>a[1]-b[1])
    for(let j=1;j<steps.length;j++)bind(steps[j-1][0],steps[j][0])
 }
 let count=0,mult=0
 for(let [k,n]of net)if(n){
    let i=Math.floor(k/nodes.length),j=k%nodes.length
    if(n<0)[i,j]=[j,i];if(!by.has(i))by.set(i,[])
    for(let m=0;m<Math.abs(n);m++)by.get(i).push(j)
    count+=Math.abs(n);if(Math.abs(n)>1)mult++
 }
 let loops=[],small=[]
 function turn(i,j,k){
    let x=sub(nodes[i],nodes[j]),y=sub(nodes[k],nodes[j]),s=Math.atan2(y[0]*x[1]-y[1]*x[0],dot(x,y))
    return s<=0?s+Math.PI*2:s
 }
 while(by.size){
    let first=by.keys().next().value,prev=-1,i=first,path=[i]
    do {
       let next=by.get(i);assert(next?.length,'open polygon '+r.id)
       if(prev>=0&&next.length>1)next.sort((a,b)=>turn(prev,i,a)-turn(prev,i,b))
       let k=next.shift();if(!next.length)by.delete(i)
       let at=path.indexOf(k)
       if(at>=0){
           let cycle=path.slice(at).map(x=>nodes[x])
           if(cycle.length>=3){
               let p=simplify13(cycle,eps)
               if(Math.abs(total19(p))<.0000001)small.push(total19(p));else loops.push(p)
           }
           path.length=at+1;prev=at?path[at-1]:-1;i=k
       }else {path.push(k);prev=i;i=k}
    }while(i!==first)
 }
 return {loops,small,mult,count,open:0,lost:0}
}
function nearest75(r,p){
 let a=r.ref.xyz[0],q=plus(a,r.x,p[0]-dot(a,r.x))
 q[2]=p[1]
 return {p:q,uv:affine18(r.ref,q)}
}
function prune75(P,mm=.0008,cut=.00002){
 let q=P.slice()
 function cross2(a,b,c,d){return ar([a,b,c])*ar([a,b,d])< -1e-18&&ar([c,d,a])*ar([c,d,b])<-1e-18}
 while(q.length>3){
    let score=Infinity,k=-1
    for(let i=0;i<q.length;i++){
       let l=q[(i+q.length-1)%q.length],x=q[i],h=q[(i+1)%q.length],s=sub(h,l),d=sub(x,l),a=ar([l,x,h])*.5
       let err=Math.hypot(...sub(x,plus(l,s,Math.min(1,Math.max(0,dot(d,s)/dot(s,s))))))
       if(!(Math.abs(a)<=cut*(a<0?.35:1)||err<mm)||total19(q)<a+.0000003)continue
       let v=Math.min(err/mm,Math.abs(a)/cut)
       if(v>=score||q.some((p,h0)=>cross2(l,h,p,q[(h0+1)%q.length])))continue
       k=i;score=v
    }
    if(k<0)break
    q.splice(k,1)
 }
 return q
}
function facet75(P,r){
  let sign=Math.sign(ar(r.ref.uv)),attempted=new Set
  for(let [mm,cut]of [[.00045,.00001],[.00095,.000025],[.0016,.00007],[.0021,.00013],[.003,.00020]]){
     let Q=prune75(P,mm,cut),Z=Q.map(p=>nearest75(r,p)),key=JSON.stringify(Q)
     if(attempted.has(key))continue;attempted.add(key)
     for(let i=0;i<=8;i++){
        let d=i*.00003
        let V=d?[[d,0],[0,d],[-d,0],[0,-d],[d,d],[-d,-d],[-d,d],[d,-d]]:[[0,0]]
        for(let offset of V){
           let A=Z.map(x=>({p:x.p,uv:plus(x.uv,offset,1)}))
           let J=tri8(A,r.n,sign,'glass'+r.id)
           if(J)return {F:J.out,P:Q,offset,mm}
        }
     }
  }
}
function replace75(w,t){
 let out=[],log=[],failed=[],detail=[],changes={added:0,lost:0,excluded:0,slits:0},rs=sheets71(w)
 for(let r of rs){
    let start=out.length,A=shapes74(r),area=0,pieces=0
    for(let [i,P]of A.loops.entries()){
       let a=total19(P)
       if(a<.000035){if(a<0)changes.slits-=a;else changes.excluded+=a;continue}
       let result=facet75(P,r)
       if(!result){
         failed.push({id:r.id,i,a,P:P.map(p=>nd(sub(p,r.extent[0]),6))});continue
       }
       let b=total19(result.P);area+=b;pieces++
       out.push(...result.F)
       detail.push({r:r.id,i,a,b,offset:result.offset,mm:result.mm})
    }
    if(r.area<area)changes.added+=area-r.area;else changes.lost+=r.area-area
    log.push({id:r.id,k:start,b:out.length,area,was:r.area,pieces})
 }
 return {out,log,failed,detail,changes}
}
function one76(P,r,other=[],filter=null,opt={}){
 let sign=Math.sign(ar(r.ref.uv)),tried=new Set
 let settings=[[.00028,.000004],[.00045,.00001],[.00095,.000025],[.0016,.00007],[.0021,.00013],[.003,.00020]]
 let test=F=>{
   let Z=[...other,...F]
   function test(k){
      let rows=Z.map(a=>{
         let q=k===0?a.xyz.map(p=>[dot(p,r.x),p[2]]):a.uv.map(p=>p.map(k===1?Math.fround:Math.f16round))
         return {q,b:limits(q.flat(),2)}
      })
      for(let i=other.length;i<rows.length;i++)for(let j=0;j<i;j++){
         let {q:a,b:[l,h]}=rows[i],{q:b,b:[p,z]}=rows[j]
         if(l[0]>=z[0]||l[1]>=z[1]||h[0]<=p[0]||h[1]<=p[1])continue
         if(overlap34(a,b)>(k?9.5e-10:1.e-9))return false
      }
      return true
   }
   return test(0)&&test(1)&&test(2)
 }
 for(let [mm,cut]of settings){
    let Q=prune75(P,mm,cut),key=JSON.stringify(Q)
    if(tried.has(key))continue;tried.add(key)
    let Z=Q.map(p=>nearest75(r,p))
    if(filter)Z=filter(Z,mm,cut)
    if(!Z||!Z.length)continue
    for(let n=0;n<=(opt.s||9);n++){
       let a=n*.00003
       for(let offset of a?[[a,0],[0,a],[-a,0],[0,-a],[a,a],[-a,-a],[-a,a],[a,-a]]:[[0,0]]){
          let E=Z.map(x=>({p:x.p,uv:plus(x.uv,offset,1)})),J=tri8(E,r.n,sign,'glass'+r.id)
          if(!J||!test(J.out))continue
          return {F:J.out,P:Z.map(t=>[dot(t.p,r.x),t.p[2]]),offset,mm}
       }
    }
 }
}
function replace77(w,t){
 let out=[],log=[],failed=[],detail=[],changes={added:0,lost:0,excluded:0,slits:0},rs=sheets71(w)
 for(let r of rs){
    let start=out.length,A=shapes74(r),area=0,pieces=0
    for(let [i,P]of A.loops.flatMap(P=>edges77(P,r,t)).sort((a,b)=>total19(b)-total19(a)).entries()){
       let a=total19(P)
       if(a<.000035||a<.00010&&r.id===[5431,5295,5406][t]){if(a<0)changes.slits-=a;else changes.excluded+=a;continue}
       let result=one76(P,r,out.slice(start))
       if(!result){
         failed.push({id:r.id,i,a,P:P.map(p=>nd(sub(p,r.extent[0]),6))});continue
       }
       let b=total19(result.P);area+=b;pieces++
       out.push(...result.F)
       detail.push({r:r.id,i,a,b,offset:result.offset,mm:result.mm})
    }
    if(r.area<area)changes.added+=area-r.area;else changes.lost+=r.area-area
    log.push({id:r.id,k:start,b:out.length,area,was:r.area,pieces})
 }
 return {out,log,failed,detail,changes}
}
function edges77(P,r,t){
 let id=r.id
 if(total19(P)<.000035)return [P]
 let roof=[5135,4999,5110][t],axis=r.x,blocks=[],cuts=[]
 let plane=(f,v)=>{
   let Z=[]
   for(let [i,a]of v.entries()){
      let b=v[(i+1)%v.length],l=f(a),s=f(b)
      if(l>=0)Z.push(a)
      if(l*s<0)Z.push(plus(a,sub(b,a),l/(l-s)))
   }
   return Z
 }
 if(id===roof){
    // North roof face above the west glazing, +6 m in 6.25 m run.
    let d=q=>q[1]-18.30001068+.96*(nearest75(r,q).p[1]+36.09999084)-.00025
    let Q=plane(d,P);return Q.length>=3?[Q]:[]
 }
 if(t<2){
    let roofBand=[1372,1384,1396,1408,1851,1872,1884,1896].includes(id)?12.34982:id===[4455,4320][t]?11.84982:Infinity
    if(isFinite(roofBand))P=plane(x=>roofBand-x[1],P)
    let k=[150,258,418,577].indexOf(id)
    if(t===0&&k!==-1&&id!==258)P=P.map(q=>q[0]>12.22&&Math.abs(q[1]-(4.615+3.8*k))<.0005?[q[0],4.61534+3.8*k]:q)
    if(t===0&&id===418)P=P.map(q=>Math.abs(q[1]-11.985)<.0005?[q[0],11.98468]:q)
    if(t===0&&id===1564){
       if(P.some(q=>q[1]<3.95))P=plane(q=>q[0]-3.126,P)
       if(P.some(q=>q[1]>3.60)&&P.some(q=>q[1]<3.95)){
          P=P.filter(q=>!(q[0]<3.299&&q[1]>3.89&&q[1]<3.929))
          let i=P.findIndex(q=>q[0]<3.231&&q[1]>3.80)
          if(i>=0)P.splice(i,0,[3.2698,3.907],[3.2298,3.916])
       }
    }
    if(t===0&&id===1531)P=plane(q=>q[0]-3.126,P)
    let top=({1745:6.05001,1851:10.00001,1919:13.95001,1976:17.90001})[id]
    let block=top?[[-3.09046,top],[-2.98,top+.11046],[-2.8145,top],[-2.98,top-.11046]]:t===0&&id===1531?[[-3.3254,.30001],[-3.21,.41541],[-3.0456,.30001],[-3.21,.18461]]:null
    if(block){
       let Z=block.map(([x,z])=>[-x,z])
       assert(total19(Z)>0)
       let seg=Z.map((p,i)=>{let q=Z[(i+1)%Z.length];return {p:[p,q],n:[q[1]-p[1],p[0]-q[0]]}})
       let angles=snap55({P},seg,1e-8)
       assert(angles,'trim '+id)
       return angles
    }
    if(t===0&&id===2455&&P.every(q=>q[1]<1.54)&&P.some(q=>nearest75(r,q).p[0]<14.28)){
       let side=q=>nearest75(r,q).p[0]-14.28
       return [plane(q=>-side(q)-.00016,P),plane(q=>side(q)-.00016,P)].filter(q=>q.length>=3)
    }
    if(t===0&&[2636,2777,2909,3052].includes(id)){
        let max=4.89002+[2636,2777,2909,3052].indexOf(id)*3.8
        let side=q=>nearest75(r,q).p[0]-14.28
        if(P.every(q=>q[1]<max+.05)&&P.some(q=>side(q)<-.00001)&&P.some(q=>side(q)>.00001)){
           let l=plane(q=>-side(q)-.00016,P),h=plane(q=>side(q)-.00016,P)
           return [l,h].filter(q=>q.length>=3)
        }
    }
 }
 return P.length>=3?[P]:[]
}
function structured55(F){
 let vs=new Map,paired=new Map,sets=F.map((x,i)=>i)
 function cluster(i){while(sets[i]!=i)i=sets[i];return i}
 for(let [i,f] of F.entries()){
    let p=f.xyz.map(x=>x.join(','))
    for(let [j,k] of p.entries()){
       let s=p[(j+1)%3],u=s+'|'+k
       if(paired.has(u))sets[cluster(i)]=cluster(paired.get(u))
       else paired.set(k+'|'+s,i)
    }
 }
 let groups=new Map
 for(let i=0;i<F.length;i++){
   let j=cluster(i)
   if(!groups.has(j))groups.set(j,[])
   groups.get(j).push(F[i])
 }
 return [...groups.values()]
}
function projection55(F){
 let E=edge18(F),f=F.reduce((a,b)=>Math.abs(ar(a.uv))>Math.abs(ar(b.uv))?a:b)
 let s=unit(cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0]))),u=unit([-s[1],s[0],0]),turn=p=>[dot(u,p),p[2]]
 assert(E&&Math.abs(s[2])<.00001,'edge55')
 let P=E.map(q=>turn(q.p))
 let orig=p=>{
    for(let i=0;i<P.length;i++)if(Math.hypot(...sub(p,P[i]))<2e-7)return E[i]
    let x=plus(E[0].p,u,p[0]-P[0][0])
    x[2]=p[1]
    return {p:x,uv:affine18(f,x)}
 }
 return {E,s,u,P,f,turn,orig}
}
function snap55(A,block,tol=1e-7){
 let P=A.P,S=[],[lo,hi]=limits(P.flat(),2),cuts=(p,q)=>({p,q,d:sub(q,p),t:[0,1]})
 for(let [i,p]of P.entries())S.push(cuts(p,P[(i+1)%P.length]))
 for(let {p:[p,q]} of block)if(!lo.some((w,k)=>Math.max(p[k],q[k])<w-tol||Math.min(p[k],q[k])>hi[k]+tol)&&Math.hypot(...sub(q,p))>1.e-8)S.push(cuts(p,q))
 if(S.length===P.length)return [P]
 let det=(x,y)=>x[0]*y[1]-x[1]*y[0]
 for(let [i,a] of S.entries())for(let j=0;j<i;j++){
   let b=S[j],r=sub(b.p,a.p),D=det(a.d,b.d)
   if(Math.abs(D)<1e-12){
      if(Math.abs(det(a.d,r))>1e-9)continue
      for(let [l,h] of [[a,b],[b,a]])for(let p of [h.p,h.q]){
        let t=dot(sub(p,l.p),l.d)/dot(l.d,l.d)
        if(t>0&&t<1)l.t.push(t)
      }
   }else{
     let t=det(r,b.d)/D,u=det(r,a.d)/D
     if(Math.min(t,u)>=-1e-7&&Math.max(t,u)<=1.0000001){if(t>0&&t<1)a.t.push(t);if(u>0&&u<1)b.t.push(u)}
   }
 }
 function exposed(x,y){
   let inside=false
   for(let [j,p]of P.entries()){
      let q=P[(j+1)%P.length]
      if((p[1]>y)!==(q[1]>y)&&p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1])>x)inside=!inside
   }
   if(!inside)return false
   let depth=0
   for(let {p:[p,q],n}of block){
      if((p[1]>y)!==(q[1]>y)&&p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1])>x)depth+=Math.sign(n[0])
   }
   return depth<=0
 }
 let nodes=[],links=new Map
 function index(x){
   let id=nodes.findIndex(p=>Math.abs(p[0]-x[0])<=tol&&Math.abs(p[1]-x[1])<=tol)
   if(id>=0)return id
   nodes.push(x);return nodes.length-1
 }
 for(let a of S){
   let len=Math.hypot(...a.d)
   a.t.sort((a,b)=>a-b)
   for(let j=1;j<a.t.length;j++){
      let l=a.t[j-1],r=a.t[j]
      if((r-l)*len<tol)continue
      let mid=plus(a.p,a.d,(l+r)/2),delta=Math.min(2e-9,(r-l)*len*.1)/len
      let L=exposed(mid[0]-a.d[1]*delta,mid[1]+a.d[0]*delta),R=exposed(mid[0]+a.d[1]*delta,mid[1]-a.d[0]*delta)
      if(L===R)continue
      let i=index(plus(a.p,a.d,L?l:r)),k=index(plus(a.p,a.d,L?r:l))
      if(i===k)continue
      if(!links.has(i))links.set(i,new Set())
      links.get(i).add(k)
   }
 }
 let loops=[]
 while(links.size){
   let start=links.keys().next().value,j=start,path=[]
   do{
      path.push(nodes[j])
      let neighbors=links.get(j)
      if(!neighbors)return null
      let k=neighbors.values().next().value
      neighbors.delete(k);if(!neighbors.size)links.delete(j)
      j=k
   }while(j!==start)
   if(path.length>=3)loops.push(path)
 }
 return loops
}
function area55(loop){
 let area=0
 for(let i=2;i<loop.length;i++)area+=ar([loop[0],loop[i-1],loop[i]])*.5
 return area
}
function cases55(R,src){
 let results=[]
 for(let j of R.log){
    if([58,68,78,299,328].includes(j.c)||j.c>=384&&j.c<=438)continue
    let block=src.filter(g=>g.c===j.c).flatMap(x=>x.segs)
    if(!block.length)continue
    for(let [i,F]of structured55(R.out.slice(j.k,j.a)).entries()){
       let A=projection55(F),L=snap55(A,block),a=area55(A.P)
       let q=L&&L.map(loop=>{
          let D=strip18(loop.map(A.orig),.00002,.000002),T=tri8(D,A.s,Math.sign(ar(A.f.uv)))
          return {len:D.length,area:area55(loop),tri:!!T,P:D,loop}
       })
       results.push({c:j.c,i,a,q})
    }
 }
 return results
}
function common84(ws){
 let matches=plateMap83(ws),guide=sheets71(ws[0]),byID=new Map(guide.map(g=>[g.id,g]))
 let V=replace77(ws[0],0),layers=[],ids=V.log.flatMap(j=>Array(j.b-j.k).fill(j.id))
 for(let t=0;t<3;t++){
   let idx=new Map(matches[t].table.map(k=>[k.matches[0].i,k.matches[0]]))
   if(t===2)idx.set(1126,idx.get(841))
   let F=V.out.map((v,i)=>{
       let id=ids[i],r=byID.get(id),w=idx.get(id)
       assert(w&&w.s<.00004,'no affine match '+id)
       return {...v,xyz:v.xyz.map(p=>plus(p,r.n,w.d))}
   })
   layers.push(F)
 }
 return {layers,ids,log:V.log,notes:V.detail,fail:V.failed,matches}
}
function plateMap83(ws){
 const all=ws.map(w=>sheets71(w))
 let guide=all[0],reports=[]
 for(let plates of all){
    let table=[],seen=new Map
    for(let r of plates){
       let base=r.ref,xy=[0,1].map(j=>base.uv.reduce((s,q)=>s+q[j]/3,0))
       let matches=[],count=0
       for(let h of guide){
          if(dot(h.n,r.n)<.9999)continue
          for(let f of h.arr){
             let U=f.uv,D=ar(U),a=ar([U[0],xy,U[2]])/D,b=ar([U[0],U[1],xy])/D
             if(a<-.00001||b<-.00001||a+b>1.00001)continue
             let c=rayBlend32(f.xyz,a,b),p=rayBlend32(base.xyz,1/3,1/3),k=dot(sub(p,c),h.n)
             let V=plus(c,h.n,k),dist=Math.hypot(...sub(V,p))
             matches.push({i:h.id,d:k,s:dist,area:h.area,src:f.f});break
          }
       }
       table.push({i:r.id,matches,a:r.area,e:r.extent})
       if(matches.length)seen.set(matches[0].i,(seen.get(matches[0].i)||0)+1)
    }
    reports.push({table,collisions:[...seen].filter(([k,d])=>d!==1),unmapped:guide.filter(r=>!seen.has(r.id)).map(r=>[r.id,r.area])})
 }
 return reports
}
function knobs81(m){
 const F=planes(m),G=groupFaces(m),move=new Map,stats=[]
 for(let [k,x,y,d,wall]of [[8784,-9.8125,-36.48,1,-36.68],[8856,-10.8875,-36.48,1,-36.68],[20178,-2.77,-35.275,0,-2.57],[20250,-2.77,-36.325,0,-2.57]]){
   let sign=d?1:-1,old=d?y:x,g=G.find(o=>o.first===k)
   assert(g.arr.length===144&&g.arr.every(f=>f.xyz.every(p=>Math.abs(p[d]-old)<.0176)),'ring geometry')
   let angle=7*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
   let point=p=>{
     let a=(p[d]-old)*sign,b=p[2]-1.65001,q=p.slice()
     q[d]=wall+sign*(a*c-b*s+.0292)
     q[2]=1.65001+b*c+a*s
     return q
   }
   for(let f of g.arr)for(let [i,p]of f.xyz.entries())move.set(f.v[i],point(p))
   stats.push({k,x,y,d,wall,sign,faces:g.arr.length})
 }
 let out=F.map(f=>({...face33(m,f),xyz:f.xyz.map((p,j)=>move.get(f.v[j])||p)}))
 return {out,stats,vertices:move.size}
}
function roof81(m,shift=1,minor=1){
 let F=planes(m),out=[],cuts=[],move=new Map()
 // Gable fronts follow the outer edge of the existing coping, with the inner roof endpoint retained.
 for(let [i,j,edge,center]of [[33,1,-50.30,6.25],[36,0,14.65,-41.40],[39,0,-2.15,-41.40]]){
    let f=F[i]
    for(let [k,v]of f.v.entries()){
       let p=f.xyz[k],q=p.slice()
       q[j]+=shift*(edge-q[j])
       if(p[2]<22)q[1-j]+=shift*(Math.sign(q[1-j]-center)*3.98+center-q[1-j])
       else q[2]+=shift*(27.32-q[2])
       move.set(v,q)
    }
 }
 // Secondary gables use the same source envelope when requested.
 for(let [i,limit,c]of [[42,-48.90,-12.75],[45,-48.90,-5.75],[48,-35.8,-4.75],[51,-35.8,-11.75]]){
    let f=F[i]
    for(let [k,v]of f.v.entries()){
       let p=f.xyz[k],q=p.slice()
       q[1]+=minor*(limit-q[1])
       if(p[2]<22)q[0]+=minor*(Math.sign(q[0]-c)*2.13+c-q[0])
       else q[2]+=minor*(23.42-q[2])
       move.set(v,q)
    }
 }
 for(let [k,v]of F[276].v.entries()){
    let p=F[276].xyz[k]
    if(Math.abs(p[1]+49.9)<.000005)move.set(v,[p[0],F[9].xyz[1][1],F[9].xyz[1][2]])
 }
 // Join the two halves of the lower return at the same exact coordinates.
 for(let f of [F[484],F[485]])for(let [i,p]of f.xyz.entries())for(let q of F[436].xyz){
   if(Math.hypot(...sub(p,q))<.00005)move.set(f.v[i],q)
 }
 for(let f of F){
    if([416,419,420].includes(f.f)){
       let P=f.xyz.map(x=>x.slice(0,2)),rect=[[-2.83,-35.635],[-2.35,-35.635],[-2.35,-34.231],[-2.83,-34.231]]
       // Use the same edge locations as the adjacent return, including the shared notch.
       let left=f.n[2]<0
       let seg=rect.map((p,i)=>{let q=rect[(i+1)%rect.length];return {p:[p,q],n:[q[1]-p[1],p[0]-q[0]]}})
       let ring=snap55({P:left?P.slice().reverse():P},seg,1e-9)
       assert(ring&&ring.length===1,'notch '+f.f)
       let shape=ring[0].map(v=>{
           let p=[...v,f.xyz[0][2]]
           return {p,uv:affine18(f,p)}
       })
       let T=tri8(left?shape.reverse():shape,f.n,Math.sign(ar(f.uv)),'joint'+f.f)
       assert(T,'notch UV '+f.f)
       out.push(...T.out);cuts.push([f.f,T.out.length])
    }else out.push({...face33(m,f),xyz:f.xyz.map((p,i)=>move.get(f.v[i])||p)})
 }
 return {out,cuts,vertices:move.size}
}
function entry85(m,t){
 let p=t===0?knobs81(m):{out:planes(m).map(f=>face33(m,f))}
 let F=planes(m),L=groupFaces(m),trim=L.find(o=>o.first===(t?2686:8928)),arr=trim.arr
 assert(arr.length===12,'diamond')
 let idx=new Set(arr.map(v=>v.f))
 let pieces=t?[[-15.75,-11.557],[-9.143,-3.072]]:[[-15.75,-11.577],[-9.123,-3.322]]
 let out=p.out.slice(),ranges=[]
 for(let [j,[a,b]]of pieces.entries()){
    let at=out.length
    for(let f of arr){
       let xyz=f.xyz.map(q=>[q[0]<-10?a:b,q[1]-.030,q[2]])
       let uv=f.xyz.map((q,i)=>Math.abs(f.n[0])<.1?affine18(f,[xyz[i][0],q[1],q[2]]):f.uv[i])
       let v={xyz,uv,section:'belt'+j}
       if(j)out.push(v)
       else out[f.f]=v
    }
    ranges.push({a,b,indices:j?arr.map((q,i)=>at+i):arr.map(f=>f.f)})
 }
 let bars=[]
 if(!t)for(let [k,axis,dir]of [[8778,1,-1],[20172,0,1]]){
    let G=L.find(g=>g.first===k)
    for(let f of G.arr)out[f.f]={...out[f.f],xyz:f.xyz.map(p=>{
        let q=p.slice();q[axis]+=dir*.073
        return q
    })}
    bars.push(G.arr.map(f=>f.f))
 }
 return {out,bars,ranges,rings:p.stats}
}
const tips86=[[13.95,-48.8,30],[13.85,-33.5,27.2],[-2.45,-49.2,26.2]]
function seat86(m,t,pack){
 let F=planes(m),G=groupFaces(m),bases=t?[4210,4951,5020]:[13971,16345,16438]
 for(let k of bases){
   let g=G.find(o=>o.first===k),lo=limits(g.arr.flatMap(f=>f.xyz.flat()))[0][2]
   assert(g.arr.length===20)
   for(let f of g.arr)pack.out[f.f]={...pack.out[f.f],xyz:f.xyz.map(p=>p[2]<lo+.1?add(p,[0,0,-[.52,.61,.73][bases.indexOf(k)]]):p)}
 }
 return pack
}
function far86(m,mid,s=1){
 let a=roof81(m,1,s),out=[],positions=[],count=0
 const old=planes(m),F=planes(mid)
 for(let f of a.out){
    if(f.orig>=102&&f.orig<122||f.orig>=150&&f.orig<174)continue
    out.push(f)
 }
 for(let [i,[x,y,z]]of tips86.entries()){
    let cut=[.52,.61,.73][i],xs=i?.086603:.096712,ys=i?.08:.096712
    let idx=out.length
    for(let j=150;j<=161;j++){
       if(j===158||j===159)continue
       let g=old[j],f=face33(m,g),xyz=f.xyz.map(p=>[x+Math.sign(p[0]-13.85)*xs,y+Math.sign(p[1]+33.5)*ys,p[2]>27.7?z+.85:z-cut])
       out.push({xyz,section:'rod'+i,uv:f.uv,orig:800+i*12+j-150})
    }
    positions.push({i,idx,x,y,z,xs,ys,cut})
 }
 // Door return from the middle tier at the projecting west entry.
 let section="west",d=groupFaces(mid).find(g=>g.first===6456)
 assert(d.arr.length===10)
 let first=out.length
 for(let f of d.arr){
    let oldUV=old[f.n[2]>.6?388:392].uv
    let p=f.xyz,positive=f.n.some(x=>x>.95),u=f.n[2]>.9?387:392
    out.push({xyz:f.xyz.map(p=>p[0]<-3?[-2.925,p[1],p[2]]:p),uv:oldUV,section,orig:900+f.f})
 }
 let L=limits(d.arr.flatMap(f=>f.xyz.flat())),[a0,b0]=L
 a0[0]=-2.925
 let nodes=[[a0[0],a0[1],a0[2]],[a0[0],a0[1],b0[2]],[a0[0],b0[1],b0[2]],[a0[0],b0[1],a0[2]]]
 for(let [j,k]of [[0,1,2],[0,2,3]].entries())out.push({xyz:k.map(h=>nodes[h]),uv:old[387+j].uv,section,orig:990+j})
 return {out,positions,first,cuts:a.cuts}
}
function foster86(m,t,mid,s=1){
 return t<2?seat86(m,t,entry85(m,t)):far86(m,mid,s)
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


function wallGroups87(out){
 let F=planes(surfaces15(out)),targets=F.filter(f=>{
    let key=f.orig
    return key>=900||key<18&&Math.abs(f.n[2])<.01||key>=18&&key<54&&f.n[2]>-.1||key>=438&&key<468&&Math.abs(f.n[2])<.02
 })
 let result=[]
 for(let f of targets){
    let r=result.find(g=>dot(g.n,f.n)>.9999999&&Math.abs(g.c-dot(f.xyz[0],g.n))<.00002&&g.portal===(f.orig>=900))
    if(!r){
       let n=f.n,x=unit([-n[1],n[0],0])
       if(Math.abs(n[2])>.999)x=[1,0,0]
       let y=unit(cross(n,x))
       r={n,c:f.w,x,y,f:[],ids:[],portal:f.orig>=900,priority:f.orig>=900?1.7:f.orig<18?1:f.orig<54?.72:.94}
       result.push(r)
    }
    r.f.push(f);r.ids.push(f.orig)
 }
 for(let r of result){
    let all=r.f.flatMap(f=>f.xyz.map(p=>[dot(p,r.x),dot(p,r.y)]))
    let [low,high]=limits(all.flat(),2)
    r.l=low;r.extent=sub(high,low);r.area=r.f.reduce((a,b)=>a+b.area,0)
 }
 return result
}
function fit87(charts,density,size=1024,border=6){
 let items=charts.map((g,i)=>{
    let [w,h]=g.extent.map(d=>Math.max(6,Math.ceil(d*density*g.priority))+border*2)
    return {i,w,h}
 }).sort((a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)||b.w*b.h-a.w*a.h)
 let choices=[[512,0,size-512,size],[0,0,size,size-512]]
 let placed=[]
 for(let t of items){
   let best=null
   for(let [x,y,w,h] of choices)for(let flip of [false,true]){
     let [u,v]=flip?[t.h,t.w]:[t.w,t.h]
     if(u>w||v>h)continue
     let score=(Math.min(w-u,h-v))*10000+Math.max(w-u,h-v)
     if(!best||score<best.score)best={id:t.i,x,y,w:u,h:v,flip,score}
   }
   if(!best)return null
   let {x:a,y:b,w:c,h:d}=best
   let newFree=[]
   for(let [x,y,w,h]of choices){
     if(x>=a+c||x+w<=a||y>=b+d||y+h<=b){newFree.push([x,y,w,h]);continue}
     if(x<a)newFree.push([x,y,a-x,h])
     if(x+w>a+c)newFree.push([a+c,y,w+x-a-c,h])
     if(y<b)newFree.push([x,y,w,b-y])
     if(y+h>b+d)newFree.push([x,b+d,w,h+y-b-d])
   }
   choices=newFree.filter(([x,y,w,h],i)=>w>=6&&h>=6&&!newFree.some(([a,b,c,d],j)=>i!==j&&x>=a&&y>=b&&x+w<=a+c&&y+h<=b+d&&(c*d>w*h||j<i)))
   placed.push(best)
 }
 return placed
}
function unwrap87(far,density=15,size=1024,border=6){
 const charts=wallGroups87(far.out),positions=fit87(charts,density,size,border)
 assert(positions,'atlas full')
 let mapped=far.out.map(f=>({...f,uv:f.uv.map(([u,v])=>[u*512/size,v*512/size])}))
 let used=0
 for(let pos of positions){
    let {id,x,y,w,h,flip}=pos,c=charts[id],W=w-2*border,H=h-2*border
    c.pos=pos
    for(let f of c.f){
       mapped[f.f].uv=f.xyz.map(p=>{
          let s=(dot(p,c.x)-c.l[0])/c.extent[0],t=(dot(p,c.y)-c.l[1])/c.extent[1]
          return [(x+border+(flip?1-t:s)*W)/size,1-(y+border+(flip?1-s:1-t)*H)/size]
       })
    }
    used+=w*h
 }
 return {out:mapped,charts,density,size,used,border}
}
function pack88(A,t,g){
 let F=planes(A)
 return g.map((f,k)=>{
   if(t===2)return {xyz:f.xyz,uv:f.uv,v:f.v,section:f.section}
   let a=F[k]
   if(!a||f.xyz.some((p,j)=>p.some((u,h)=>u!==a.xyz[j][h]))||f.uv.some((p,j)=>p.some((u,h)=>u!==a.uv[j][h])))return {xyz:f.xyz,uv:f.uv,v:f.v,section:f.section}
   return f
 })
}
function bake88(entry,unwrap,fbody,texture,roles=['BaseColor','MaskMap','Normal','ControlMask','Emissive'],factor=1){
 let N=planes(entry),S=scene32(entry),F=planes(fbody),old=planes(surfaces15(unwrap.old)),K=unwrap.size
 let result={},ref={},sources={},hits=0,miss=0,covered=0,skipped=0,details=[],fill=0,gap=0
 for(let tag of roles){
    let img=ref[tag]=texture(tag),n=sources[tag]=texture(tag,false,true),c=img.c
    assert(img.W===512&&img.H===512&&n.c===c,'old atlas')
    let dst=result[tag]=new Uint8Array(K*K*c)
    let defaults={BaseColor:[145,138,122,255],MaskMap:[0,0,0,89],Normal:[128,128,255],Emissive:[0,0,0],ControlMask:[0,0,0,0]}[tag]
    if(defaults.some(v=>v!==0)){
        dst.set(defaults)
        for(let k=c;k<dst.length;k*=2)dst.copyWithin(k,0,k)
    }
    for(let i=0;i<512;i++)dst.set(img.colors.subarray(i*512*c,(i+1)*512*c),((K-512+i)*K)*c)
    if(tag==='Emissive'||tag==='ControlMask')assert(img.colors.every(x=>x===0)&&n.colors.every(x=>x===0),'constant map')
 }
 let active=roles.filter(t=>!['ControlMask','Emissive'].includes(t))
 for(let [id,c]of unwrap.charts.entries()){
    let {x,y,w,h}=c.pos,D=c.f.map(f=>({f:F[f.f],P:F[f.f].uv.map(([u,v])=>[K*u,K*(1-v)])}))
    let row={id,faces:c.ids,matched:0,missing:0,source:new Set,core:0}
    let cache=new Map(),dir=mul(c.n,-1)
    let forward=c.portal?.62:c.ids[0]<18?.72:c.ids[0]>=438?.21:.42
    let depth=c.portal?.68:c.ids[0]<18?.74:c.ids[0]>=438?.40:.46
    let cone=c.portal?.52:c.ids[0]<18?.57:c.ids[0]>=438?.5:.63
    let fillWidth=unwrap.border+.3
    for(let i=y;i<y+h;i++)for(let j=x;j<x+w;j++){
       let P=[j+.5,i+.5],v=nearest65(P,D)
       if(v.d>fillWidth){skipped++;continue}
       if(v.d>1)fill++;else {covered++;row.core++}
       let fac=v.d>1?1:factor
       let sums=active.map(()=>[0,0,0,0])
       for(let k=0;k<fac;k++)for(let l=0;l<fac;l++){
          let z=fac===1?v:nearest65([j+(k+.5)/fac,i+(l+.5)/fac],D)
          let f=z.q.f,p=rayBlend32(f.xyz,z.u,z.v)
          let ray=S.intersect(plus(p,c.n,forward),dir,forward+depth,h=>dot(h.n,c.n)>cone)
          let src,uv,im
          if(ray.f){
             hits++;row.matched++;row.source.add(ray.i);gap=Math.max(gap,Math.abs(ray.d-forward))
             src=ray.f;uv=rayBlend32(src.uv,ray.u,ray.v);im=sources
          }else{
             miss++;row.missing++
             src=old[f.f];uv=rayBlend32(src.uv,z.u,z.v);im=ref
          }
          for(let t=0;t<active.length;t++){
             let tag=active[t],a=sums[t],u=im[tag],b=uv[0],d=uv[1]
             let X=sample52(u,b,d,0),Y=sample52(u,b,d,1),Z=sample52(u,b,d,2)
             if(tag==='Normal'){
                let id=f.f*1000000+(ray.f?src.f:500000+src.f),rot=cache.get(id)
                if(!rot){rot=orient67(src,f);cache.set(id,rot)}
                let dx=X-128,dy=Y-128
                X=128+rot[0]*dx+rot[1]*dy;Y=128+rot[2]*dx+rot[3]*dy
             }
             a[0]+=X;a[1]+=Y;a[2]+=Z
             if(u.c===4)a[3]+=sample52(u,b,d,3)
          }
       }
       for(let t=0;t<active.length;t++){
          let tag=active[t],a=sums[t],ch=ref[tag].c,o=(i*K+j)*ch,dst=result[tag]
          for(let k=0;k<ch;k++)dst[o+k]=Math.max(0,Math.min(255,Math.round(a[k]/(fac*fac))))
       }
    }
    row.source=row.source.size;details.push(row)
 }
 return {result,stats:{hits,miss,covered,fill,skipped,gap,details}}
}
function nearest65(p,F){
 let best=null
 for(let q of F){
   let [a,b,c]=q.P,D=ar(q.P),x=ar([a,p,c])/D,y=ar([a,b,p])/D
   if(x>=-1e-10&&y>=-1e-10&&x+y<=1.0000000001)return {q,u:x,v:y,d:0}
   for(let [i,k] of [[0,1],[1,2],[2,0]]){
     let l=q.P[i],r=q.P[k],u=sub(r,l),t=Math.max(0,Math.min(1,dot(u,sub(p,l))/dot(u,u)))
     let d=Math.hypot(...sub(p,plus(l,u,t)))
     if(!best||d<best.d){
       let z=[0,0,0];z[i]=1-t;z[k]=t
       best={q,u:z[1],v:z[2],d}
     }
   }
 }
 return best
}
function axes67(f){
 let a=sub(f.xyz[1],f.xyz[0]),b=sub(f.xyz[2],f.xyz[0]),c=sub(f.uv[1],f.uv[0]),d=sub(f.uv[2],f.uv[0]),det=c[0]*d[1]-c[1]*d[0]
 let U=unit(mul(sub(mul(a,d[1]),mul(b,c[1])),1/det)),V=mul(unit(cross(f.n,U)),Math.sign(det))
 return [U,V,f.n]
}
function orient67(src,dst){
 let [X,Y,N]=axes67(src),[x,y,n]=axes67(dst)
 let v=cross(N,n),c=dot(N,n)
 if(c<-.99)return [1,0,0,1]
 let rot=q=>add(q,add(cross(v,q),mul(cross(v,cross(v,q)),1/(1+c))))
 let U=rot(X),V=rot(Y)
 return [dot(x,U),dot(x,V),dot(y,U),dot(y,V)]
}

function miter92(g,d){
 const sign=d?1:-1,cap=g.arr.filter(q=>Math.abs(q.n[d])<.0001)
 assert(g.arr.length===216&&cap.length===72,'arch cap count')
 let faces=Array.from({length:36},(_,i)=>[cap[i],cap[i+36]])
 let ends=faces.map(Q=>{
    let A=Array.from(new Map(Q.flatMap(f=>f.v.map((v,j)=>[v,f.xyz[j]]))).entries()).sort((a,b)=>sign*(a[1][d]-b[1][d]))
    assert(A.length===4)
    let [back,u,v,front]=A,p=mul(add(back[1],front[1]),.5)
    assert(Math.hypot(...sub(p,mul(add(u[1],v[1]),.5)))<.00002)
    return {back,front,p,sides:[u,v]}
 })
 let map=new Map,discard=new Set,joints=0,maxShift=0
 for(let i=1;i<35;i+=2){
    let a=ends[i],b=ends[i+1],p=mul(add(a.p,b.p),.5)
    assert(Math.hypot(...sub(a.p,b.p))<.00002,'continuity')
    for(let [v,q]of a.sides){
       let u=sub(q,p),[w,r]=b.sides.find(([,r])=>dot(sub(r,p),u)>0)
       let x=sub(r,p),y=plus(p,add(u,x),1/(1+dot(unit(u),unit(x))))
       map.set(v,y);map.set(w,y)
       maxShift=Math.max(maxShift,Math.hypot(...sub(q,y)),Math.hypot(...sub(r,y)))
    }
    for(let f of [...faces[i],...faces[i+1]])discard.add(f.f)
    joints++
 }
 for(let a of ends){
    let [id,old]=a.back,q=old.slice()
    q[d]=d?-36.204:-3.046
    map.set(id,q)
 }
 let records=[]
 for(let f of g.arr){
    if(discard.has(f.f))continue
    let xyz=f.xyz.map((p,i)=>map.get(f.v[i])||p)
    let n=unit(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0])))
    assert(dot(f.n,n)>.20,'miter fold '+f.f)
    records.push({xyz,uv:f.uv,section:"miter"+g.first,oid:f.f})
 }
 let count=new Map
 for(let f of records)for(let [i,u]of f.xyz.entries()){
    let p=u.join(),q=f.xyz[(i+1)%3].join(),k=p<q?[p,q].join('|'):[q,p].join('|')
    let r=count.get(k)||[0,0];r[0]++;r[1]+=p<q?1:-1;count.set(k,r)
 }
 let open=[...count.values()].filter(q=>q[0]!==2||q[1]!==0)
 assert(!open.length,'trim seam '+g.first+' '+open.length)
 return {id:g.first,records,stats:{id:g.first,old:g.arr.length,after:records.length,joints,open:open.length,maxShift,edges:count.size}}
}
function portals92(N,A){
 const G=groupFaces(N),src=planes(N),byid=k=>G.find(q=>q.first===k),stone=[],all=new Set(),sash=[]
 const hoops=[8556,8670,19950,20064].map(k=>miter92(byid(k),k<10000?1:0))
 for(let h of hoops){
    for(let p of byid(h.id).arr)all.add(p.f)
    stone.push(...h.records)
 }
 for(let id of [8664,20058]){
    let g=byid(id),d=id<10000?1:0
    for(let f of g.arr){
       let xyz=f.xyz.map(p=>{
          let q=p.slice()
          if(d?Math.abs(q[1]+36.155)<.00005:Math.abs(q[0]+3.095)<.00005)q[d]=d?-36.204:-3.046
          return q
       })
       stone.push({oid:f.f,xyz,uv:f.uv,section:'sill'+id})
       all.add(f.f)
    }
 }
 const panel=byid(4803).arr.filter(f=>f.f>=8428&&f.f<=8555||f.f>=28764&&f.f<=28904)
 let side=byid(19822).arr
 assert(panel.length===269&&side.length===269,'arch opening')
 for(let [k,arr]of [panel,side,byid(8778).arr,byid(20172).arr].entries()){
    for(let f of arr)sash.push({xyz:A.out[f.f].xyz,uv:f.uv,section:'portal'+k,oid:f.f})
 }
 return {all,stone,sash,stats:hoops.map(q=>q.stats)}
}
function compose92(m,t,r,stone,option=2){
 let discard=t===0?stone.all:new Set(),out=[],G=groupFaces(m)
 if(t===1){
    for(let g of G)if([2682,6456,6461].includes(g.first))for(let f of g.arr)discard.add(f.f)
    for(let i=0;i<5;i++){discard.add(2677+i);discard.add(9196+i)}
    assert(discard.size===36)
 }
 for(let [i,f]of r.out.entries()){
    if(!discard.has(i))out.push({...f,origin_index:i})
 }
 if(t===1)out.push(...stone.sash)
 for(let f of stone.stone){
    if(t===1&&option===1&&['miter8670','miter20064'].includes(f.section))continue
    out.push(f)
 }
 return out
}
function archVolume93(stone){
 let G=stone.sash.filter(q=>q.section==='portal1'&&q.xyz.every(p=>Math.abs(p[0]+2.57)<.00004)),P=Array.from(new Map(G.flatMap(q=>q.xyz.map(p=>[p.slice(1).join(','),p.slice(1)]))).values())
 assert(G.length===19&&P.length===21,'arch template')
 let center=[-35.8,1.8],rank=p=>Math.atan2(p[1]-center[1],p[0]-center[0])
 P.sort((a,b)=>rank(a)-rank(b))
 let C=[]
 for(let i=0;i<P.length;i++){
    let a=P[i],b=P[(i+1)%P.length],n=unit([0,a[1]-b[1],b[0]-a[0]]),v=dot([0,...a],n)
    assert(P.every(p=>dot([0,...p],n)-v>=-.000001),'non-convex')
    C.push({n,v})
 }
 return {P,C:[{n:[1,0,0],v:-3.12},{n:[-1,0,0],v:2.5695},...C.sort((a,b)=>Math.abs(b.n[1])+b.n[2]-Math.abs(a.n[1])-a.n[2])]}
}
function clip93(src,C,epsilon=.0000001,filtered=false,stats=null){
 for(let {n,v}of C)if(src.every(q=>dot(q.p,n)-v<=epsilon))return [src]
 let work=src,parts=[]
 for(let {n,v}of C){
   let A=[],B=[],D=work.map(q=>dot(q.p,n)-v).map(d=>Math.abs(d)<=epsilon?0:d)
   if(D.every(x=>x>=0))continue
   if(D.every(x=>x<=0))return [src]
   for(let [i,p]of work.entries()){
      let j=(i+1)%work.length,q=work[j]
      if(D[i]>=0)A.push(p)
      if(D[i]<=0)B.push(p)
      if(D[i]*D[j]<0){
         let f=D[i]/(D[i]-D[j]),k={p:plus(p.p,sub(q.p,p.p),f),uv:plus(p.uv,sub(q.uv,p.uv),f)}
         A.push(k);B.push(k)
      }
   }
   if(B.length>2)parts.push(B)
   work=A
 }
 if(!filtered&&parts.length>1){
    let live=C.filter(({n,v})=>{
       let c=work.filter(q=>Math.abs(dot(q.p,n)-v)<=epsilon*1.01)
       if(c.length<2)return false
       return c.some(p=>Math.hypot(...sub(p.p,c[0].p))>1.e-7)
    })
    let Q=clip93(src,live,epsilon,true)
    let area=p=>p.reduce((s,q)=>s+q.slice(2).reduce((v,w,j)=>v+Math.hypot(...cross(sub(q[j+1].p,q[0].p),sub(w.p,q[0].p)))*.5,0),0)
    let drift=Math.abs(area(Q)-area(parts))
    if(drift<1.e-9&&Q.length<=parts.length){
       if(stats){stats.merge+=parts.length-Q.length;stats.err+=drift}
       return Q
    }
 }
 return parts
}
function makePoly93(P,f,stats){
 let ar0=Q=>Q.slice(2).reduce((v,p,j)=>v+Math.hypot(...cross(sub(Q[j+1].p,Q[0].p),sub(p.p,Q[0].p)))/2,0)
 let a=ar0(P)
 if(a<1.e-8){stats.missed+=a;return []}
 let s=Math.sign(ar(f.uv)),T=tri8(P,f.n,s,'cut')
 if(!T){T=adjust93(P,f.n,s);if(T){stats.rescue++;stats.patch+=a;stats.maxUv=Math.max(stats.maxUv,T.delta)}}
 if(!T){
    let u=P.reduce((v,p)=>add(v,p.uv),[0,0]).map(x=>x/P.length)
    outer:for(let i of [1,1.002,1.015,1.08,1.2,1.5,2,3,4,8])for(let x of [0,-1,1,-2,2,-3,3])for(let y of [0,1,-1,2,-2,3,-3]){
       let q=P.map(v=>({p:v.p,uv:add(plus(u,sub(v.uv,u),i),[x/8192,y/8192])}))
       if(q.some(t=>t.uv.some(v=>v<0||v>1)))continue
       T=tri8(q,f.n,s,'cut')
       if(T){
          stats.rescue++;stats.patch+=a;stats.maxUv=Math.max(stats.maxUv,...q.map((v,j)=>Math.hypot(...sub(v.uv,P[j].uv))))
          break outer
       }
    }
    if(!T){
       if(a<.0000002){stats.missed+=a;return []}
       throw Error('clip '+JSON.stringify([a,f.f,P]))
    }
 }
 return T.out
}
function open93(m,t,out,stone){
 let domain=archVolume93(stone),S=surfaces15(out),labels=new Map(groupFaces(m).flatMap(g=>g.arr.map(q=>[q.f,g.first])))
 let result=[],stats={err:0,merge:0,affected:0,before:0,after:0,patch:0,rescue:0,missed:0,maxUv:0,tri:0,classes:{}}
 for(let [i,f]of planes(S).entries()){
    let rec=out[i],g=labels.get(rec.origin_index)
    if(g==null||!t&&[19822,20172,20178,20250].includes(g)||![[0,-3.12,-2.5695],[1,-36.851,-34.749],[2,.39997,4.21]].every(([k,x,y])=>f.xyz.some(p=>p[k]>=x)&&f.xyz.some(p=>p[k]<=y))){
       result.push(rec);continue
    }
    let base=f.xyz.map((p,j)=>({p,uv:f.uv[j]}))
    let parts=clip93(base,domain.C,.0000023,false,stats)
    if(parts.length===1&&parts[0]===base){result.push(rec);continue}
    let list=parts.flatMap(P=>makePoly93(P,f,stats))
    let after=list.reduce((s,q)=>s+Math.hypot(...cross(sub(q.xyz[1],q.xyz[0]),sub(q.xyz[2],q.xyz[0])))/2,0)
    assert(after<=f.area+.000012,'area '+i)
    stats.before+=f.area;stats.after+=after;stats.affected++;stats.tri+=list.length
    stats.classes[g]=(stats.classes[g]||0)+1
    result.push(...list.map(q=>({...q,section:'op'+g,origin_index:rec.origin_index})))
 }
 return {out:result,stats,domain}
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

function uncover78(m,oldw,neww,N=6){
  let B=scene32(m),S=scene32(neww),counts=0,removed=0,hidden=0,miss=0,gaps=[],lost=0,clear=0,examples=[]
  for(let f of planes(oldw))for(let i=0;i<N;i++)for(let j=0;i+j<N;j++){
     counts++
     let p=rayBlend32(f.xyz,(i+.4271)/N,(j+.253)/N),h=S.closest(p,f.n,.06,.999)
     if(h.i>=0)continue
     removed++
     let a=f.area*2/N/(N+1)
     lost+=a
     let q=B.intersect(plus(p,f.n,-.000005),f.n,20,g=>dot(g.n,f.n)>.05)
     if(q.i>=0){hidden++;gaps.push(q.d)}
     else {miss++;clear+=a;if(examples.length<5)examples.push([f.f,nd(p,5)])}
  }
  return {counts,removed,lost,hidden,miss,clear,examples,gap:gaps.length?quant(gaps,[0,.05,.5,.95,1],7):null}
}

function enclosed82(ms,grid,levels=[.03,.18,.38],count=32,reach=5){
 let [N,M,F]=ms,s=ms.map(m=>scene32(m)),x=topAndBottom(M,grid),y=topAndBottom(F,grid),rows=[],zn=[],shift=0
 let {origin,W,H,off,step}=grid
 for(let k=0;k<W*H;k++){
    if(x.d[k]===Infinity||y.d[k]===Infinity||Math.abs(x.d[k]-y.d[k])<=.05||(x.d[k]<=.05)===(y.d[k]<=.05))continue
    let p=[origin[0]+step*(k%W+off[0]-W/2),origin[1]+step*(Math.floor(k/W)+off[1]-H/2),0]
    rows.push(p);zn.push([x.d[k],y.d[k]])
 }
 let hits=s.map(()=>[]),miss=s.map(()=>0),open=s.map(()=>[]),fromStreet=0,shared=0,tolerance=0,peak=0
 let perLevel=[]
 for(let z of levels){
    let face=new Set(),pass=s.map(()=>0),maxLocal=0,at=null,localShared=0,localAll=0,localClose=0
    for(let p of rows)for(let a=0;a<count;a++){
       let angle=(a+.0739)*Math.PI*2/count,n=[Math.cos(angle),Math.sin(angle),0],q=[p[0],p[1],z]
       let inner=s.map((o,j)=>o.intersect(q,n,reach,f=>dot(f.n,n)>.001))
       for(let i=0;i<inner.length;i++){
          let h=inner[i]
          if(h.i>=0){hits[i].push(h.d);pass[i]++}
          else {miss[i]++;if(open[i].length<4)open[i].push({p:nd(q,6),n:nd(n,6)})}
       }
       // Outward directions of this exposed quadrant, then trace back from beyond the tower ring.
       if(n[0]<=.05||n[1]>.5||dot(n,[p[0]-13.95,p[1]+48.8,0])<0)continue
       let src=plus(q,n,3.2),B=mul(n,-1)
       let H=s.map(o=>o.intersect(src,B,3.2,f=>dot(f.n,n)>.001))
       fromStreet++;localAll++
       if(H.some(t=>t.i<0))continue
       shared++;localShared++
       let d=Math.abs(H[1].d-H[2].d)
       peak=Math.max(peak,d)
       if(d>maxLocal){maxLocal=d;at={q,n,source:src,faces:H.map(k=>k.i),distances:H.map(h=>h.d)}}
       if(d<=.0001){tolerance++;localClose++}
    }
    perLevel.push({z,pass,localAll,localShared,localClose,maxLocal,at})
 }
 return {area:rows.length*grid.step**2,n:rows.length,range:limits(rows.flat()),z:limits(zn.flat(),2),samples:count*levels.length*rows.length,miss,open,hit_quantile:hits.map(x=>quant(x,[0,.5,.95,1],7)),fromStreet,shared,tolerance,peak,perLevel}
}
function design95(A){
 let base=A.map((m,t)=>foster86(m,t,A[1]))
 let arches=portals92(A[0],base[0]),plans=[]
 for(let t of [0,1]){
   let m=A[t],b=base[t],built=compose92(m,t,b,arches)
   let op=open93(m,t,built,arches),Z=scrub94(op.out)
   let byID=new Map,faces=Z.out.map((q,i)=>{
      if(q.origin_index!=null){
          if(!byID.has(q.origin_index))byID.set(q.origin_index,[])
          byID.get(q.origin_index).push(i)
      }
      return {xyz:q.xyz,uv:q.uv}
   })
   let index=k=>{let v=byID.get(k);assert(v&&v.length===1,'feature '+k);return v[0]}
   let ranges=b.ranges.map(q=>({...q,indices:q.indices.flatMap(k=>byID.get(k)||[])}))
   let old={rings:b.rings},next={ranges,rings:t?null:b.rings.map(q=>({...q,k:index(q.k)})),bars:t?[]:[8778,20172].map(k=>index(k))}
   plans.push({Z,faces,old,next,report:{doors:op.stats,passes:Z.passes,features:next}})
 }
 let atlas=unwrap87(base[2],13.4);atlas.old=base[2].out
 plans.push({faces:atlas.out,old:{},next:{},report:{spires:base[2].positions,portal:base[2].first,notches:base[2].cuts}})
 return {plans,atlas,arches}
}
function entry90(m,t,design){
 let F=planes(m),S=scene32(m),bars=design.ranges||[],ids=new Set(bars.flatMap(r=>r.indices))
 if(!ids.size&&t<2)for(let f of groupFaces(m).find(x=>x.first===(t?2686:8928)).arr)ids.add(f.f)
 const portals=[]
 for(let d of [1,0]){
    let n=d?[0,-1,0]:[1,0,0],wall=d?-36.68:-2.57,x=d?-10.35:-35.8,h=d?.994:.964
    let hists=[],join=0,samples=0,missing=0,trim=0,panel=0,gaps=[],layers={}
    for(let i=0;i<237;i++)for(let j=0;j<45;j++){
       let w=x+h*((i+.41123)/237*2-1),z=1.65+.2*(j+.3645)/45,p=d?[w,-33,z]:[-4,w,z]
       let q=S.intersect(p,n,5,f=>dot(f.n,n)<-.00001)
       samples++
       if(q.i<0){missing++;continue}
       let y=plus(p,n,q.d)[d],depth=(wall-y)*(d?-1:1)
       if(ids.has(q.i))trim++
       if(Math.abs(y-wall)<.003)panel++
       gaps.push(depth)
       layers[q.i]=(layers[q.i]||0)+1
    }
    let common=Object.entries(layers).sort((a,b)=>b[1]-a[1]).slice(0,8)
    portals.push({d,h,samples,trim,missing,panel,common,distance:gaps.length?quant(gaps,[0,.05,.5,.95,1],6):null})
 }
 let rings=[],buried=[]
 if(!t){
    for(let r of design.rings){
        let {k,x,y,d,wall,sign,faces}=r,G=groupFaces(m).find(q=>q.first===k),v=new Map()
        assert(G&&G.arr.length===faces,'ring group '+k)
        for(let g of G.arr)g.xyz.forEach((p,i)=>v.set(g.v[i],p))
        let A=[...v.values()],dist=[],gap=[],n=d?[0,1,0]:[-1,0,0],seen=0,attach=0
        for(let p of A){
          let a=(p[d]-wall)*sign,src=plus(p,n,.55-a),h=S.intersect(src,mul(n,-1),.7,f=>Math.abs(f.xyz[0][d]-wall)<.0003&&dot(f.n,n)>.99)
          if(h.i>=0){dist.push(a);gap.push(h.d-.55+a);if(h.d-.55+a<0)attach++}
          let test=S.intersect(plus(p,n,1.4),mul(n,-1),1.3,q=>!G.arr.some(h=>h.f===q.f))
          if(test.i>=0)seen++
        }
        rings.push({k,d,points:A.length,limits:limits(A.flat()),paired:dist.length,attach,obstructed:seen,length:quant(dist,[0,.5,1],6),seat:quant(gap,[0,.5,1],6)})
    }
    for(let [d,id,wall,sign] of [[1,design.bars?.[0]??8778,-36.68,1],[0,design.bars?.[1]??20172,-2.57,-1]]){
       let G=groupFaces(m).find(q=>q.first===id),range=limits(G.arr.flatMap(q=>q.xyz.flat()))
       buried.push({id,range,signed:range.map(v=>sign*(v[d]-wall))})
    }
 }
 return {portals,rings,buried}
}
function tips90(m,t){
 let F=planes(m),S=scene32(m),D=[]
 for(let [i,[x,y,z]]of tips86.entries()){
    let p=[x,y,z+1],n=[0,0,-1]
    let a=S.intersect(p,n,3),peak=p[2]-a.d
    let gs=groupFaces(m),g=gs.find(q=>q.arr.some(f=>f.f===a.i))
    assert(g,'rod missing')
    let ids=new Set(g.arr.map(q=>q.f)),[l,h]=limits(g.arr.flatMap(f=>f.xyz.flat())),foot=l[2],Z=[],V=[]
    assert(g.arr.length<100&&peak>z+.84,'tip '+a.i+' '+peak+' '+g.arr.length)
    let K=23,total=0,skip=0
    for(let j=0;j<K;j++)for(let k=0;k<K;k++){
       let p=[l[0]+(h[0]-l[0])*(j+.43125)/K,l[1]+(h[1]-l[1])*(k+.32348)/K,z+1]
       let q=S.intersect(p,n,2,f=>ids.has(f.f))
       if(q.i<0){skip++;continue}
       total++
       let s=S.intersect(p,n,3,f=>!ids.has(f.f)&&f.n[2]>.00001, .99996)
       if(s.i>=0){Z.push(p[2]-s.d-foot);V.push(s.i)}
    }
    D.push({i,first:g.first,count:g.arr.length,l,h,peak,foot,total,skip,contact:Z.length,supported:Z.filter(v=>v>=-.00001).length,surfaces:[...new Set(V)].slice(0,16),signed:quant(Z,[0,.05,.5,.95,1],6)})
 }
 return D
}
function sight95(m,t,stone){
 let G=scene32(m),portal=[]
 for(let d of [1,0]){
   let plane=d?-36.68:-2.57,origin=d?-35.9:-3.1195,dir=d?[0,-1,0]:[1,0,0]
   let P=stone.sash.filter(q=>q.section==='portal'+(d?0:1)&&q.xyz.every(p=>Math.abs(p[d]-plane)<.00005))
   let S=scene32(surfaces15(P)),[a,b]=limits(P.flatMap(f=>f.xyz.flat())),samples=0,missing=0,far=0,short=0,hit=[],solid=0,depths=[],outliers=[]
   let frontExamples=[],cut=0,onpost=0
   for(let i=0;i<127;i++)for(let j=0;j<181;j++){
      let p=a.slice()
      p[d]=origin
      p[1-d]=a[1-d]+.089+(i+.317)/127*(b[1-d]-a[1-d]-.178)
      p[2]=a[2]+.023+(j+.419)/181*(b[2]-a[2]-.046)
      let g=S.intersect(p,dir,1)
      if(!g.f)continue
      samples++
      let r=G.intersect(p,dir,1.4)
      if(!r.f){missing++;if(outliers.length<4)outliers.push([nd(p,5),null]);continue}
      let diff=g.d-r.d
      depths.push(diff)
      if(Math.abs(diff)<.00005)solid++
      if(diff>.00005&&diff<.069)onpost++
      if(diff>.069){
        short++;if(frontExamples.length<4)frontExamples.push([nd(p,5),r.i,diff])
      }
      if(diff<-.001){
        far++;if(outliers.length<4)outliers.push([nd(p,5),r.i,diff])
      }
      if(p[2]>=1.98&&p[2]<=2.35&&diff>.069)cut++
   }
   portal.push({d,samples,missing,solid,onpost,short,far,cut,depths:quant(depths,[0,.1,.5,.9,1],6),frontExamples,outliers})
 }
 return portal
}
function half91(colors,c,tag){
 let size=512,d=1024,out=new Uint8Array(size*size*c)
 const linear=Array.from({length:256},(_,i)=>i<11?i/(255*12.92):((i/255+.055)/1.055)**2.4)
 const srgb=v=>255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055)
 for(let i=0;i<size;i++)for(let j=0;j<size;j++){
   let x=(i*size+j)*c,k=(2*i*d+2*j)*c
   for(let h=0;h<c;h++,k++){
     let a=colors[k],b=colors[k+c],m=colors[k+d*c],n=colors[k+(d+1)*c]
     let v=h<3&&tag==='BaseColor'?srgb((linear[a]+linear[b]+linear[m]+linear[n])*.25):.25*(a+b+m+n)
     out[x+h]=Math.max(0,Math.min(255,Math.round(v)))
   }
 }
 return {W:size,H:size,c,colors:out}
}
function loss91(a,b){
 let acc=0,changed=0,peak=0,major=0
 for(let i=0;i<a.length;i++){
   let d=Math.abs(a[i]-b[i]);acc+=d;if(d)changed++;if(d>18)major++;peak=Math.max(peak,d)
 }
 return {acc,changed,major,peak,avg:+(acc/a.length).toFixed(6)}
}
function resolution91(info,get,texture,full){
 let M=get(1,'',true),V=get(1,'_Win',true),T=texture("BaseColor",false,true)
 let B=get(2),W=get(2,'_Win'),D=texture("BaseColor")
 let F=get(2,'',true),W2=get(2,'_Win',true),small=half91(full.colors,full.c,'BaseColor')
 let shots=[...info.cameras[0],...info.cameras[3],...info.cameras[4],...info.cameras[8]]
 let results=[],classes={}
 for(let s of shots)for(let wide of [true,false]){
    let cam={...s,W:wide?168:304,H:wide?114:206},opt={scale:2,sun:[-.54,-.52,.71]}
    let a=lit52(M,V,cam,T,null,opt).pixels,b=lit52(B,W,cam,D,null,opt).pixels
    let c=lit52(F,W2,cam,full,null,opt).pixels,d=lit52(F,W2,cam,small,null,opt).pixels
    let row={cam,source:loss91(a,b),large:loss91(a,c),small:loss91(a,d),internal:loss91(c,d)}
    results.push(row)
    let name=(wide?'low':'high')+(s.w>21?'General':'Local')
    let r=classes[name]??={values:0,source:0,large:0,small:0,max:0,major:0}
    r.values+=a.length;r.source+=row.source.acc;r.large+=row.large.acc;r.small+=row.small.acc
    r.max=Math.max(r.max,row.internal.peak);r.major+=row.internal.major
 }
 return {classes,results}
}
function plates90(oldBody,newBody,oldGlass,newGlass,t,recipe){
 let entryBefore=entry90(oldBody,t,recipe.old),entryAfter=entry90(newBody,t,recipe.next)
 let lower=[tips90(oldBody,t),tips90(newBody,t)]
 let glass=[windows67(oldBody,oldGlass,false,t),windows67(newBody,newGlass,true,t)]
 let filter=uncover78(newBody,oldGlass,newGlass)
 let contacts=[compactContact67(oldBody),compactContact67(newBody)]
 return {entryBefore,entryAfter,lower,glass,filter,contacts}
}
function evidence90(get,M,W,info){
 let {plans,atlas,arches}=design95(M),V=common84(W)
 let match=V.matches.map(g=>({charts:g.table.length,collisions:g.collisions,unmapped:g.unmapped,offset:quant(g.table.map(q=>q.matches[0].d)),maxResid:Math.max(...g.table.map(q=>q.matches[0].s))}))
 let data=plans.map((s,t)=>{
   let b=get(t,'',true),v=get(t,'_Win',true),w=get(0,'_Win',true)
   let raw=recheck67(s.faces,b),glass=recheck67(V.layers[t],v)
   assert(w.q.length===v.q.length&&w.q.every((x,j)=>x===v.q[j]),'ordered UV mismatch')
   let proof=plates90(M[t],b,W[t],v,t,s)
   let fp=float94(b),sight=[sight95(M[t],t,arches),sight95(b,t,arches)]
   assert(!proof.contacts[1].same_count&&!fp.zero&&!fp.uv&&proof.glass[1].p.fails===0&&proof.glass[1].any_orientation===0,'contact '+t)
   return {raw,glass,proof,fp,sight,report:s.report}
 })
 return {P:atlas,profile:{arches:arches.stats,match,data,trim:V.notes,fail:V.fail,aperture:archVolume93(arches)}}
}
function baked90(n,far,uv,texture){
 let paint=bake88(n,uv,far,texture,undefined,2),report={}
 for(let [role,data]of Object.entries(paint.result)){
    let f=texture(role,true,false),src=texture(role)
    assert(f.W===1024&&f.H===1024&&f.colors.length===data.length)
    let max=0,total=0,drift=0
    for(let i=0;i<data.length;i++){
      let d=Math.abs(f.colors[i]-data[i]);if(d)drift++;total+=d
      max=Math.max(max,d)
    }
    assert(!drift,'projection drift '+role+' '+drift+' '+max)
    report[role]={size:f.W,channels:f.c,drift,max,total,source:src.W,sha:shaFile(data)}
 }
 return {charts:uv.charts.length,used:uv.used,border:uv.border,density:uv.density,report,stats:paint.stats}
}
function measure35(info,get,texture){
 const A=[0,1,2].map(i=>get(i)),B=[0,1,2].map(i=>get(i,'',true)),W=A.map((_,i)=>get(i,'_Win')),V=A.map((_,i)=>get(i,'_Win',true))
 const {P,profile}=evidence90(get,A,W,info),atlas=baked90(B[0],B[2],P,texture)
 let config={origin:[0,-41,12],w:54,W:366,H:272,rings:[5,18,37,57],locals:info.cameras.flat()}
 let views=views35(config,B[1],A[2],B[2],V[1],W[2],V[2])
 let near=views35(config,B[1],A[0],B[0],V[1],W[0],V[0])
 let grade=[[.321752,.64196],[.75,.195],[.149,.51],[.119,.923]].map((off,i)=>{
   let g=gridSpec(A,off)
   return {g,previous:gridSurvey(A,g,!i),trial:gridSurvey(B,g,!i)}
 })
 let rim=[enclosed82(A,grade[0].g),enclosed82(B,grade[0].g,undefined,32,40)]
 let resolution=resolution91(info,get,texture,texture('BaseColor',true));return {profile,atlas,views,near,grade,rim,resolution}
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
