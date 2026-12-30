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
function heading37(f){
 let phi=Math.round(Math.atan2(f.n[1],f.n[0])*8/Math.PI)
 phi=((phi+16)%16)
 let th=phi*Math.PI/8
 let n=[Math.cos(th),Math.sin(th),0],x=[-n[1],n[0],0],s=f.xyz.map(p=>dot(n,p))
 return {n,x,phi,w:s.reduce((a,b)=>a+b,0)/3,d:Math.max(...s)-Math.min(...s)}
}
function atlas37(ref,m){
 let S=planes(ref),R=planes(m)
 let C=groupFaces(ref),idx=new Map(C.flatMap(g=>g.arr.map(h=>[h.f,g.first]))),U=S.map(f=>({f,...{l:limits(f.uv.flat(),2)}})),rr=[]
 for(let f of R){
    let [a,b]=limits(f.uv.flat(),2),best=0,id=-1,count=0,A=Math.abs(ar(f.uv))/2,L=[]
    for(let {f:q,l:[u,v]}of U){
      if(a[0]>v[0]||a[1]>v[1]||b[0]<u[0]||b[1]<u[1])continue
      let z=overlap34(q.uv,f.uv)
      if(z>best){best=z;id=q.f}
      if(z>1.e-12)L.push([idx.get(q.f),z/A])
      count+=z
    }
    rr.push({face:f.f,c:idx.get(id)??-1,ratio:count/A,id,charts:[...new Set(L.map(q=>q[0]))],...heading37(f)})
 }
 return rr
}
function regions37(ref,m){
 let F=planes(m),R=atlas37(ref,m)
 let A=aggregates(R,q=>q.c+'|'+q.phi)
 let out=[]
 for(let g of A){
   let parts=[]
   for(let h of g.arr.slice().sort((a,b)=>a.w-b.w)){
      let u=parts.at(-1)
      if(!u||h.w-u[0].w>.00005)parts.push([h])
      else u.push(h)
   }
   for(let part of parts){
     let t=part[0],arr=part.map(x=>F[x.face]),f=arr.reduce((a,b)=>a.area>b.area?a:b),err=0,max=-Infinity,min=Infinity
     let w=part.reduce((s,q)=>s+q.w,0)/part.length
     for(let q of arr)for(let j=0;j<3;j++){
       let p=q.xyz[j]
       err=Math.max(err,Math.hypot(...sub(affine18(f,p),q.uv[j])))
       min=Math.min(min,dot(p,t.x))
       max=Math.max(max,dot(p,t.x))
     }
     let box=limits(arr.flatMap(f=>f.xyz.map(p=>[dot(t.x,p),p[2]]).flat()),2)
     let area=arr.reduce((s,q)=>s+q.area,0),delta=(max-min)*(box[1][1]-box[0][1])-area
     out.push({id:f.f,c:t.c,arr,ref:f,x:t.x,n:t.n,w,phi:t.phi,area,delta,extent:box,err})
   }
 }
 return out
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
function glass37(near,m,t){
 let groups=groupFaces(near),nearMap=new Map(groups.map(g=>[g.first,g])),extra=[],far=t===2
 let rs=far?regions37(near,m):[],byID=new Map
 for(let r of rs)if(!byID.has(r.c)||byID.get(r.c).area<r.area)byID.set(r.c,r)
 let out=[],log=[],failed=[]
 let wline=(c,y)=>{
    let r=far&&c===0?byID.get(c):heading37(nearMap.get(c).arr[0])
    return (r.w-y*r.n[1])/r.n[0]
 }
 function uvbound(P,u){return P.map(p=>dot(p.p,u))}
 for(let g of groups){
    let c=g.first,r=byID.get(c),F=far?r?.arr:g.arr,A=g.arr.reduce((a,b)=>a.area>b.area?a:b),angles=heading37(A),shape=edge18(g.arr),P=shape,kind='',normal=A.n
    if(far&&!r){assert([618,620,622,624].includes(c),'absent '+c);if(c!==624)continue}
    let strip=[[444,452,0,1],[502,510,104,-1],[531,539,80,1],[618,626,128,1]].find(q=>c>=q[0]&&c<=q[1])
    let shift=!far&&[452,510,589,591,593,626,842,986,1007,1028].includes(c)
    if(shift)P=P.map(({p,uv})=>({p:plus(p,angles.n,.0029),uv}))
    if(far&&[68,268,270,355,357].includes(c)){
       P=P.map(({p,uv})=>({p:plus(p,r.n,r.w-dot(p,r.n)),uv}))
       kind='return'
    }else if(far&&c<=6){
      P=P.map(({p,uv})=>({p:plus(p,r.n,r.w-dot(p,r.n)),uv}));P=cut37(P,p=>p[1]-20.0231);kind='return'
    }else if(strip){
       if(far)P=P.map(({p:[x,y,z],uv})=>({p:[x,c===624?20.045:20.023,z],uv}))
       let [a,b,other,side]=strip,edge=wline(other,P[0].p[1])
       P=cut37(P,p=>side*(p[0]-edge)-.003)
       kind='reveal';if(c===539)P=strip18(P,.0005,.000015)
    }else if(far&&(c>=80&&c<176||c>=810&&c<858)){
       kind='return'
    }else if(far&&c>=384&&c<=438&&c%6===0){
       P=cut37(P,p=>p[2]-3.8001)
       P=P.map(({p:[x,y,z],uv})=>({p:[x,9.317,z],uv}))
       kind='court'
    }else if(far){
       let S=edge18(r.arr)
       if(Math.abs(r.delta)<.00015&&g.count===2){
          let [a,b]=r.extent
          P=[a,[b[0],a[1]],b,[a[0],b[1]]].map(([u,z])=>{
            let p=add(mul(r.x,u),mul(r.n,r.w));p[2]=z
            return {p,uv:affine18(r.ref,p)}
          })
          normal=r.n
          if(c===946){P=cut37(P,p=>3.898-p[2]);kind='sill'}
          else kind='box'
       }else if(S){
          P=strip18(S)
          normal=r.ref.n
          kind='outline'
       }else{
          P=null
       }
    }else if(shift)kind='seat'
    
    if(far&&c>=184&&c<=266)P=P.map(({p:[x,y,z],uv})=>({p:[x,y<14?9.574:19.768,z],uv}))
    if(far&&c===842)P=cut37(P,p=>p[0]+15.3849)
    if(far&&c===946)P=cut37(P,p=>p[2]-3.1851)
    if(far&&(c>=792&&c<=798))P=cut37(P,p=>17.35539-p[1])
    if(far&&(c>=802&&c<=806)){
        let x=snCenters42[1+(c-802)/2]
        let parts=[cut37(P,p=>x-.9301-p[0]),cut37(P,p=>p[0]-x-.9301)]
        let k=out.length
        for(let W of parts)if(W.length>0){
            let T=tri8(W,normal,Math.sign(ar(r.ref.uv)),'window'+c)
            assert(T,'entryglass');out.push(...T.out)
        }
        log.push({c,k,a:out.length,kind:'door'});continue
    }
    let sign=Math.sign(ar((kind==='return'||kind==='court'||kind==='reveal'||!far?A:r.ref).uv))
    if(!far&&c>=384&&c<=438&&c%6===0){P=cut37(P,p=>p[2]-4.01505);kind='coping'}
    if(c===299||c===328){P=cut37(P,p=>p[2]-7.10005);kind='drum'}
    if(c===58||c===68||c===78){
       let h=p=>17.2+5.8*(p[0]+30.255)/6.66
       let k=p=>17.2+5.8*(20.16-p[1])/7.775
       let PP=[cut37(P,p=>k(p)-h(p)),cut37(P,p=>h(p)-k(p))],i=0
       let l=out.length
       for(let D of PP){
          let fn=i++?k:h;D=cut37(D,p=>p[2]-fn(p)-.00012)
          if(D.length<3)continue
          let T=tri8(D,normal,sign,'roof'+c)
          assert(T,'hip '+c)
          out.push(...T.out)
       }
       log.push({c,k:l,a:out.length,kind:'hip'});continue
    }
    let Q=P&&P.length>=3&&tri8(P,normal,sign,'window'+c)
    let k=out.length
    if(Q)out.push(...Q.out)
    else if(P&&P.length===0)kind='internal'
    else{
       failed.push([c,kind,P?.length||0,F.length])
       for(let f of F)out.push(face33(m,f))
    }
    log.push({c,k,a:out.length,kind})
 }
 return {out,failed,log}
}
const snCenters42=[-15.015,-7.215,.385,7.985,15.785]
function ref42(near){
 let G=groupFaces(near),rs=[-18.415,-8.235,1.985]
 let pots=G.filter(g=>g.count===6&&Math.abs(g.arr[0].xyz[0][2]-24.8)<.002)
 assert(pots.length===9,'pots')
 let sills=snCenters42.map(x=>G.find(g=>g.count===12&&Math.abs(g.arr[0].xyz[0][0]-x+.93)<.001&&Math.abs(g.arr[0].xyz[0][1]-5.585)<.15&&bbox(g)[0][2]===0))
 assert(sills.every(Boolean),'sill')
 let towers=[]
 for(let [j,[x,y]]of [[-20.315,19.885],[24.585,19.885],[-15.615,-8.235]].entries()){
    let g=G.find(q=>q.count===60&&Math.abs(q.arr[0].xyz[0][0]-x)<2&&Math.abs(q.arr[0].xyz[0][1]-y)<2&&Math.abs(bbox(q)[0][2])<.002)
    assert(g,'tower '+j)
    let ring=new Map()
    for(let q of g.arr.filter(f=>f.n[2]<-.99))for(let p of q.xyz)ring.set(nd(p,4).slice(0,2).join(),nd(p,4).slice(0,2))
    assert(ring.size===8,'ring')
    let pts=[...ring.values()].sort((a,b)=>((Math.atan2(a[1]-y,a[0]-x)+6.30)%(2*Math.PI))-((Math.atan2(b[1]-y,b[0]-x)+6.30)%(2*Math.PI)))
    towers.push({pts,x,y,top:bbox(g)[1][2],far:[43,49,194][j]})
 }
 let small=G.filter(g=>g.count===6&&Math.abs(g.arr[0].xyz[0][2]-22.6)<.002)
 assert(small.length===12,'other ends')
 sills.push(G.find(g=>g.first===33513))
 return {pots:[...pots,...small],sills,towers}
}
function detail42(m,t,r){
 let F=planes(m),K=new Set(r.pots.flatMap(g=>g.arr.map(q=>q.f))),out=[]
 function cone(q){return {xyz:q.xyz.map(([x,y,z])=>[x,y,z<23?z<22.65?22.587:z:z<24.85?24.787:z]),uv:q.uv,section:'tips'}}
 for(let f of F)out.push(t===0&&K.has(f.f)?cone(f):face33(m,f))
 let start=out.length
 if(t===1){
   for(let g of r.pots)for(let q of g.arr)out.push(cone(q))
   for(let g of r.sills)for(let q of g.arr)out.push({xyz:q.xyz,uv:q.uv,section:'sills'})
 }
 return {out,start}
}
function far42(m,r,caps=true,design=1){
 let G=groupFaces(m),by=new Map(G.map(g=>[g.first,g])),member=new Map(G.flatMap(g=>g.arr.map(f=>[f.f,g.first])))
 let skip=new Set([43,49,194,71,78,85,92,99,106]),chimneys=new Set([200,206,212]),front=new Map([[65,71],[72,78],[79,85],[86,92],[93,99],[100,106]])
 let out=[],F=planes(m),drop=[145,148,154,157,163,166,172,175,181,184,190,193],floors=[113,119,200,206,212]
 // Existing wall feet define the bottom plane on the inner side of each tower.
 let meetings=[[141,145],[150,154],[159,163],[167,172],[176,181],[185,190]].map(([outer,inner])=>{
    let highest=f=>f.xyz.reduce((a,b)=>a[2]>b[2]?a:b)
    let p=highest(F[outer]),q=highest(F[inner])
    assert(Math.abs(q[2]-p[2]+.12)<.0001&&Math.hypot(q[0]-p[0],q[1]-p[1])<.0001,'gable apex')
    drop.push(outer)
    return [p,q]
 })
 let edge=(face,axis,value)=>F[face].xyz.find(p=>Math.abs(p[axis]-value)<.0001)[axis]
 let west=edge(4,0,-30.095),east=edge(4,0,-15.615),back=edge(4,1,20.005),frontY=edge(13,1,4.765)
 for(let f of F){
    let j=member.get(f.f)
    if(caps&&(drop.includes(f.f)||floors.includes(j)&&f.n[2]<-.99))continue
    if(skip.has(j)||f.f>=412)continue
    if((j===33||j===55)&&f.n[2]<-.99){
       let D=by.get(j).arr.filter(s=>s.n[2]<-.99)
       if(f!==D[0])continue
       let A=edge18(D)
       let Q
       if(j===33){
          let p=cut37(A,p=>p[1]-back).find(q=>q.p[0]>west&&Math.abs(q.p[1]-back)<.00001),q=cut37(A,p=>west-p[0]).find(q=>q.p[1]<back&&Math.abs(q.p[0]-west)<.00001)
          let z=[west,back,p.p[2]]
          Q=[[A[0],p,{p:z,uv:affine18(f,z)},q,...A.slice(4)]]
       }else Q=[cut37(A,p=>frontY-p[1])]
       for(let W of Q){
          let T=tri8(W,[0,0,-1],Math.sign(ar(f.uv)),'lower'+j)
          assert(T,'lower '+j);out.push(...T.out)
       }
       continue
    }
    let q=face33(m,f)
    if(caps&&[140,149,158].includes(j))for(let [a,b]of meetings)if(f.xyz.some(p=>Math.hypot(...sub(p,a))<.00001)){
        q.xyz=f.xyz.map(p=>Math.hypot(...sub(p,a))<.00001?b:p);delete q.orig;delete q.nrm
    }
    if(front.has(j)&&f.n[1]*(j<86?-1:1)>.999){
      let edge=by.get(front.get(j)).arr[0]
      q.uv=q.xyz.map(p=>affine18(edge,p))
      delete q.orig
    }
    if(front.has(j)&&design){
        let [l,h]=bbox(by.get(j)),y0=j<86?9.746:18.246,y1=y0+1.35,s=j<86?-1:1
        let target=(a,k)=>a+(a<(l[k]+h[k])*.5?-1:1)*(k===0?.16:.15)
        q.xyz=f.xyz.map(([x,y,z])=>[
           target(x,0),design===2&&Math.abs(y-(s<0?y0:y1))<.01?y:target(y,1),z>16.5?16.79:14.4])
        delete q.orig
    }
    if([107,113,119,125].includes(j)){
       q.xyz=f.xyz.map(([x,y,z])=>[x,y,z>22?22.59:z])
       delete q.orig
    }
    if(chimneys.has(j)){
       q.xyz=f.xyz.map(([x,y,z])=>[x,y,z>24.29?24.79:z])
       delete q.orig
    }
    if(j===135&&f.n[2]<-.99){
       q.xyz=f.xyz.map(([x,y,z])=>[x,Math.min(y,4.61),z])
       q.uv=q.xyz.map(p=>affine18(f,p))
       delete q.v;delete q.orig;q.section='shared return'
    }
    out.push(q)
 }
 let towerStart=out.length
 for(let {pts:P,top:z,x,y,far:j}of r.towers){
   let L=by.get(j).arr,s='turret'+j
   let face=n=>{
       let f=L.find(f=>dot(n,f.n)>.999)
       assert(f,'surface '+s+' '+n)
       return f
   }
   for(let [i,p]of P.entries()){
      let b=P[(i+1)%8],th=(Math.floor(i/2)*2+1)*Math.PI/4,v=[Math.cos(th),Math.sin(th),0],f=face(v)
      let Q=[[...p,0],[...b,0],[...b,z],[...p,z]]
      for(let a of [[0,1,2],[0,2,3]])out.push({section:s,xyz:a.map(l=>Q[l]),uv:a.map(l=>affine18(f,Q[l]))})
   }
   for(let sg of [-1,1]){
      let n=[0,0,sg],f=face(n),h=sg>0?z:0
      let D=P.map(([u,v])=>({p:[u,v,h],uv:affine18(f,[x+(u-x)*.706,y+(v-y)*.706,h])}))
      if(sg<0)D=cut37(D.reverse(),p=>j===194?p[0]-east:p[1]-back)
      let T=tri8(D,n,Math.sign(ar(f.uv)),s)
      assert(T,'cap '+s)
      out.push(...T.out)
   }
 }
 let doors=out.length,slots=[412,422,432,442,446,450,454,464,474,484].flatMap(j=>[0,2].map(q=>limits(by.get(j).arr.slice(q,q+2).flatMap(f=>f.uv.flat()),2)))
 for(let [i,x]of [...snCenters42,0].entries()){
    let left=Math.max(-15.615,x-.93),right=Math.min(16.385,x+.93)
    let side=i===5,back=F[31].xyz[0][1],front=5.535,depth=back-front
    let P=side?[[-15.385,-11.645],[-15.385,-9.585],[-15.615,-9.585],[-15.615,-11.645]]:[[left,front],[right,front],[right,back],[left,back]],z=side?3.185:3.30
    let floor=id=>[...P[id],id<2?0:side?.115:depth*.5]
    let section='entry'+i
    function quad(k,Q,low=0,high=1){
       let [u,v]=side?limits(F[[148,157,166,175][k]].uv.flat(),2):slots[4*i+k],D=sub(v,u),use=(a,b)=>{
          let uv=a*(high-low)+low
          return D[0]>D[1]?[u[0]+D[0]*b,v[1]-D[1]*uv]:[u[0]+D[0]*uv,u[1]+D[1]*b]
       }
       if(side){
         let f=F[[148,157,166,175][k]],C=[0,1].map(j=>f.uv.reduce((s,q)=>s+q[j],0)/3)
         let X=D[0]>D[1]?7:5,Y=D[0]>D[1]?5:7
         use=(a,b)=>[C[0]+(2*a-1)*X/1024,C[1]+(2*(b*(high-low)+low)-1)*Y/1024]
       }
       let uv=[use(0,0),use(1,0),use(1,1),use(0,1)]
       for(let a of [[0,1,2],[0,2,3]])out.push({section,xyz:a.map(l=>Q[l]),uv:a.map(l=>uv[l])})
    }
    for(let [k,id]of [0,1,3].entries()){
        if(i===0&&id===3||(i===4||side)&&id===1)continue
        let p=P[id],q=P[(id+1)%4]
        quad(k,[floor(id),floor((id+1)%4),[...q,z],[...p,z]])
    }
    quad(3,[0,3,2,1].map(floor),0,.219)
    quad(3,[1,2,3,0].map(k=>[...P[k],z]),.781,1)
 }
 let tips=out.length
 if(caps){
   for(let [i,g]of r.pots.slice(0,9).entries()){
      let slot=i<5?by.get(floors[i]).arr.filter(q=>q.n[2]<-.99):[F[[145,163,172,190][i-5]]]
      let uv=slot.flatMap(h=>h.uv),mid=[0,1].map(k=>uv.reduce((s,q)=>s+q[k],0)/uv.length)
      let [x,y]=g.arr.find(f=>f.n[2]>.01).xyz.find(p=>p[2]>25)
      for(let q of g.arr.filter(f=>f.n[2]>.01)){
         let xyz=q.xyz.map(([x,y,z])=>[x,y,z<24.85?24.787:z])
         let uv=xyz.map(([a,b])=>[mid[0]+(a-x)*25/1024,mid[1]+(b-y)*25/1024])
         out.push({section:'stack'+i,xyz,uv})
      }
   }
 }
 assert(out.length<=500,'budget '+out.length)
 return {out,towerStart,doors,tips}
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
function slice47(m,R){
 const ids=new Map(groupFaces(m).flatMap(g=>g.arr.map(q=>[q.f,g.first])))
 const index=new Map(R.log.flatMap(q=>R.out.slice(q.k,q.a).map((_,i)=>[q.k+i,q.c])))
 const X=cross37(m,surfaces15(R.out)),I=planes(m)
 return X.map(([b,w,x,y,z,Z])=>({b,w,x,y,z,Z,g:ids.get(b),c:index.get(w),n:I[b].n}))
}
function trim47(R,L,opt={}){
 let out=[],log=[],fail=[],notes=[],records=[],stats=[]
 for(let j of R.log){
    let {k,a,c}=j,K=out.length,F=R.out.slice(k,a),Q=L.filter(x=>x.c===c)
    if(Q.length){
       let f=F[0],s=unit(cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0]))),u=unit([-s[1],s[0],0]),v=p=>dot(u,p)
       let E=edge18(F)
       assert(E&&(E.length===4&&F.length===2||c===1028),'non rectangle '+c)
       let [[x0,z0],[x1,z1]]=limits(E.flatMap(q=>[v(q.p),q.p[2]]),2)
       let markers=Q.map(h=>({...h,t:v([h.x,h.y,0]),sn:Math.sign(dot(h.n,u))}))
       // Intersecting vertical end faces on the diamond trim are bounded by inclined sides.
       let radius=c>=128&&c<=132?.083778:c>=152&&c<=156?.132715:c>=792&&c<=798?.099581:0
       if(radius){
          let y=markers.filter(d=>(c>=792?d.y<17.2:Math.abs(d.y-20.1676)<.0001))
          for(let d of y){
             assert(d.sn<0,'diamond '+c)
             d.g=-1;markers.push({...d,sn:1,t:d.t+radius})
          }
       }
       let planes=markers.map(({t,g,z,Z,sn})=>[g,z,Z,t,sn])
       let boundary=[z0,...markers.flatMap(a=>[a.z,a.Z]),z1].sort((a,b)=>a-b).filter((a,i,A)=>!i||a>A[i-1]+1e-5)
       boundary[0]=z0;boundary[boundary.length-1]=z1
       let cuts=[]
       for(let i=1;i<boundary.length;i++){
           let a=boundary[i-1],b=boundary[i],mid=.5*(a+b)
           let X=markers.filter(q=>q.z<mid&&q.Z>mid)
           let free=[[x0,x1]]
           for(let id of new Set(X.map(q=>q.g))){
              let yy=X.filter(q=>q.g===id).sort((a,b)=>a.t-b.t),p=x0
              for(let y of yy){
                 if(y.sn<0){p=y.t;continue}
                 let v=y.t
                 free=free.flatMap(([l,r])=>[[l,p],[Math.max(v,l),r]].map(([a,b])=>[Math.max(a,l),Math.min(b,r)])).filter(([l,r])=>r-l>1e-5)
                 p=x1
              }
              if(yy.at(-1).sn<0)free=free.map(([l,r])=>[l,Math.min(r,p)]).filter(([l,r])=>r-l>1e-5)
           }
           for(let [l,r]of free){
              let old=cuts.find(q=>Math.abs(q[0]-l)<.00001&&Math.abs(q[1]-r)<.00001&&Math.abs(q[3]-a)<.00001)
              if(old)old[3]=b
              else cuts.push([l,r,a,b])
           }
       }
       let all=[],fallback=false,area=0
       for(let [l,r,b,d]of cuts){
         let D=(r-l)*(d-b)
         let pad=.00002; if(c===6&&r-l<.009)l+=.0025
         if(l>x0+.00001)l+=pad
         if(r<x1-.00001)r-=pad
         if(b>z0+.00001)b+=pad
         if(d<z1-.00001)d-=pad
         // Hold local clearance around the diagonal stone. Do not move the pane plane.
         if((c===130||c===132)&&Math.abs(u[1]*r+s[1]*dot(s,f.xyz[0])-20.16758)<.00010&&d-b<.081)r-=.0028
         if(c===110&&Math.abs(u[1]*r+s[1]*dot(s,f.xyz[0])-20.18879)<.0001)r-=.0032
         let P=E
         for(let h of [p=>v(p)-l,p=>r-v(p),p=>p[2]-b,p=>d-p[2]])P=cut37(P,p=>{let w=h(p);return Math.abs(w)<.000004?0:w})
         if(P.length>4)P=strip18(P)
         P=P.map(x=>({...x}));for(let q of P){
   let t=q.uv[0],a=t
   if(c===6&&Math.abs(t-.6832789)<.000005)a=.683361
   if(c===506&&Math.abs(t-.5515132)<.00001)a=.55153
   if(c===535&&Math.abs(t-.5847487)<.00001)a=.58470
   if(a!==t)q.uv=[a,q.uv[1]]; if(c===6&&Math.abs(q.uv[1]-.88892577)<.000005)q.uv=[a,.8889]
 }
 if(!P.length)continue
 let Z=P.length>=3&&tri8(P,s,Math.sign(ar(f.uv)),'cutwindow'+c)
         if(!Z){
            fail.push([c,nd([l,r,b,d],6),D,P.length])
            if(D<.001){area+=D;continue}
            fallback=true;break
         }
         all.push(...Z.out)
       }
       let S=cuts.reduce((a,q)=>a+(q[1]-q[0])*(q[3]-q[2]),0),lost=(x1-x0)*(z1-z0)-S
       records.push({c,x0,x1,z0,z1,planes,cuts,skipped:area,lost,fallback})
       if(!fallback)F=all
       stats.push([c,round47(lost),F.length,area])
    }
    out.push(...F);log.push({...j,k:K,a:out.length})
 }
 return {out,log,fail,records,stats}
}
function round47(x){return +x.toFixed(5)}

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
function simplify56(P,A,c){
 let D=strip18(P.map(A.orig),.000025,.000002)
 if(c===6&&D.every(q=>q.p[2]>16.08&&q.p[2]<16.11))D=strip18(cut37(D,p=>16.09413-p[2]),.00003,.000003)
 for(let i=0;i<D.length&&D.length>2;){
    let j=(i+1)%D.length,a=D[i],b=D[j]
    if(Math.hypot(...sub(a.p,b.p))<(c===128?.00035:.000065)){
       D.splice(j,1);i=0
    }else i++
 }
 return D
}
function inside56(p,D){
 let y=p[1],x=p[0],inset=false
 for(let [j,v] of D.entries()){
   let q=D[(j+1)%D.length]
   if((v[1]>y)!==(q[1]>y)&&v[0]+(q[0]-v[0])*(y-v[1])/(q[1]-v[1])>x)inset=!inset
 }
 return inset
}
function holes56(loops,A,selector=0){
 let xy=D=>D.map(k=>A.turn(k.p)),out=loops.filter(D=>area55(xy(D))>0),holes=loops.filter(D=>area55(xy(D))<0)
 if(!holes.length)return out
 let range=q=>Math.min(...xy(q).map(t=>t[0]))
 holes.sort((a,b)=>range(a)-range(b))
 for(let [h,H]of holes.entries()){
    let X=xy(H),i=out.findIndex(W=>inside56(X[0],xy(W)));if(i<0)return null
    let W=out[i],Y=xy(W),K=[]
    for(let [a,v]of X.entries())for(let [b,w]of Y.entries()){
       let c=sub(w,v)
       let sep=(p,q)=>ar([p,q,v])*ar([p,q,w])<-1e-14&&ar([v,w,p])*ar([v,w,q])<-1e-14
       if(!inside56(plus(v,c,.5),Y)||inside56(plus(v,c,.5),X))continue
       if([Y,...holes.slice(h).map(xy)].some(k=>k.some((p,j)=>sep(p,k[(j+1)%k.length]))))continue
       K.push({a,b,len:Math.hypot(...c)})
    }
    if(!K.length)return null
    let {a,b}=K.sort((a,b)=>a.len-b.len)[selector%K.length]
    out[i]=[...W.slice(0,b+1),...H.slice(a),...H.slice(0,a+1),...W.slice(b)]
 }
 return out
}
function detail56(R,src){
 let out=[],log=[],stats={changed:0,trial:0,elided:0,lost:0,trim:0},fails=[]
 for(let j of R.log){
    let c=j.c,K=out.length,items=R.out.slice(j.k,j.a)
    let block=[58,68,78,299,328].includes(c)||c>=384&&c<=438?[]:src.filter(g=>g.c===j.c).flatMap(x=>{
     let P=x.segs.flatMap(q=>q.p),[a,b]=P.length?limits(P.flat(),2):[[],[]],h=b[1]-a[1]
     if(Math.abs(h-.27)>.001||!(c>=80&&c<=158||c>=444&&c<=450))return x.segs
     return x.segs.map(q=>({...q,p:q.p.map(([u,v])=>[u,v+.00024*Math.max(0,(v-(a[1]+b[1])/2)/.135)])}))
    })
    if(!block.length)out.push(...items)
    else for(let [i,F]of structured55(items).entries()){
       stats.trial++
       let A=projection55(F),L
       for(let tol of [1.e-9,1.e-7,2.e-8,4.e-7,1.e-6,.000003,.00001]){L=snap55(A,block,tol);if(L)break}
       if(!L){fails.push({c,i,issue:'snap'});out.push(...F);continue}
       if(c===844&&i===1&&L.length>1){
           let a=L.flat().filter(p=>p[0]<-17.80&&p[1]<=5.27).sort((p,q)=>p[1]-q[1]||p[0]-q[0])
           let edge=[]
           for(let p of a){
               while(edge.length>=2&&ar([edge.at(-2),edge.at(-1),p])<=0)edge.pop()
               edge.push(p)
           }
           let [lo,hi]=limits(A.P.flat(),2)
           let v=edge.filter(p=>p[0]>lo[0]+.0001&&p[1]>lo[1]+.00001)
           L=[[[lo[0],hi[1]],[lo[0],v.at(-1)[1]],...v.reverse(),[v.at(-1)[0],lo[1]],[hi[0],lo[1]],hi]]
       }
       let loops=L.map(P=>simplify56(P,A,c)).filter(H=>H.length>=3),part=null,issue=null
       loops=loops.filter(x=>{let area=area55(x.map(q=>A.turn(q.p)));if(area>0&&area<.00002){stats.lost+=area;return false}return true})
       let possible=[[0,0]];for(let h of [1,2,3,4,5,6,7,8]){
          let t=h*3e-5;possible.push([t,0],[-t,0],[0,t],[0,-t],[t,t],[t,-t],[-t,t],[-t,-t])
       }
       for(let s=0;s<5;s++){
          let P=holes56(loops,A,s)
          if(!P){issue='holes';break}
          for(let [dx,dy]of possible){
          let list=[],ok=true
          for(let D of P){
             let T=tri8(D.map(q=>{
                 let uv=[q.uv[0]+dx,q.uv[1]+dy]
                 if(c===80&&i===1&&Math.min(Math.abs(q.p[2]-1.075),Math.abs(q.p[2]-.925))<.001)uv=q.uv
                 if(c===844&&i===1&&q.p[2]<4.9001)uv=q.uv
                 if(c===448){
                     let h=q.p[2],recess=10.45+.65*Math.round((h-10.45)/.65)
                     if(Math.abs(h-recess)<.023&&h>10.42&&h<11.78){
                        let du=q.p[0]+26.70528,dv=h-recess
                        uv[0]=Math.f16round(q.uv[0]+du*.00976)-du*.0103
                        uv[1]=Math.f16round(q.uv[1]-dv*.00976)+dv*.0112
                     }
                     if(Math.abs(q.p[0]+26.7726)<.0001)uv[0]+=.000125
                 }
                 return {p:q.p,uv}
             }),A.s,Math.sign(ar(A.f.uv)),'trim'+c)
             if(!T){ok=false;issue="UV";break}
             list.push(...T.out)
          }
          if(ok){part=list;stats.maxDelta=Math.max(stats.maxDelta||0,Math.hypot(dx,dy));break}
          }
          if(part)break
       }
       if(!part){fails.push({c,i,issue,loops});out.push(...F);continue}
       let delta=area55(A.P)-loops.map(H=>area55(H.map(q=>A.turn(q.p)))).reduce((a,b)=>a+b,0)
       stats.trim+=delta
       if(delta>.000001)stats.changed++
       out.push(...part)
    }
    log.push({...j,k:K,a:out.length})
 }
 return {out,log,stats,fails}
}
function sect51(m,w,r,t,L){
 let K=surfaces15(r.out),G=new Map(groupFaces(m).map(q=>[q.first,q])),PF=planes(K),U=[]
 for(let {c,g,w:b} of L){
   if(U.some(e=>e.c===c&&e.g===g))continue
   let A=PF[b],x=unit([-A.n[1],A.n[0],0]),segs=[]
   for(let f of G.get(g).arr){
       let pts=[]
       for(let [i,p]of f.xyz.entries()){
           let q=f.xyz[(i+1)%3],a=dot(A.n,p)-A.w,d=dot(A.n,q)-A.w
           if(a*d<=0&&a!==d)pts.push(plus(p,sub(q,p),a/(a-d)))
       }
       if(pts.length===2){
         let p=pts.map(q=>[dot(q,x),q[2]]),n=[dot(x,f.n),f.n[2]]
         segs.push({i:f.f,p,n})
       }
   }
   U.push({c,g,segs})
 }
 return U
}
function recipe67(m,w,t){
 let initial=glass37(w,w,t)
 let L=slice47(m,initial)
 let mid=trim47(initial,L)
 let C=segments52(m,surfaces15(mid.out))
 let G=new Map(groupFaces(m).flatMap(g=>g.arr.map(f=>[f.f,g.first])))
 let X=C.map(({body,win})=>({c:mid.log.find(p=>win>=p.k&&win<p.a).c,g:G.get(body),w:win}))
 let src=sect51(m,w,mid,t,X),answer=detail56(mid,src)
 assert(!initial.failed.length&&!mid.fail.length&&!answer.fails.length,'window solve')
 return {out:answer.out,summary:{vertical:L.length,oblique_after_vertical:C.length,stages:[initial.out.length,mid.out.length,answer.out.length],stats:answer.stats}}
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
function atlas65(body,lo,tips,W=1024){
 let F=planes(body).map(f=>({f,P:f.uv.map(([u,v])=>[u*W,(1-v)*W])}))
 for(let f of F)f.box=limits(f.P.flat(),2)
 let tasks=[],chosen=new Map,stats=[]
 for(let i=lo;i<F.length;){
   let end=i+(i<tips?2:4),stack=i>=tips,g=F.slice(i,end),padding=6
   let [a,b]=limits(g.flatMap(f=>f.P.flat()),2)
   let near=F.slice(0,lo).filter(r=>a.every((u,k)=>r.box[1][k]>u-13&&r.box[0][k]<b[k]+13))
   let stat={i,end,stack,core:0,edges:0,min:Infinity,max:0}
   for(let y=Math.max(0,Math.floor(a[1]-padding));y<Math.min(W,Math.ceil(b[1]+padding));y++)for(let x=Math.max(0,Math.floor(a[0]-padding));x<Math.min(W,Math.ceil(b[0]+padding));x++){
      let px=[x+.5,y+.5],v=nearest65(px,g)
      if(v.d>padding)continue
      let d=nearest65(px,near)?.d??1000
      if(d<=5.5){
        assert(v.d>1,'atlas proximity '+i);continue
      }
      let k=y*W+x,s=chosen.get(k)
      if(s&&s.d<=v.d)continue
      chosen.set(k,{id:stats.length,k,g,px,d:v.d,buffer:d})
   }
   stats.push(stat);i=end
 }
 for(let p of chosen.values()){
    let s=stats[p.id]
    if(p.d===0)s.core++
    else s.edges++
    s.min=Math.min(s.min,p.buffer);s.max=Math.max(s.max,p.d);tasks.push(p)
 }
 return {tasks,stats}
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
function transfer65(near,far,ref,index,tagList,texture,subdiv=3){
 let scene=scene32(near),proj=atlas65(far,index.doors,index.tips),Q=proj.stats,T=proj.tasks
 let entries=[],mapping=[],samples=0,edgeCount=0,miss=0,hit=0,bad=[]
 let names=[],sourceIds=new Set,insideWall=0,ids=planes(near)
 for(let p of T){
   let s=Q[p.id],group=p.g,M=p.d<1?subdiv:1,uv=[]
   let front=s.i<index.tips&&[0,1,2,3,4,5].find(i=>s.i===[index.doors,index.doors+8,index.doors+18,index.doors+28,index.doors+38,index.doors+46][i])
   for(let j=0;j<M;j++)for(let k=0;k<M;k++){
      let v=nearest65([p.px[0]+(k+.5)/M-.5,p.px[1]+(j+.5)/M-.5],group),f=v.q.f,co=rayBlend32(f.xyz,v.u,v.v),n=f.n
      let src,origin=null
      if(s.stack){
         let cone=Math.floor((s.i-index.tips)/4),face=ref.pots[cone].arr.filter(h=>h.n[2]>.1)[f.f-s.i]
         origin=ids[face.f];src=rayBlend32(face.uv,v.u,v.v);sourceIds.add(face.f);samples++
      }else if(Number.isInteger(front)){
         let side=front===5
         let [x,y,z]=co,d=side?[-1,0,0]:[0,1,0],o=side?[-15.02,y,z]:[x,5.2,z]
         o[2]=Math.max(o[2],.0005);if(!side)o[0]=Math.max(-15.6145,Math.min(16.3845,o[0]))
         let q=scene.intersect(o,d,1.12,g=>dot(g.n,d)<-.15)
         if(!q.f){miss++;if(bad.length<4)bad.push(nd(co,4))}
         else {hit++;sourceIds.add(q.f.f);origin=q.f;src=rayBlend32(q.f.uv,q.u,q.v)}
      }
      if(!src){
         // Source stone on the measured sill end. Match a local planar sample instead of reusing the old dark backing.
         let S=ref.sills[s.i>=index.doors+46?5:0].arr,face=S[0]
         let u=(co[2]*.53+co[0]*.42+co[1]*.35)%1,vv=(co[0]*.28+co[1]*.32+co[2]*.07)%1
         origin=ids[face.f];src=rayBlend32(face.uv,.17+Math.abs(u)*.3,.12+Math.abs(vv)*.30)
         sourceIds.add(face.f);edgeCount++
      }
      uv.push({src,r:orient67(origin,f)})
   }
   mapping.push({k:p.k,d:p.d,uv})
 }
 let result={},metrics={}
 for(let role of tagList){
    let a=texture(role,false,true),b=texture(role,false,false),out=b.colors.slice(),count=0,diff=0,min=255,max=0
    assert(b.W===1024&&b.c===a.c,'atlas depth')
    for(let p of mapping){
       let color=Array(b.c).fill(0)
       for(let {src,r} of p.uv){
          let q=a.sample(...src)
          if(role==='Normal'){
            let x=q[0]-128,y=q[1]-128
            q=[128+x*r[0]+y*r[1],128+x*r[2]+y*r[3],q[2]]
          }
          for(let j=0;j<b.c;j++)color[j]+=q[j]
       }
       let changed=false
       for(let j=0;j<b.c;j++){
          let k=p.k*b.c+j,v=Math.min(255,Math.max(0,Math.round(color[j]/p.uv.length)))
          min=Math.min(min,v);max=Math.max(max,v)
          if(v!==out[k]){changed=true;out[k]=v;diff++}
       }
       if(changed)count++
    }
    metrics[role]={count,diff,min,max}
    if(count)result[role]=out
 }
 return {result,stats:{samples,hit,miss,bad,edgeCount,sourceFacets:sourceIds.size,metrics,Q}}
}
function base67(B){
 let ss=B.map(m=>scene32(m)),doors=snCenters42.map(x=>({a:Math.max(-15.615,x-.93),b:Math.min(16.385,x+.93),side:false}));doors.push({a:-11.645,b:-9.585,side:true})
 return doors.map(({a,b,side})=>{
   let z=ss.map(()=>[]),max01=0,max12=0,delta=0
   for(let i=0;i<120;i++)for(let j=0;j<19;j++){
      let s=a+(b-a)*(i+.37)/120,t=(j+.545)/19
      let p=side?[-15.485+.100*t,s,-1]:[s,5.535+.100*t,-1]
      let h=ss.map((scene,k)=>{
         let v=scene.intersect(p,[0,0,1],6,f=>f.n[2]<-.01)
         let h=v.i<0?null:v.d-1
         z[k].push(h);return h
      })
      if(h[3]!==null&&h[4]!==null)max01=Math.max(max01,Math.abs(h[3]-h[4]))
      if(h[4]!==null&&h[5]!==null)max12=Math.max(max12,Math.abs(h[4]-h[5]))
   }
   return {along:[a,b],normal_axis:side?'X':'Y',count:z[0].length,foot:z.map(x=>x.filter(v=>v!=null&&v<=.05).length),miss:z.map(x=>x.filter(v=>v===null).length),max01,max12}
 })
}
function stacks67(B,ref){
 return B.map((m,idx)=>{
   let s=scene32(m),old=idx<3,far=idx%3===2
   let all=ref.pots.map(g=>{
     let [x,y,z]=g.arr[1].xyz.find(p=>p[2]>22.8&&Math.abs(p[2]-24.8)>.01)
     let sh=z>24?24.79:22.59,has=idx===0||idx===3||idx===4||idx===5&&z>24
     let top=[],base=[],lower=[],c=0,drift=0,miss=0
     for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
       let p=[x+.009*i,y+.009*j,26],slope=s.intersect(p,[0,0,-1],7,f=>f.n[2]>.001)
       let shoulder=s.intersect(p,[0,0,-1],7,f=>f.n[2]>.999)
       if(slope.i<0||shoulder.i<0){miss++;continue}
       let u=26-slope.d,b=26-shoulder.d
       top.push(u);base.push(b);c++
       if(!i&&!j)drift=z-u
       if(has&&!far){
         let bottom=s.intersect([p[0],p[1],sh-.055],[0,0,1],.15,f=>f.n[2]<-.999)
         if(bottom.i<0)miss++;else lower.push(sh-.055+bottom.d-b)
       }
     }
     return {xyz:nd([x,y,z],5),has,miss,c,drift,base:quant(base,[0,.5,1],6),top:quant(top,[0,.5,1],6),base_gap:lower.length?quant(lower,[0,.5,1],6):null}
   })
   return {idx,tips:all.filter(a=>a.has).length,count:all.reduce((a,b)=>a+b.c,0),miss:all.reduce((a,b)=>a+b.miss,0),worst_axial:Math.max(...all.map(a=>Math.abs(a.drift))),all}
 })
}
function relief67(m,old,design){
 let F=planes(m),idx=new Map(groupFaces(m).flatMap(q=>q.arr.map(f=>[f.f,q.first]))),S=scene32(m)
 let oldF=planes(old)
 let results=[]
 for(let i of [113,119,200,206,212,148,157,166,175,184,193]){
    let A=[113,119,200,206,212].includes(i)?F.filter(f=>idx.get(f.f)===i&&f.n[2]<-.999):[F[i]],Z=[],miss=0
    for(let f of A)for(let j=0;j<61;j++)for(let k=0;k+j<61;k++){
       let p=rayBlend32(f.xyz,(j+.31)/61,(k+.21)/61)
       let up=S.intersect(p,[0,0,1],7,g=>g.n[2]>.01&&idx.get(g.f)!==idx.get(f.f))
       if(!up.f)miss++;else Z.push(up.d)
    }
    results.push({i,faces:A.length,rays:Z.length+miss,miss,cover:quant(Z,[0,.5,1],6)})
 }
 return results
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
function shell67(m,k,ref){
 let F=planes(m)
 let tips=new Set(ref.pots.flatMap(g=>g.arr.map(f=>f.f)))
 let K=F.filter(f=>k===0?tips.has(f.f):f.f>=32276)
 let B=K.map(f=>limits(f.xyz.flat())),left=F.filter(f=>(k===0?!tips.has(f.f):f.f<32276)&&B.some(([a,b])=>[0,1,2].every(j=>!f.xyz.every(x=>x[j]<a[j]-.0001)&&!f.xyz.every(x=>x[j]>b[j]+.0001))))
 let A=surfaces15([...left,...K]),r=contact11(A,.00002,left.length)
 return {changed:K.length,neighbors:left.length,same:r.added_same,opposite:r.added_opposite}
}
function facade68(M,B,W,texture,baseImages,bound=410){
 let near=scene32(M),windows=scene32(W),tex=texture("BaseColor"),K=tex.W,H=tex.H
 let base=Object.fromEntries(Object.keys(baseImages).map(role=>[role,baseImages[role].slice()]))
 let source=Object.fromEntries(Object.keys(baseImages).map(role=>[role,texture(role,false,true)]))
 let F=planes(B).slice(0,bound),processed=new Set,stats={vertical:0,inside:0,slate:0,glass:0,replaced:0,kept_material:0,miss:0,rays:0,matched:0,inner:0,peak:0,faces:{},changes:{}},samples=0
 let dest=baseImages.BaseColor
 for(let f of F){
    if(Math.abs(f.n[2])>.001||f.area<1)continue
    stats.vertical++
    let P=f.uv.map(([u,v])=>[K*u,H*(1-v)]),[a,b]=limits(P.flat(),2),[r,s,t]=P,A=ar(P)
    for(let y=Math.max(0,Math.floor(a[1]));y<Math.min(H,Math.ceil(b[1]));y++)for(let x=Math.max(0,Math.floor(a[0]));x<Math.min(K,Math.ceil(b[0]));x++){
       let k=y*K+x,z=[x+.5,y+.5],u=ar([r,z,t])/A,v=ar([r,s,z])/A
       if(u< -1e-7||v< -1e-7||u+v>1.0000001||processed.has(k))continue
       processed.add(k);stats.inside++
       let R=dest[3*k],G=dest[3*k+1],D=dest[3*k+2]
       if(R>=132||D-R<5||G<=R)continue
       stats.slate++
       let p=rayBlend32(f.xyz,u,v),glass=windows.intersect(p,f.n,.055,g=>dot(g.n,f.n)>.94)
       if(glass.f){stats.glass++;continue}
       let samples=[],tested=0
       for(let i of [-.25,.25])for(let j of [-.25,.25]){
          let Z=[x+.5+i,y+.5+j],U=ar([r,Z,t])/A,V=ar([r,s,Z])/A
          let px=rayBlend32(f.xyz,U,V),Q=windows.intersect(px,f.n,.055,g=>dot(g.n,f.n)>.94)
          if(Q.f){samples.push(null);stats.inner++;continue}
          let e=near.intersect(plus(px,f.n,.355),mul(f.n,-1),.74,g=>dot(f.n,g.n)>.25)
          stats.rays++;tested++
          if(!e.f){stats.miss++;samples.push(null);continue}
          stats.matched++;stats.peak=Math.max(stats.peak,Math.abs(e.d-.355))
          let uv=rayBlend32(e.f.uv,e.u,e.v),col=source.BaseColor.sample(...uv)
          if(col[0]<90||col[2]>col[0]+5){samples.push(null);continue}
          samples.push({q:e.f,uv,col})
       }
       if(!samples.some(Boolean)){stats.kept_material++;continue}
       stats.replaced++;stats.faces[f.f]=(stats.faces[f.f]||0)+1
       for(let [role,img]of Object.entries(base)){
           let T=source[role],c=T.c,L=c*k,sum=new Float64Array(c)
           for(let sample of samples){
              let val
              if(!sample)val=baseImages[role].subarray(L,L+c)
              else{
                 val=role==='BaseColor'?sample.col:T.sample(...sample.uv)
                 if(role==='Normal'){
                    let o=orient67(sample.q,f),dx=val[0]-128,dy=val[1]-128
                    val=[128+o[0]*dx+o[1]*dy,128+o[2]*dx+o[3]*dy,val[2]]
                 }
              }
              for(let j=0;j<c;j++)sum[j]+=val[j]
           }
           for(let j=0;j<c;j++)img[L+j]=Math.max(0,Math.min(255,Math.round(sum[j]*.25)))
       }
    }
 }
 for(let role of Object.keys(base)){
    let im=base[role],old=baseImages[role],cnt=0,c=source[role].c
    for(let k=0;k<im.length;k+=c)for(let j=0;j<c;j++)if(im[k+j]!==old[k+j]){cnt++;break}
    stats.changes[role]=cnt
 }
 return {result:base,stats}
}
function gate67(M,F,G){
 let g=G,x=topAndBottom(M,g),y=topAndBottom(F,g),rows=[],max=0
 for(let k=0;k<g.W*g.H;k++){
    if((x.d[k]<=.05)===(y.d[k]<=.05))continue
    let z=x.d[k],v=y.d[k],i=k%g.W,j=Math.floor(k/g.W),p=[g.origin[0]+g.step*(i+g.off[0]-g.W/2),g.origin[1]+g.step*(j+g.off[1]-g.H/2)]
    rows.push({xy:nd(p,8),z:nd([z,v],8),faces:[x.df[k],y.df[k]]})
    max=Math.max(max,Math.abs(z-v))
 }
 return {cells:rows.length,area:rows.length*g.step**2,max,g,rows}
}
function uncover70(m,oldw,neww,N=6){
  let B=scene32(m),S=scene32(neww),counts=0,removed=0,hidden=0,miss=0,gaps=[],lost=0,clear=0,examples=[]
  for(let f of planes(oldw))for(let i=0;i<N;i++)for(let j=0;i+j<N;j++){
     counts++
     let p=rayBlend32(f.xyz,(i+.4271)/N,(j+.253)/N),h=S.closest(p,f.n,.06,.999)
     if(h.i>=0)continue
     removed++
     let a=f.area*2/N/(N+1)
     lost+=a
     let q=B.intersect(plus(p,f.n,-.000005),f.n,12,g=>dot(g.n,f.n)>.05)
     if(q.i>=0){hidden++;gaps.push(q.d)}
     else {miss++;clear+=a;if(examples.length<5)examples.push([f.f,nd(p,5)])}
  }
  return {counts,removed,lost,hidden,miss,clear,examples,gap:gaps.length?quant(gaps,[0,.05,.5,.95,1],7):null}
}

function edgeComparison70(info,M,G,F,W,texture,pigment,exterior){
 const img=texture('BaseColor'),mid=texture('BaseColor',false,true)
 let before={...img,colors:pigment.result.BaseColor},after={...img,colors:exterior.result.BaseColor}
 let samples=[],totals=[0,0,0,0,0,0]
 for(let i of [0,1,2,5,8])for(let j of [0,1,2]){
    let c=info.cameras[i][j]
    let a=lit52(M,G,c,mid,null,{scale:1}),b=lit52(F,W,c,before,null,{scale:1}),z=lit52(F,W,c,after,null,{scale:1})
    let r=[0,0,0,0,0,0]
    for(let k=0;k<z.pixels.length;k++){
       let d=b.pixels[k]-z.pixels[k],x=Math.abs(a.pixels[k]-b.pixels[k]),y=Math.abs(a.pixels[k]-z.pixels[k])
       if(d){r[0]++;r[1]+=x;r[2]+=y}
       r[3]++;r[4]+=x;r[5]+=y
    }
    for(let j=0;j<6;j++)totals[j]+=r[j]
    samples.push({i,j,counts:r})
 }
 return {samples,totals}
}
function measure35(info,get,texture){
 let ids=[0,1,2],A=ids.map(i=>get(i)),B=ids.map(i=>get(i,'',true)),W=ids.map(i=>get(i,'_Win')),V=ids.map(i=>get(i,'_Win',true))
 let r=ref42(A[0]),far=far42(A[2],r),body=[],windows=[]
 for(let t of ids){
   body.push(recheck67(t<2?detail42(A[t],t,r).out:far.out,B[t]))
   let d=t<2?recipe67(A[t],W[t],t):glass37(W[1],W[2],2)
   windows.push({data:recheck67(d.out,V[t]),summary:d.summary||{retained_uncut:d.failed}})
 }
 let exposures=ids.map(t=>uncover39(B[t],W[t],V[t],11))
 let review=ids.map(t=>({before:windows67(A[t],W[t],false,t),after:windows67(B[t],V[t],true,t)}))
 let shell=[shell67(B[0],0,r),shell67(B[1],1,r)],contact=[compactContact67(A[2]),compactContact67(B[2])]
 let levels=base67([...A,...B]),stacks=stacks67([...A,...B],r),hidden=relief67(A[2],A[1],far)
 let profiles=[[.321752,.64196],[.75,.195],[.149,.51],[.119,.923]].map((off,i)=>{
   let g=gridSpec(A,off)
   return {g,before:gridSurvey(A,g,!i),after:gridSurvey(B,g,!i)}
 })
 let both=[A[1],A[2],B[2],W[1],W[2],V[2]]
 let views=views35({origin:[0,0,11],w:78,W:332,H:267,rings:[5,18,37,57],locals:info.cameras.flat()},...both)
 let working=views35({origin:[0,0,11],w:78,W:332,H:267,rings:[5,18,37,57],locals:info.cameras.flat()},B[1],A[2],B[2],V[1],W[2],V[2])
 let pigment=transfer65(A[0],B[2],r,far,['BaseColor','MaskMap','Normal','Emissive','ControlMask'],texture)
 let exterior=facade68(A[1],B[2],V[2],texture,pigment.result)
 let optical=edgeComparison70(info,B[1],V[1],B[2],V[2],texture,pigment,exterior)
 for(let [tag,data]of Object.entries(exterior.result)){
    let after=texture(tag,true).colors
    assert(data.length===after.length&&data.every((x,i)=>x===after[i]),'bake '+tag)
 }
 return {optical,exterior:exterior.stats,threshold:gate67(B[1],B[2],profiles[3].g),longExposure:ids.map(t=>uncover70(B[t],W[t],V[t],11)),body,windows,exposures,review,shell,contact,far_atlas:[aq72(A[2]),aq72(B[2])],levels,stacks,hidden,profiles,views,working,pigment:pigment.stats}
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
