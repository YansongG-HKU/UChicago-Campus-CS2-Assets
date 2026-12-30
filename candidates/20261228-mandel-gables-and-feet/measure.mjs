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
 let body=screen52(m,cam,{front:true,uv:true,cut}),windows=w?screen52(w,cam,{front:true}):null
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

function profile(m,g,z){
 let {step,W,H,origin,off}=g
 let P=[W,H].map(n=>[new Float64Array(n).fill(Infinity),new Float64Array(n).fill(-Infinity)])
 let length=0,edges=0
 for(let f of planes(m)){
   let s=[]
   for(let j=0;j<3;j++){
     let p=f.xyz[j],q=f.xyz[(j+1)%3]
     if((p[2]<z)===(q[2]<z))continue
     s.push(plus(p,sub(q,p),(z-p[2])/(q[2]-p[2])))
   }
   if(s.length!==2)continue
   edges++;length+=Math.hypot(...sub(...s))
   for(let i=0;i<2;i++){
     let n=i?H:W,x0=origin[i]+(off[i]-n/2)*step,a=s[0],b=s[1]
     if(a[i]>b[i]){a=s[1];b=s[0]}
     if(b[i]-a[i]<1e-10)continue
     let left=Math.max(0,Math.ceil((a[i]-x0)/step)),right=Math.min(n-1,Math.floor((b[i]-x0)/step))
     for(let k=left;k<=right;k++){
        let y=a[1-i]+(b[1-i]-a[1-i])*((x0+k*step-a[i])/(b[i]-a[i]))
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
 let [p,q]=limits(ms.flatMap(m=>m.ref.bounds.flat()))
 let w=q[0]-p[0],h=q[1]-p[1],step=Math.max(.036,Math.ceil(1000*Math.max(Math.sqrt(w*h/520000),Math.max(w,h)/1340))/1000)
 let W=Math.ceil(w/step)+4,H=Math.ceil(h/step)+4,origin=[(q[0]+p[0])/2,(q[1]+p[1])/2,0]
 return {W,H,origin,w:W*step,h:H*step,step,off}
}
function stoneTile(src){
 const {W,H,c}=src,w=104,h=56;assert(W===2048&&H===W)
 let out=new Uint8Array(w*h*c)
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let x=Math.max(0,Math.min(8,i-7-Math.min(5,Math.max(0,Math.floor((i-4)/15)))*15))
    let y=Math.max(0,Math.min(16,j-7-(j>=28?25:0)))
    let u=10+x*4,v=1035+Math.floor(y*3.75)
    out.set(src.pixel(u,H-1-v),c*(i+j*w))
 }
 return {out,w,h,c}
}
function stamp(src,map,pos){
 let {out,w,h,c}=stoneTile(src),[x,y]=pos,{W,H,colors}=map;assert(c===map.c)
 let o=colors.slice()
 for(let j=0;j<h;j++)o.set(out.subarray(j*w*c,(j+1)*w*c),c*(x+(H-1-y-j)*W))
 return o
}
function blocks(near,t,pos){
 let groups=groupFaces(near),rows=[],out=[],width=t===2?1024:2048
 for(let [i,id]of [727,3072].entries()){
   let g=groups.find(v=>v.first===id),[a,b]=limits(g.arr.flatMap(t=>t.xyz.flat()))
   assert(g.arr.length===12&&Math.abs(b[2]-23.4)<1e-5)
   for(let f of g.arr){
      let k=f.n.findIndex(v=>Math.abs(v)>.99999)
      assert(k>=0)
      let side=k*2+(f.n[k]>0?1:0),x=pos[0]+7+15*side,y=pos[1]+7+25*i,u=(k+1)%3,v=(k+2)%3
      if(u===2){v=u;u=(k+2)%3}
      let xyz=f.xyz.map(([x,y,z])=>t===2&&z<23.2?[x,y,(y<-40||y>-4)?22.19:21.45]:[x,y,z])
      let h=v===2?17:9,w=u===0?9:7,h0=v===2&&t===2?21.45:a[v]
      let uv=xyz.map(p=>[(x+Math.round((p[u]-a[u])/(b[u]-a[u]))*w)/width,(y+(p[v]-h0)/(b[v]-h0)*h)/width])
      if(ar(uv)<0)uv=uv.map(([a,b])=>[(2*x+w)/width-a,b])
      out.push({xyz,uv,section:'terminal'+i})
   }
   rows.push({id,reference:[a,b],bounds:limits(out.slice(-12).flatMap(f=>f.xyz.flat()))})
 }
 return {rows,out}
}
function design(ms,l,positions){
 let [near,mid,far]=ms
 let {edits,units}=l===2?buttresses(mid,far):{edits:new Map,units:[]}
 let ledges=l===2?moveGables(mid,far,edits):[],tips=blocks(near,l,positions[l-1]),cut=new Set
 if(l===2)for(let i of [378,386,418])for(let j=0;j<8;j++)cut.add(i+j)
 let keep=planes(ms[l]).filter(f=>!cut.has(f.f)).map(f=>edits.get(f.f)||face33(ms[l],f))
 return {first:keep.length,faces:keep.concat(tips.out),cut:[...cut],tips:tips.rows,ledges,units}
}
function buttresses(mid,far){
 let grouped=[mid,far].map(m=>groupFaces(m)),box=g=>limits(g.arr.flatMap(f=>f.xyz.flat()))
 let reference=[372,401,1188,1219,1250,1281,1312,1343,1738,1767,2554,2585,2616,2647,2678,2709]
 let units=[],edits=new Map
 for(let [j,id]of [16,28,40,50,60,70,80,90,100,112,124,134,144,154,164,174].entries()){
    let near=reference[j],f=grouped[1].find(g=>g.first===id),[a,b]=box(f)
    let bars=grouped[0].filter(q=>q.first>=near).slice(0,6).map(box),[p,q]=bars[0]
    let x=+(id>=40&&id!==100&&id!==112),y=1-x,sg=(p[y]>[13.7075,-22][y]?1:-1),anchor=sg>0?p[y]:q[y],c=(p[x]+q[x])/2
    assert(Math.abs(q[x]-p[x]-.8)<1e-5&&Math.abs(q[y]-p[y]-1)<1e-5)
    let H=b[2],samples=[]
    assert(Math.abs((a[x]+b[x])/2-c)<.00005&&Math.abs(bars[5][1][2]-H)<.1)
    for(let k=0;k<320;k++){
       let t=(k+.5)/320,z=t*H,Q=bars.filter(([l,r])=>l[2]<=z&&z<=r[2])
       assert(Q.length>0)
       let W=Math.max(...Q.map(([l,r])=>r[x]-l[x])),D=Math.max(...Q.map(([l,r])=>Math.max((l[y]-anchor)*sg,(r[y]-anchor)*sg)))
       samples.push({t,z,W,D})
    }
    let old=[0,1].map(top=>limits(f.arr.flatMap(t=>t.xyz.filter(p=>top?p[2]>10:p[2]<.01).flat())))
    let oldW=old.map(([l,r])=>r[x]-l[x]),oldD=old.map(([l,r])=>Math.max((l[y]-anchor)*sg,(r[y]-anchor)*sg))
    // Linear taper. At 25 cm preserve the centre of the first half-metre.
    // Footprint half width at grade may differ by at most 2 mm.
    let w=.57,d=.47,base=(.8*H-w*.25)/(H-.25)
    assert(Math.abs(base-.8)<.004&&Math.abs(bars[4][1][x]-bars[4][0][x]-w)<.00001)
    let grade=[],full=[],rest=[]
    function score(ww,dd,test){
      let sum=0,N=0
      for(let {t,z,W,D}of samples){
        if(!test(z))continue
        let u=ww[0]+t*(ww[1]-ww[0]),v=dd[0]+t*(dd[1]-dd[0])
        sum+=.5*(u-W)**2+(v-D)**2;N++
      }
      return +Math.sqrt(sum/N).toFixed(7)
    }
    for(let [o,test]of [[full,z=>true],[grade,z=>z<.3],[rest,z=>z>=4]]){
       o.push(score(oldW,oldD,test),score([base,w],[1,d],test))
       assert(o[1]<o[0])
    }
    for(let t of f.arr){
      let xyz=t.xyz.map(p=>{
         let top=p[2]>5,a0=p.slice(),width=top?w:base,D=top?d:1
         a0[x]=c+(p[x]>c?1:-1)*width*.5
         if((p[y]-anchor)*sg>.2)a0[y]=anchor+sg*D
         return a0
      })
      edits.set(t.f,{xyz,v:t.v,uv:t.uv})
    }
    units.push({id,source:near,x,y,sg,anchor,c,H,oldW,oldD,base,w,d,full,grade,rest})
 }
 return {edits,units}
}
function moveGables(mid,far,edits){
 let gs=groupFaces(mid),notes=[]
 for(let [j,i]of [268,288].entries()){
    let src=gs.find(g=>g.first===[360,1726][j])
    let [p,q]=limits(src.arr.flatMap(f=>f.xyz.flat())),fs=planes(far).slice(i,i+20)
    let [u,v]=limits(fs.flatMap(t=>t.xyz.flat()))
    assert(Math.abs(q[1]-p[1]-.3)<.00001)
    let body=planes(far)[10+j].xyz,sill=body[0][1],sign=j===0?-1:1
    let back=sill-sign*.05,front=j===0?p[1]:q[1]
    let [lo,hi]=limits(body.flat()),A=Infinity,B=-Infinity,deep=Infinity
    let left=fs[0].xyz[1],top=fs[0].xyz[0]
    assert(Math.abs(top[2]-22.083)<.001&&Math.abs(hi[2]-22)<.0001)
    for(let k=0;k<=1000;k++){
       let x=lo[0]+(hi[0]-lo[0])*k/1000,dx=Math.abs(x-top[0])
       let lower=hi[2]-.04-(hi[2]-.04-left[2])*dx/(top[0]-left[0])
       let z=hi[2]-(hi[2]-lo[2])*dx*2/(hi[0]-lo[0])
       let outer=v[2]-(v[2]-fs[2].xyz[1][2])*dx/(top[0]-u[0])
       A=Math.min(A,z-lower);B=Math.max(B,z-lower);deep=Math.min(deep,outer-z)
    }
    assert(A>.0399&&deep>.0399)
    for(let f of fs){
       let xyz=f.xyz.map(([x,y,z])=>[x,(y<.5*(u[1]+v[1]))===!j?front:back,Math.abs(z-top[2])<.001?hi[2]-.04:z])
       edits.set(f.f,{xyz,uv:f.uv,v:f.v})
    }
    notes.push({start:i,mid:src.first,y:[u[1],v[1]],target_y:[p[1],q[1]],new_y:[front,back],seat:[A,B],exterior:deep})
 }
 return notes
}
function openings(middle,window){
 const middleGroups=groupFaces(middle),drop=new Set(),more=[],panes=[]
 for(let [start,first,second]of [[105,206,212],[124,1642,1648],[181,272,278]]){
   let old=planes(window).slice(start,start+19),gs=[first,second].map(x=>middleGroups.find(g=>g.first===x))
   let points=new Map(),next=new Map(),uv=new Map(),panel=old[0].n
   for(let f of old){
     drop.add(f.f)
     for(let j=0;j<3;j++){
       let k=f.v[j],t=f.v[(j+1)%3]
       points.set(k,{p:f.xyz[j],u:f.uv[j]})
       if(next.has(t+'/'+k))next.delete(t+'/'+k);else next.set(k+'/'+t,[k,t])
     }
   }
   assert(points.size===21&&next.size===21)
   let lo=Math.min(...[...points.values()].map(v=>v.p[2])),order=new Map(next.values())
   let a=[...order.keys()].find(k=>points.get(k).p[2]<lo+.01&&points.get(order.get(k)).p[2]<lo+.01)
   assert(a!=null)
   let loop=[];for(let i=0;i<21;i++){loop.push(points.get(a));a=order.get(a)}
   let [A,B,C]=loop,D=loop[20]
   assert(Math.abs(A.p[0]-D.p[0])<1e-5&&Math.abs(B.p[0]-C.p[0])<1e-5)
   let solids=gs.map(g=>limits(g.arr.flatMap(f=>f.xyz.flat())))
   let ll=solids.flatMap(b=>b.map(q=>q[2]))
   let interp=(A,B,z)=>{let h=(z-A.p[2])/(B.p[2]-A.p[2]);return {p:plus(A.p,sub(B.p,A.p),h),u:plus(A.u,sub(B.u,A.u),h)}}
   let L=ll.map(z=>interp(A,D,z)),R=ll.map(z=>interp(B,C,z))
   let slices=[[A,B,R[0],L[0]],[L[1],R[1],R[2],L[2]],[L[3],R[3],...loop.slice(2)]]
   for(let [band,s] of slices.entries())for(let k=1;k+1<s.length;k++){
      let pts=[s[0],s[k],s[k+1]],xyz=pts.map(v=>v.p),uv=pts.map(v=>v.u)
      assert(dot(unit(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0]))),panel)>.9999)
      more.push({xyz,uv,section:'pane'+start+'-'+band})
   }
   panes.push({start,bounds:limits(old.flatMap(f=>f.xyz.flat())),z:ll,middle:gs.flatMap(g=>g.arr.map(f=>f.f)),normal:panel})
 }
 return {panes,drop,more}
}
function projectWindows(mid,old,ow,nw,body,paint,details){
 let A=scene32(ow),B=scene32(nw),M=scene32(mid),F=scene32(old),T=scene32(body),rows=[]
 for(let g of details.panes){
   let [lo,hi]=g.bounds,z=g.z,source=new Set(g.middle),bars=[],red=[],depth=[],covered=0,lost=0,excess=0,kept=0,blocked=0,cell=0,uvw=0,surface=0
   for(let ix=0;ix<73;ix++)for(let iz=0;iz<277;iz++){
     let x=lo[0]+(hi[0]-lo[0])*(ix+.487)/73,h=lo[2]+(hi[2]-lo[2])*(iz+.619)/277
     let p=plus([x,lo[1],h],g.normal,.4),dir=mul(g.normal,-1)
     let a=A.intersect(p,dir,1),b=B.intersect(p,dir,1)
     if(a.i<0){if(b.i>=0)excess++;continue}
     if((h>z[0]&&h<z[1])||(h>z[2]&&h<z[3])){
        if(b.i>=0)excess++
        let m=M.intersect(p,dir,1.25,f=>source.has(f.f)),oldBar=F.intersect(p,dir,.3999)
        if(m.i<0||oldBar.i<0)blocked++
        let wall=T.intersect(p,dir,1.25)
        assert(wall.i>=0&&wall.d-a.d>.0175,'missing host')
        let [u,v]=rayBlend32(wall.f.uv,wall.u,wall.v)
        red.push(sample52(paint,u,v,0));depth.push(wall.d-a.d)
        bars.push(wall.f.f);covered++
     }else{
        if(b.i<0){lost++;continue}
        let x=rayBlend32(a.f.uv,a.u,a.v),y=rayBlend32(b.f.uv,b.u,b.v)
        for(let c=0;c<2;c++){
           if(Math.floor(x[c]*5)!==Math.floor(y[c]*5))cell++
           uvw=Math.max(uvw,Math.abs(x[c]-y[c]))
        }
        surface=Math.max(surface,Math.abs(a.d-b.d))
        kept++
     }
   }
   assert(covered>=900&&red.length===covered&&!blocked&&!lost&&!excess&&!cell&&uvw<1e-6&&surface<1e-6&&quant(red,[.5])[0]>145,'transom '+[g.start,covered,blocked,lost,excess,cell,uvw,surface,quant(red,[.5])])
   rows.push({first:g.start,rays:73*277,kept,covered,blocked,lost,excess,cell,uvw,surface,z,host:[...new Set(bars)],red:quant(red),depth:quant(depth,undefined,7)})
 }
 return rows
}
function neighbours(a,b,eps=.00003){
 let rows=[]
 for(let f of planes(a)){
   let u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),project=t=>t.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
   for(let g of planes(b)){
      let h=dot(f.n,g.n)
      if(Math.abs(h)<.99999995||!g.xyz.every(v=>Math.abs(dot(v,f.n)-f.w)<eps)||!f.xyz.every(v=>Math.abs(dot(v,g.n)-g.w)<eps))continue
      let area=overlap34(project(f),project(g))/u[k]
      if(area>.0000001)rows.push({i:f.f,j:g.f,area,dot:h})
   }
 }
 return rows
}
function checkFaces(actual,expected){
 let maxV=0,maxT=0,maxN=0,src=planes(actual)
 assert(src.length===expected.length)
 for(let [i,f]of src.entries()){
   let q=expected[i],n=unit(cross(sub(q.xyz[1],q.xyz[0]),sub(q.xyz[2],q.xyz[0])))
   maxN=Math.max(maxN,1-dot(n,f.n))
   for(let j=0;j<3;j++){
      maxV=Math.max(maxV,Math.hypot(...sub(q.xyz[j],f.xyz[j])))
      maxT=Math.max(maxT,Math.hypot(...sub(q.uv[j],f.uv[j])))
   }
 }
 assert(maxV<1e-6&&maxT<1e-7&&maxN<1e-7)
 return {triangles:src.length,maxV,maxT,maxN}
}
function seats(m,start){
 let walls=scene32({faces:planes(m).slice(0,start)}),capRows=[]
 for(let j=0;j<2;j++){
   let fs=planes(m).slice(start+12*j,start+12*j+12),sc=scene32({faces:fs}),[lo,hi]=limits(fs.flatMap(f=>f.xyz.flat()))
   let dist=[],face=new Set,inside=0,present=0,missing=0
   for(let iy=0;iy<80;iy++)for(let ix=0;ix<100;ix++){
      let x=lo[0]+(hi[0]-lo[0])*(ix+.421)/100,y=lo[1]+(hi[1]-lo[1])*(iy+.641)/80
      let p=[x,y,24],axis=[0,0,-1],a=walls.intersect(p,axis,2.6,f=>f.n[2]>.01)
      let b=sc.intersect(p,axis,3,f=>f.n[2]<-.01)
      if(b.i<0){missing++;continue}
      if(a.i<0)continue
      let delta=b.d-a.d
      present++
      if(delta>.0003){inside++;face.add(a.f.f);dist.push(delta)}
   }
   capRows.push({j,samples:8000,over:present,open_base:missing,embed:inside,area_m2:inside*.5*.65/8000,faces:[...face].sort((a,b)=>a-b),penetration_m:quant(dist,[0,.05,.5,.95,1],6)})
 }
 return capRows
}
function peakSky(m,cams){
 return cams.slice(0,2).map(c=>{
   let camera=camera34({...c,W:c.W*3,H:c.H*3}),{W,H}=camera
   let {ids}=screen52(m,camera,{front:true}),holes=0,columns=0,worst=0
   for(let i=0;i<W;i++){
     let h=H-1;while(h>=0&&ids[i+h*W]<0)h--
     if(h<0)continue
     let missing=0;for(let j=h;j>=0;j--)if(ids[i+W*j]<0)missing++
     holes+=missing;if(missing)columns++;worst=Math.max(worst,missing)
   }
   return {holes,columns,worst}
 })
}
function profilePair(mid,prior,test){
 let out=[],base=planes(mid),keep={faces:base.filter(f=>f.xyz.some(p=>p[2]>=20))}
 for(let end of [0,1])for(let offset of [-65,-45,-30,-15,0,15,30,45,65])for(let el of [3,9,16]){
    let c=camera34({az:offset+180*end,el,origin:[13.7075,end?-4:-40,22.66],w:2.7,h:2.3,W:190,H:160})
    let s=screen52(keep,c,{front:true})
    let list=[prior,test].map(m=>{
      let r=screen52(m,c,{front:true}),lost=0,gain=0,both=0
      for(let i=0;i<c.W*c.H;i++){
        let hit=s.ids[i]>=0,u=r.ids[i]>=0
        if(hit&&!u)lost++
        if(!hit&&u)gain++
        if(u&&hit)both++
      }
      return {lost,gain,both,intersection:both/(lost+gain+both)}
    })
    out.push(list)
 }
 return [prior,test].map((m,j)=>{
   let s=out.map(l=>l[j]),a=s.map(t=>t.intersection)
   return {missing:s.reduce((n,x)=>n+x.lost,0),added:s.reduce((n,x)=>n+x.gain,0),mean:+(a.reduce((x,y)=>x+y,0)/s.length).toFixed(6),min:+Math.min(...a).toFixed(6)}
 })
}
function auditMaps(info,ms,texture){
 let fields=[],pixels=[]
 for(let [j,width]of [2048,1024].entries()){
   let fs=j===0?planes(ms[0]).concat(planes(ms[1])):planes(ms[2])
   let [x,y]=info.positions[j],used=space38({faces:fs},width,5).used
   let conflicts=0
   for(let v=y;v<y+56;v++)for(let u=x;u<x+104;u++)conflicts+=used[v*width+u]
   assert(!conflicts,'overpaint')
   fields.push({x,y,width,conflicts})
 }
 for(let role of ['BaseColor','Normal','MaskMap']){
   let near=texture(role,false,true)
   for(let j of [0,1]){
      let base=j===0?near:texture(role,false),trial=texture(role,true,j===0)
      assert(base.W===trial.W&&base.H===trial.H&&base.c===trial.c)
      let expected=stamp(near,base,info.positions[j]),count=0
      for(let v=0;v<expected.length;v++){
         assert(expected[v]===trial.colors[v],'texel '+role)
         if(base.colors[v]!==expected[v])count++
      }
      pixels.push({role,width:base.W,changes:count})
   }
 }
 return {fields,pixels}
}
function measure35(info,get,texture){
 const ms=[0,1,2].map(t=>get(t)),mid=get(1,'',true),far=get(2,'',true),w=get(2,'_Win'),win=get(2,'_Win',true)
 const geometry=[1,2].map(l=>{
    let {first,faces,ledges,units,tips,cut}=design(ms,l,info.positions)
    let m=l===2?far:mid,same=checkFaces(m,faces),topology=newTopology39(m,first),support=seats(m,first),col=collisions53(m,first)
    let uv=overlapReport34(l===2?m:{faces:planes(m).slice(first)}),coincident=l===2?commonPlanes39(m):null
    assert(!uv.f16.count&&!uv.f32.count&&!col.length)
    assert(!coincident||!coincident.same_count&&!coincident.opposite_count)
    assert(topology.components.length===2&&topology.components.every(x=>x.relative_signed_sum_m3>0)&&!topology.edges.slice(1).some(Boolean))
    assert(support.every(v=>!v.open_base&&v.over===8000&&v.embed>=(l===2?8000:1800)))
    return {first,ledges,units,tips,cut,same,topology,support,col,uv,coincident}
 })
 let q=openings(ms[1],w),same=checkFaces(win,planes(w).filter(f=>!q.drop.has(f.f)).concat(q.more)),uv=overlapReport34(win)
 assert(!uv.f16.count&&!uv.f32.count)
 let bars=projectWindows(ms[1],ms[2],w,win,far,texture('BaseColor',true),q)
 let file='ReynoldsClubhouse_LOD2.fbx',bytes=loadData(join(root[0],"Chicago/ReynoldsClubhouse",file))
 assert(shaFile(bytes)===info.neighbour.sha&&bytes.length===info.neighbour.bytes)
 let r=readMesh(bytes);assert(r.length===1)
 let club=oriented33({...r[0],ref:info.neighbour}),seam=[ms[2],far].map(m=>neighbours(m,club))
 check35(seam[0],seam[1],'shared boundary')
 assert(seam[1].length===7&&seam[1].every(s=>s.dot<-.9999))
 let sky=[ms[2],far].map(m=>peakSky(m,info.cameras[0])),local=profilePair(mid,ms[2],far)
 assert(sky[1].every(s=>s.holes===0)&&local[1].mean>local[0].mean)
 let stack=[mid,ms[2],far],g=gridSpec(stack)
 let base=[g,{...g,W:Math.round(g.w*1000),H:Math.round(g.h*1000),step:.001,off:[.71368,.21987]}].map(grid=>({grid,rows:contourStats(stack,grid,[[0,1],[0,2]])}))
 assert(base.every(t=>t.rows.every(r=>r.stats[1].mean<r.stats[0].mean)))
 let mw=get(1,'_Win'),opts={origin:[13.7075,-22,11],w:53,W:494,H:454,rings:[1,17,33,57],locals:info.cameras.slice(0,3).flat()}
 let views=views35(opts,mid,ms[2],far,mw,w,win)
 let other=compareViews35(ms[0],ms[1],mid,get(0,'_Win'),mw,mw,info.cameras[3])
 let paint=auditMaps(info,ms,texture)
 return {geometry,windows:{same,uv,bars},seam,sky,local,base,views,other,paint}
}
function file35(f,trial=false){
 const meta=trial?report.final:report.original
 assert(meta[f]&&f.split(/[\\/]/).length===1,'not listed')
 const bytes=loadData(join(root[trial?1:0],report.key,f))
 assert(shaFile(bytes)===meta[f],'wrong file '+f)
 return bytes
}
function standardTail(d,doc){
 let end=doc.nodes.at(-1).end,at=end+(doc.version>=7500?25:13),base=at+20,pad=16-base%16
 assert(d.length===base+pad+140&&u32(d,d.length-140)===doc.version,'FBX padding')
 assert(d.subarray(end,at).every(x=>x===0)&&d[at]===250&&d[at+1]===188&&d[at+15]===126)
 assert(d.subarray(at+16,d.length-140).every(x=>x===0),'footer fill')
 return pad
}
function verifyPad35(bytes,doc,f){
 let row=report.footer_revision.files.find(t=>t.file===f)
 let pad=standardTail(bytes,doc),start=bytes.length-140-pad
 assert(row&&pad===row.pad&&row.first_pad_index===start&&doc.nodes.at(-1).end===row.body_end)
 assert(shaFile(bytes.subarray(0,start))===row.unchanged_prefix_sha256&&shaFile(bytes.subarray(-140))===row.last_140_sha256)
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
 if(w)verifyPad35(bytes,records[0].doc,f)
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
