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

function baseStrip126(m){
 let p=m.p,T=m.t,paths=new Map(),low=new Set()
 const side=([x,y,z])=>[Math.abs(y+5.23)<.00001,Math.abs(x-21.6)<.00001,Math.abs(y-13.27)<.00001,Math.abs(x+13.6)<.00001]
 let key=(u,v)=>u<v?u*1e6+v:v*1e6+u
 for(let j=0;j<p.length;j+=3){
   let a=idx3(p,j/3)
   if(Math.abs(a[2])>.00001||a[0]<-13.60001||a[0]>21.60001||a[1]<-5.23001||a[1]>13.27001||!side(a).some(Boolean))continue
   low.add(j/3)
 }
 for(let j=0;j<T.length;j+=3){
   let vs=idx3(T,j/3)
   for(let i=0;i<3;i++){
      let a=vs[i],b=vs[(i+1)%3]
      if(!low.has(a)||!low.has(b))continue
      let A=idx3(p,a),B=idx3(p,b),wall=side(A).findIndex((v,l)=>v&&side(B)[l])
      if(wall<0)continue
      if(!paths.has(key(a,b)))paths.set(key(a,b),[])
      paths.get(key(a,b)).push({a,b,A,B,wall,f:j/3})
   }
 }
 return {list:[...paths.values()].filter(q=>q.length===1).flat()}
}
const chart126=[931.32,589.21,47.8,24.2]
function closeW126(m,chart=chart126){
 const {list}=baseStrip126(m),V=val(m.g,'Vertices'),p=V.length/3,world=i=>idx3(V,i)
 assert(String(m.axis.p)==='0,1,2'&&String(m.axis.sign)==='1,1,1','axis')
 let wall=list.filter(e=>!(e.wall===0&&Math.abs(e.A[0]-16.6)<.0001))
 let weight=({wall,A})=>wall===0?A[0]:wall===1?40+A[1]:100-A[0]
 wall.sort((a,b)=>weight(a)-weight(b))
 assert(wall.length===55&&wall[0].wall===0&&wall.at(-1).wall===2,'wall layout '+wall.length)
 let center=[4,4.02,-.00000131]
 let edge=wall.concat({a:wall.at(-1).b,b:wall[0].a})
 let A=[],B=[],D=[],E=[],I=[],T=[],U=[],P=[]
 let src=val(m.g,'PolygonVertexIndex'),first=src.length,normal=val(m.g,'LayerElementNormal/Normals'),oi=normal.length/3,ui=val(m.g,'LayerElementUV/UV').length/2
 let ref=new Map(),add=(path,x)=>{
   let old=val(m.g,path),all=new old.constructor(old.length+x.length)
   all.set(old);all.set(x,old.length)
   ref.set(node(m.g,path),all);P.push([path,all])
 }
 let lookup=new Map(),distance=0,area=0,gaps=[]
 function uv(i){
    if(!lookup.has(i)){
       let [x,y]=i===p?center:world(i)
       let [u,v,w,h]=chart
       lookup.set(i,ui+lookup.size)
       U.push((u+w*(x+13.6)/35.2)/1024,(v+h*(13.27-y)/18.5)/1024)
    }
    return lookup.get(i)
 }
 for(let [i,{a,b}]of edge.entries()){
   let k=first+3*i,d=edge[(i+1)%edge.length]
   if(i===wall.length)A.push(k+1)
   A.push(k)
   let err=Math.hypot(...sub(world(b),world(d.a)))
   assert(err<.000004,'perimeter break '+i+' '+err)
   distance=Math.max(distance,err)
   if(b!==d.a){A.push(k+5);gaps.push(i)}
   let N=cross(sub(world(b),center),sub(world(a),center))
   assert(N[2]<-.1)
   area-=N[2]/2
   T.push(p,b,~a)
   I.push(uv(p),uv(b),uv(a))
   B.push(oi,oi,oi)
   for(let j=0;j<3;j++){D.push(1,0,0);E.push(0,-1,0)}
 }
 assert(Math.abs(area-651.2)<.001&&(m.t.length/3===65488?gaps.join(',')==='21,32':gaps.join(',')==='21,32,36'),'footprint')
 add('Vertices',center);add('PolygonVertexIndex',T);add('Edges',A.sort((a,b)=>a-b))
 add('LayerElementNormal/Normals',[0,0,-1]);add('LayerElementNormal/NormalsIndex',B)
 add('LayerElementTangent/Tangents',D);add('LayerElementBinormal/Binormals',E)
 add('LayerElementUV/UV',U);add('LayerElementUV/UVIndex',I)
 assert(val(m.g,'LayerElementMaterial/Materials').length===1)
 return {list:P,ref,info:{wall:wall.length,facets:edge.length,area,distance,gaps,center,chart,control_points:p}}
}
function sealW126(m){
 let b=closeW126(m),bytes=rebuild5(m.bytes,m.doc,n=>b.ref.get(n)),sha=shaFile(bytes)
 let raw=readMesh(bytes)
 assert(raw.length===1&&raw[0].doc.version===m.doc.version,'floor reload')
 let ref={...m.ref,triangles:m.ref.triangles+b.info.facets,sha,bytes:bytes.length}
 let r=oriented33({...raw[0],f:m.f,ref,bytes,sha})
 standardTail(bytes,r.doc);check35(r.axis.tr,m.axis.tr,'floor transform')
 check35(images34(r),m.ref.images,'images')
 return r
}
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

function indexedEdges126(m){
 let step=m.p.length/3,k=i=>{
   let x=m.t[i],y=m.t[i%3===2?i-2:i+1]
   return Math.min(x,y)*step+Math.max(x,y)
 }
 let seen=new Set,duplicates=0,miss=0
 let e=val(m.g,'Edges')
 for(let i of e){
   assert(i>=0&&i<m.t.length,'edge reference')
   let j=k(i)
   if(seen.has(j))duplicates++
   seen.add(j)
 }
 for(let i=0;i<m.t.length;i++)if(!seen.has(k(i)))miss++
 return {size:e.length,duplicates,miss}
}
function floorRays126(m){
 let S=feature6(m,[-13.61,-5.24,-.25],[21.61,13.28,.2])
 let max=0,hits=0,atGrade=0,n=0
 for(let i=0;i<176;i++)for(let j=0;j<93;j++){
   let p=[-13.6+.2*(i+.451),-5.23+18.5/93*(j+.617),-.25],a=S.intersect(p,[0,0,1],.45)
   n++
   if(a.i<0)continue
   let d=Math.abs(a.d-.25);max=Math.max(max,d);hits++
   if(d<.00001)atGrade++
 }
 return {n,hits,atGrade,max}
}
function checkPlate126(get,t){
 let m=get(t),a=closeW126(m),r=get(t,'',true)
 for(let [p,x]of a.list){
    let v=val(r.g,p),before=val(m.g,p)
    assert(before.every((n,i)=>n===v[i])&&x.length===v.length&&x.every((n,i)=>n===v[i]),'unchanged prefix + exact suffix '+p)
 }
 let used=space38(m,1024,1.7).used,occupied=0
 let [x,y,w,h]=chart126
 for(let i=Math.floor(x);i<x+w;i++)for(let j=Math.floor(y);j<y+h;j++)occupied+=used[j*1024+i]?1:0
 let rows=[m,r].map(q=>({indices:indexedEdges126(q),edges:countEdges120(q),rays:floorRays126(q)}))
 return {info:a.info,occupied,rows,uvTest:certifyMapping126(m)}
}
function inspectChart126(tex,tag){
 let {W,H,c,colors}=tex
 assert(W===4096&&H===4096)
 let [x,y,w,h]=[931.27,589.06,47.9,24.72],k=0,low=Array(c).fill(255),high=Array(c).fill(0),sum=Array(c).fill(0)
 for(let i=Math.floor(4*x)-2;i<4*(x+w)+2;i++)for(let j=Math.floor(4*y)-2;j<4*(y+h)+2;j++){
   k++
   for(let a=0;a<c;a++){
     let v=colors[((H-1-j)*W+i)*c+a]
     low[a]=Math.min(low[a],v);high[a]=Math.max(high[a],v);sum[a]+=v
   }
 }
 return {tag,k,low,high,mean:sum.map(a=>a/k)}
}
function range34(x1,x2,n){return Array.from({length:n},(_,i)=>x1+(x2-x1)*(i+.5)/n)}
function landmarksW35(m,recipe){
 let s=scene32(m)
 function top(x,y,z,l=10){
    let hit=s.intersect([x,y,z],[0,0,-1],l)
    return hit.i<0?null:z-hit.d
 }
 function probe(pts,goal,limit=.00004){
    let z=pts.map(q=>top(...q)),hits=z.filter(t=>t!=null)
    return {goal_m:goal,count:pts.length,match:hits.filter(t=>Math.abs(t-goal)<limit).length,no_hit:z.length-hits.length,z_m:quant(hits,[0,.5,1],6)}
 }
 let steps=[[-13.58,-13.08],[-13.08,-12.58],[-12.58,-11.28]].map(([a,b],i)=>probe(range34(-20.05,-15.15,97).flatMap(x=>range34(a,b,i===2?23:11).map(y=>[x,y,.66,1])),.2*(i+1)))
 let street=probe(range34(-20.05,-15.15,97).flatMap(x=>range34(-13.58,-11.28,46).map(y=>[x,y,.003,.006])),0)
 let crest=probe(recipe.crest.flatMap(([a,b])=>range34(a[0],b[0],18).flatMap(x=>range34(a[1],b[1],9).map(y=>[x,y,26.4,1.6]))),26.34)
 let sill=probe([-11.23,13.27].flatMap(y=>range34(-21.6,-13.6,160).flatMap(x=>range34(y-.19,y+.19,9).map(v=>[x,v,25.84,1.0]))),25.725)
 let ground={},jamb={},entry=[]
 for(let z of [.3,.59,.64,1.2,3.2]){
   let xs=range34(-20.05,-15.15,196)
   let probeY=(x,y,l)=>s.intersect([x,y,z],[0,1,0],l)
   let target=xs.map(x=>probeY(x,-11.27999,.04998)).filter(h=>h.i>=0)
   let hits=xs.map(x=>probeY(x,-11.65,.45)).filter(h=>h.i>=0)
   let lo=xs.filter(x=>x<-19.5||x>-15.7)
   let solid=lo.map(x=>probeY(x,-11.282,.06)).filter(h=>h.i>=0)
   entry.push({z,probes:xs.length,jamb_probes:lo.length,jamb_hits:solid.length,jamb_contact:target.length,nearby:hits.length,front_m:quant(hits.map(h=>h.d-11.65),[0,.5,1])})
 }
 return {steps,street,crest,sill,entry}
}
function pass126(m){
 let s=scene32(m)
 return [.75,1.8,2.5,3.5,4.4,5,5.5,5.75].map(z=>{
   let gaps=range34(-19.49,-15.71,181).filter(x=>s.intersect([x,-11.5,z],[0,1,0],25.1).i<0)
   return [z,gaps.length]
 })
}
function markW126(get,t){
 let m=get(t,'',true),r={crest:[-11.23,13.27].flatMap(y=>[-21.2,-19.4,-17.6,-15.8,-14].map(x=>[[x-.45,y-.2,25.66],[x+.45,y+.2,26.34]]))}
 let s=scene32(m),tips=[]
 for(let x of [-7.408,-6.192,6.892,8.108]){
   let n=0,hit=0,min=50,max=0
   for(let i of range34(x-.199,x+.199,17))for(let j of range34(3.341,4.699,53)){
     let a=s.intersect([i,j,29.5],[0,0,-1],2);n++
     if(a.i<0)continue
     let z=29.5-a.d
     if(Math.abs(z-29.15)<.00004)hit++
     min=Math.min(min,z);max=Math.max(max,z)
   }
   tips.push({x,n,hit,min,max})
 }
 return {tips,entrance:pass126(m),checks:landmarksW35(m,r)}
}
function wId126(m,c){
 const {W,H,origin,x,y,view,w,h}=c
 const labels=new Int32Array(W*H).fill(-1),{p,t}=m,d=new Float64Array(W*H).fill(-Infinity),a=new Float64Array(p.length)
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
      if(z>d[o]){d[o]=z;labels[o]=k/3}
   }
 }
 return {depth:d,labels}
}

function blind126(get,t){
 let m=get(t),w=get(t,'_Win'),all=new Array(w.t.length/3).fill(0),cameras=[]
 for(let a=15;a<178;a+=15)for(let b of [-5,0,15,35,63,85])cameras.push({az:a,el:b,w:36,h:28,W:624,H:500,origin:[-13.65,3.65,13.1]})
 for(let c of cameras){
   let cam=camera34(c),b=depth123(m,cam).depth,{depth:d,labels}=wId126(w,cam)
   for(let p=0;p<b.length;p++)if(labels[p]>=0&&d[p]>b[p]+.00075)all[labels[p]]++
 }
 return {cameras:cameras.length,rows:range34(309,327,9).map(i=>[i,all[i]+all[i+1]])}
}
function window126(get,t){
 let w=get(t,'_Win'),a=get(t,'_Win',true),cut=wCut126(w,t,get(1))
 verifyWriter(w,cut.out,a)
 function check(b,W){
   let crossings=segments52(b,W)
   return {count:crossings.length,byLength:crossings.reduce((v,r)=>v+r.length,0),support:windowSupport123(b,W,7),uv:overlapReport34(W)}
 }
 return {proof:cut.proof,from:check(get(t),w),to:check(get(t,'',true),a)}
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

function seed126(a){
 let seed={"sha":"8dd581ab4bf1c955b01a1758b01c711823415c6814fdd5b145ee8a0d14e1f3fe","keep":[0,1,2,3,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,22,23,24,25,26,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,53,56,59,108,109,110,111,112,113,114,115,116,117,118,119,121,122,123,124,125,127,128,129,130,131,132,133,134,137,138,139,140,141,142,143,144,145,146,147,149,150,151,152,153,155,156,157,158,159,160,161,162,163,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,182,185,188,237,238,239,240,241,242,243,244,245,246,247,249,250,251,252,253,255,256,257,258,259,260,261,262,263,264,266,267,268,269,270,272,273,274,275,276,277,278,279,280,282,283,284,285,286,288,289,290,291,292,293,294,295,296,298,299,300,301,302,304,305,306,307,308,309,310,311,312,314,315,316,317,318,320,321,322,323,324,325,326,327,328,329,330,331,334,335,336,337,338,339,340,341,344,345,346,347,348,349,350,351,352,354,355,356,357,358,360,361,362,363,364,365,366,367,368,370,371,372,373,374,376,377,378,379,380,381,382,383,384,386,387,388,389,390,392,393,394,395,396,397,398,399,400,402,403,404,405,406,408,409,410,411,412,413,414,415,416,418,419,420,421,422,424,425,426,427,428,429,430,431,432,434,435,436,437,438,440,441,442,443,444,445,446,447,448,449,450,451,454,455,456,457,458,459,460,461,464,465,466,467,468,469,470,471,472,474,475,476,477,478,480,481,482,483,484,485,486,487,488,490,491,492,493,494,496,497,498,499],"xyz":[[-20.05,-11.28,0],[-20.05,-12.58,0.6],[-20.05,-11.28,0.6],[-20.05,-12.58,0.4],[-20.05,-13.08,0.4],[-20.05,-13.08,0.2],[-20.05,-13.58,0.2],[-20.05,-13.58,0],[-15.15,-11.28,0],[-15.15,-11.28,0.6],[-15.15,-12.58,0.6],[-15.15,-12.58,0.4],[-15.15,-13.08,0.4],[-15.15,-13.08,0.2],[-15.15,-13.58,0.2],[-15.15,-13.58,0],[-21.65,-11.43,26.34],[-21.65,-11.03,26.34],[-21.65,-11.03,25.66],[-21.65,-11.43,25.66],[-20.75,-11.43,25.66],[-20.75,-11.03,25.66],[-20.75,-11.03,26.34],[-20.75,-11.43,26.34],[-19.85,-11.43,26.34],[-19.85,-11.03,26.34],[-19.85,-11.03,25.66],[-19.85,-11.43,25.66],[-18.95,-11.43,25.66],[-18.95,-11.03,25.66],[-18.95,-11.03,26.34],[-18.95,-11.43,26.34],[-18.05,-11.43,26.34],[-18.05,-11.03,26.34],[-18.05,-11.03,25.66],[-18.05,-11.43,25.66],[-17.15,-11.43,25.66],[-17.15,-11.03,25.66],[-17.15,-11.03,26.34],[-17.15,-11.43,26.34],[-16.25,-11.43,26.34],[-16.25,-11.03,26.34],[-16.25,-11.03,25.66],[-16.25,-11.43,25.66],[-15.35,-11.43,25.66],[-15.35,-11.03,25.66],[-15.35,-11.03,26.34],[-15.35,-11.43,26.34],[-14.45,-11.43,26.34],[-14.45,-11.03,26.34],[-14.45,-11.03,25.66],[-14.45,-11.43,25.66],[-13.55,-11.43,25.66],[-13.55,-11.03,25.66],[-13.55,-11.03,26.34],[-13.55,-11.43,26.34],[-21.65,13.07,26.34],[-21.65,13.47,26.34],[-21.65,13.47,25.66],[-21.65,13.07,25.66],[-20.75,13.07,25.66],[-20.75,13.47,25.66],[-20.75,13.47,26.34],[-20.75,13.07,26.34],[-19.85,13.07,26.34],[-19.85,13.47,26.34],[-19.85,13.47,25.66],[-19.85,13.07,25.66],[-18.95,13.07,25.66],[-18.95,13.47,25.66],[-18.95,13.47,26.34],[-18.95,13.07,26.34],[-18.05,13.07,26.34],[-18.05,13.47,26.34],[-18.05,13.47,25.66],[-18.05,13.07,25.66],[-17.15,13.07,25.66],[-17.15,13.47,25.66],[-17.15,13.47,26.34],[-17.15,13.07,26.34],[-16.25,13.07,26.34],[-16.25,13.47,26.34],[-16.25,13.47,25.66],[-16.25,13.07,25.66],[-15.35,13.07,25.66],[-15.35,13.47,25.66],[-15.35,13.47,26.34],[-15.35,13.07,26.34],[-14.45,13.07,26.34],[-14.45,13.47,26.34],[-14.45,13.47,25.66],[-14.45,13.07,25.66],[-13.55,13.07,25.66],[-13.55,13.47,25.66],[-13.55,13.47,26.34],[-13.55,13.07,26.34],[-21.66,-11.433,25.725],[-21.66,-11.027000000000001,25.725],[-21.66,-11.027000000000001,24.975],[-21.66,-11.433,24.975],[-13.54,-11.433,24.975],[-13.54,-11.027000000000001,24.975],[-13.54,-11.027000000000001,25.725],[-13.54,-11.433,25.725],[-21.66,13.067,25.725],[-21.66,13.472999999999999,25.725],[-21.66,13.472999999999999,24.975],[-21.66,13.067,24.975],[-13.54,13.067,24.975],[-13.54,13.472999999999999,24.975],[-13.54,13.472999999999999,25.725],[-13.54,13.067,25.725]],"v":[305,306,307,305,308,306,305,309,308,305,310,309,305,311,310,305,312,311,313,314,315,313,315,316,313,316,317,313,317,318,313,318,319,313,319,320,312,305,313,312,313,320,305,307,314,305,314,313,307,306,315,307,315,314,306,308,316,306,316,315,308,309,317,308,317,316,309,310,318,309,318,317,310,311,319,310,319,318,311,312,320,311,320,319,321,322,323,321,323,324,325,326,327,325,327,328,325,328,321,325,321,324,323,322,327,323,327,326,321,328,327,321,327,322,329,330,331,329,331,332,333,334,335,333,335,336,333,336,329,333,329,332,331,330,335,331,335,334,329,336,335,329,335,330,337,338,339,337,339,340,341,342,343,341,343,344,341,344,337,341,337,340,339,338,343,339,343,342,337,344,343,337,343,338,345,346,347,345,347,348,349,350,351,349,351,352,349,352,345,349,345,348,347,346,351,347,351,350,345,352,351,345,351,346,353,354,355,353,355,356,357,358,359,357,359,360,357,360,353,357,353,356,355,354,359,355,359,358,353,360,359,353,359,354,361,362,363,361,363,364,365,366,367,365,367,368,365,368,361,365,361,364,363,362,367,363,367,366,361,368,367,361,367,362,369,370,371,369,371,372,373,374,375,373,375,376,373,376,369,373,369,372,371,370,375,371,375,374,369,376,375,369,375,370,377,378,379,377,379,380,381,382,383,381,383,384,381,384,377,381,377,380,379,378,383,379,383,382,377,384,383,377,383,378,385,386,387,385,387,388,389,390,391,389,391,392,389,392,385,389,385,388,387,386,391,387,391,390,385,392,391,385,391,386,393,394,395,393,395,396,397,398,399,397,399,400,397,400,393,397,393,396,395,394,399,395,399,398,393,400,399,393,399,394,401,402,403,401,403,404,405,406,407,405,407,408,405,408,401,405,401,404,403,402,407,403,407,406,403,406,405,403,405,404,401,408,407,401,407,402,409,410,411,409,411,412,413,414,415,413,415,416,413,416,409,413,409,412,411,410,415,411,415,414,411,414,413,411,413,412,409,416,415,409,415,410],"u":[[0.9899121093750001,0.5837109375],[0.9911595618206521,0.590380859375],[0.9899121093750001,0.590380859375],[0.9899121093750001,0.5837109375],[0.9911595618206521,0.5881575520833333],[0.9911595618206521,0.590380859375],[0.9899121093750001,0.5837109375],[0.9916393512228261,0.5881575520833333],[0.9911595618206521,0.5881575520833333],[0.9899121093750001,0.5837109375],[0.9916393512228261,0.5859342447916667],[0.9916393512228261,0.5881575520833333],[0.9899121093750001,0.5837109375],[0.992119140625,0.5859342447916667],[0.9916393512228261,0.5859342447916667],[0.9899121093750001,0.5837109375],[0.992119140625,0.5837109375],[0.992119140625,0.5859342447916667],[0.757109375,0.9783105468750001],[0.757109375,0.98498046875],[0.7543495244565218,0.98498046875],[0.757109375,0.9783105468750001],[0.7543495244565218,0.98498046875],[0.7543495244565218,0.9827571614583334],[0.757109375,0.9783105468750001],[0.7543495244565218,0.9827571614583334],[0.753288043478261,0.9827571614583334],[0.757109375,0.9783105468750001],[0.753288043478261,0.9827571614583334],[0.753288043478261,0.9805338541666667],[0.757109375,0.9783105468750001],[0.753288043478261,0.9805338541666667],[0.7522265625000001,0.9805338541666667],[0.757109375,0.9783105468750001],[0.7522265625000001,0.9805338541666667],[0.7522265625000001,0.9783105468750001],[0.45376953124999997,0.9872363281250001],[0.458662109375,0.9872363281250001],[0.458662109375,0.9894433593749999],[0.45376953124999997,0.9872363281250001],[0.458662109375,0.9894433593749999],[0.45376953124999997,0.9894433593749999],[0.9782910156250001,0.400693359375],[0.98318359375,0.400693359375],[0.98318359375,0.40736328125],[0.9782910156250001,0.400693359375],[0.98318359375,0.40736328125],[0.9782910156250001,0.40736328125],[0.767412109375,0.61763671875],[0.7723046874999999,0.61763671875],[0.7723046874999999,0.6198339843749999],[0.767412109375,0.61763671875],[0.7723046874999999,0.6198339843749999],[0.767412109375,0.6198339843749999],[0.8925097656250001,0.6533496093750001],[0.8947167968749999,0.6533496093750001],[0.8947167968749999,0.6600097656249999],[0.8925097656250001,0.6533496093750001],[0.8947167968749999,0.6600097656249999],[0.8925097656250001,0.6600097656249999],[0.362626953125,0.9872363281250001],[0.369306640625,0.9872363281250001],[0.369306640625,0.9894433593749999],[0.362626953125,0.9872363281250001],[0.369306640625,0.9894433593749999],[0.362626953125,0.9894433593749999],[0.7075390625000001,0.48908203125],[0.7142187499999999,0.48908203125],[0.7142187499999999,0.493955078125],[0.7075390625000001,0.48908203125],[0.7142187499999999,0.493955078125],[0.7075390625000001,0.493955078125],[0.34296875,0.9836621093750001],[0.34786132812500004,0.9836621093750001],[0.34786132812500004,0.985869140625],[0.34296875,0.9836621093750001],[0.34786132812500004,0.985869140625],[0.34296875,0.985869140625],[0.5967382812500001,0.7935058593750001],[0.60341796875,0.7935058593750001],[0.60341796875,0.798388671875],[0.5967382812500001,0.7935058593750001],[0.60341796875,0.798388671875],[0.5967382812500001,0.798388671875],[0.972041015625,0.9809863281250001],[0.974248046875,0.9809863281250001],[0.974248046875,0.985869140625],[0.972041015625,0.9809863281250001],[0.974248046875,0.985869140625],[0.972041015625,0.985869140625],[0.971142578125,0.7104785156250001],[0.977822265625,0.7104785156250001],[0.977822265625,0.712685546875],[0.971142578125,0.7104785156250001],[0.977822265625,0.712685546875],[0.971142578125,0.712685546875],[0.502919921875,0.9899121093750001],[0.5095898437499999,0.9899121093750001],[0.5095898437499999,0.992119140625],[0.502919921875,0.9899121093750001],[0.5095898437499999,0.992119140625],[0.502919921875,0.992119140625],[0.7084375,0.6167382812500001],[0.7133203124999999,0.6167382812500001],[0.7133203124999999,0.623408203125],[0.7084375,0.6167382812500001],[0.7133203124999999,0.623408203125],[0.7084375,0.623408203125],[0.28310546875,0.981875],[0.28798828125000003,0.981875],[0.28798828125000003,0.9840820312499999],[0.28310546875,0.981875],[0.28798828125000003,0.9840820312499999],[0.28310546875,0.9840820312499999],[0.980078125,0.302490234375],[0.9849707031249999,0.302490234375],[0.9849707031249999,0.30916015625],[0.980078125,0.302490234375],[0.9849707031249999,0.30916015625],[0.980078125,0.30916015625],[0.9872265625000001,0.443544921875],[0.992119140625,0.443544921875],[0.992119140625,0.445751953125],[0.9872265625000001,0.443544921875],[0.992119140625,0.445751953125],[0.9872265625000001,0.445751953125],[0.5073828125000001,0.8702832031250001],[0.5140625,0.8702832031250001],[0.5140625,0.872490234375],[0.5073828125000001,0.8702832031250001],[0.5140625,0.872490234375],[0.5073828125000001,0.872490234375],[0.45109375,0.565859375],[0.45330078125,0.565859375],[0.45330078125,0.57251953125],[0.45109375,0.565859375],[0.45330078125,0.57251953125],[0.45109375,0.57251953125],[0.7245214843750001,0.9836621093750001],[0.729404296875,0.9836621093750001],[0.729404296875,0.9903320312499999],[0.7245214843750001,0.9836621093750001],[0.729404296875,0.9903320312499999],[0.7245214843750001,0.9903320312499999],[0.0069921875,0.8658203125],[0.011875,0.8658203125],[0.011875,0.8680273437499999],[0.0069921875,0.8658203125],[0.011875,0.8680273437499999],[0.0069921875,0.8680273437499999],[0.9818652343750001,0.85689453125],[0.988544921875,0.85689453125],[0.988544921875,0.8617773437499999],[0.9818652343750001,0.85689453125],[0.988544921875,0.8617773437499999],[0.9818652343750001,0.8617773437499999],[0.7915429687500001,0.621201171875],[0.79642578125,0.621201171875],[0.79642578125,0.623408203125],[0.7915429687500001,0.621201171875],[0.79642578125,0.623408203125],[0.7915429687500001,0.623408203125],[0.30991210937499997,0.618525390625],[0.31658203125,0.618525390625],[0.31658203125,0.620732421875],[0.30991210937499997,0.618525390625],[0.31658203125,0.620732421875],[0.30991210937499997,0.620732421875],[0.5207910156250001,0.048945312500000004],[0.5274609375,0.048945312500000004],[0.5274609375,0.051152343749999996],[0.5207910156250001,0.048945312500000004],[0.5274609375,0.051152343749999996],[0.5207910156250001,0.051152343749999996],[0.4725390625,0.048945312500000004],[0.47920898437500004,0.048945312500000004],[0.47920898437500004,0.053828125],[0.4725390625,0.048945312500000004],[0.47920898437500004,0.053828125],[0.4725390625,0.053828125],[0.16068359375,0.9863476562500001],[0.162890625,0.9863476562500001],[0.162890625,0.991220703125],[0.16068359375,0.9863476562500001],[0.162890625,0.991220703125],[0.16068359375,0.991220703125],[0.584228515625,0.981875],[0.5909082031249999,0.981875],[0.5909082031249999,0.9867578124999999],[0.584228515625,0.981875],[0.5909082031249999,0.9867578124999999],[0.584228515625,0.9867578124999999],[0.989013671875,0.3435546875],[0.991220703125,0.3435546875],[0.991220703125,0.3484375],[0.989013671875,0.3435546875],[0.991220703125,0.3484375],[0.989013671875,0.3484375],[0.989013671875,0.37748046874999996],[0.991220703125,0.37748046874999996],[0.991220703125,0.384150390625],[0.989013671875,0.37748046874999996],[0.991220703125,0.384150390625],[0.989013671875,0.384150390625],[0.9702539062500001,0.521220703125],[0.976923828125,0.521220703125],[0.976923828125,0.5234179687499999],[0.9702539062500001,0.521220703125],[0.976923828125,0.5234179687499999],[0.9702539062500001,0.5234179687499999],[0.32509765625,0.5105078125],[0.33177734375,0.5105078125],[0.33177734375,0.515390625],[0.32509765625,0.5105078125],[0.33177734375,0.515390625],[0.32509765625,0.515390625],[0.345654296875,0.6140625000000001],[0.34786132812500004,0.6140625000000001],[0.34786132812500004,0.6189453125],[0.345654296875,0.6140625000000001],[0.34786132812500004,0.6189453125],[0.345654296875,0.6189453125],[0.988125,0.604248046875],[0.9930078124999999,0.604248046875],[0.9930078124999999,0.6109082031249999],[0.988125,0.604248046875],[0.9930078124999999,0.6109082031249999],[0.988125,0.6109082031249999],[0.938974609375,0.13822265625],[0.9438671875,0.13822265625],[0.9438671875,0.1404296875],[0.938974609375,0.13822265625],[0.9438671875,0.1404296875],[0.938974609375,0.1404296875],[0.45466796875,0.532822265625],[0.45687500000000003,0.532822265625],[0.45687500000000003,0.5394921874999999],[0.45466796875,0.532822265625],[0.45687500000000003,0.5394921874999999],[0.45466796875,0.5394921874999999],[0.185703125,0.98544921875],[0.192373046875,0.98544921875],[0.192373046875,0.9876562499999999],[0.185703125,0.98544921875],[0.192373046875,0.9876562499999999],[0.185703125,0.9876562499999999],[0.259873046875,0.612275390625],[0.264755859375,0.612275390625],[0.264755859375,0.6189453125],[0.259873046875,0.612275390625],[0.264755859375,0.6189453125],[0.259873046875,0.6189453125],[0.7727734375,0.487294921875],[0.7776660156249999,0.487294921875],[0.7776660156249999,0.4894921875],[0.7727734375,0.487294921875],[0.7776660156249999,0.4894921875],[0.7727734375,0.4894921875],[0.409990234375,0.6167382812500001],[0.41666015625,0.6167382812500001],[0.41666015625,0.62162109375],[0.409990234375,0.6167382812500001],[0.41666015625,0.62162109375],[0.409990234375,0.62162109375],[0.973828125,0.3373046875],[0.9760351562499999,0.3373046875],[0.9760351562499999,0.34218750000000003],[0.973828125,0.3373046875],[0.9760351562499999,0.34218750000000003],[0.973828125,0.34218750000000003],[0.79064453125,0.8131445312500001],[0.7973242187499999,0.8131445312500001],[0.7973242187499999,0.8153515625],[0.79064453125,0.8131445312500001],[0.7973242187499999,0.8153515625],[0.79064453125,0.8153515625],[0.5073828125000001,0.9559863281250001],[0.5095898437499999,0.9559863281250001],[0.5095898437499999,0.96265625],[0.5073828125000001,0.9559863281250001],[0.5095898437499999,0.96265625],[0.5073828125000001,0.96265625],[0.451982421875,0.6024609375000001],[0.45687500000000003,0.6024609375000001],[0.45687500000000003,0.60912109375],[0.451982421875,0.6024609375000001],[0.45687500000000003,0.60912109375],[0.451982421875,0.60912109375],[0.9872265625000001,0.6819140625000001],[0.992119140625,0.6819140625000001],[0.992119140625,0.68412109375],[0.9872265625000001,0.6819140625000001],[0.992119140625,0.68412109375],[0.9872265625000001,0.68412109375],[0.9845507812500001,0.103408203125],[0.98943359375,0.103408203125],[0.98943359375,0.110078125],[0.9845507812500001,0.103408203125],[0.98943359375,0.110078125],[0.9845507812500001,0.110078125],[0.9899121093750001,0.5194335937500001],[0.992119140625,0.5194335937500001],[0.992119140625,0.52431640625],[0.9899121093750001,0.5194335937500001],[0.992119140625,0.52431640625],[0.9899121093750001,0.52431640625],[0.470751953125,0.8676074218750001],[0.477421875,0.8676074218750001],[0.477421875,0.8698144531249999],[0.470751953125,0.8676074218750001],[0.477421875,0.8698144531249999],[0.470751953125,0.8698144531249999],[0.04541015625,0.89599609375],[0.05126953125,0.89599609375],[0.05126953125,0.90185546875],[0.04541015625,0.89599609375],[0.05126953125,0.90185546875],[0.04541015625,0.90185546875],[0.18505859375,0.89599609375],[0.19091796875,0.89599609375],[0.19091796875,0.90185546875],[0.18505859375,0.89599609375],[0.19091796875,0.90185546875],[0.18505859375,0.90185546875],[0.58935546875,0.89013671875],[0.59521484375,0.89013671875],[0.59521484375,0.89599609375],[0.58935546875,0.89013671875],[0.59521484375,0.89599609375],[0.58935546875,0.89599609375],[0.15185546875,0.37060546875],[0.15771484375,0.37060546875],[0.15771484375,0.37646484375],[0.15185546875,0.37060546875],[0.15771484375,0.37646484375],[0.15185546875,0.37646484375],[0.29150390625,0.37060546875],[0.29736328125,0.37060546875],[0.29736328125,0.37646484375],[0.29150390625,0.37060546875],[0.29736328125,0.37646484375],[0.29150390625,0.37646484375],[0.43115234375,0.37060546875],[0.43701171875,0.37060546875],[0.43701171875,0.37646484375],[0.43115234375,0.37060546875],[0.43701171875,0.37646484375],[0.43115234375,0.37646484375],[0.18994140625,0.38330078125],[0.19580078125,0.38330078125],[0.19580078125,0.38916015625],[0.18994140625,0.38330078125],[0.19580078125,0.38916015625],[0.18994140625,0.38916015625],[0.32958984375,0.38330078125],[0.33544921875,0.38330078125],[0.33544921875,0.38916015625],[0.32958984375,0.38330078125],[0.33544921875,0.38916015625],[0.32958984375,0.38916015625],[0.43115234375,0.43408203125],[0.43701171875,0.43408203125],[0.43701171875,0.43994140625],[0.43115234375,0.43408203125],[0.43701171875,0.43994140625],[0.43115234375,0.43994140625],[0.15185546875,0.43408203125],[0.15771484375,0.43408203125],[0.15771484375,0.43994140625],[0.15185546875,0.43408203125],[0.15771484375,0.43994140625],[0.15185546875,0.43994140625],[0.29150390625,0.43408203125],[0.29736328125,0.43408203125],[0.29736328125,0.43994140625],[0.29150390625,0.43408203125],[0.29736328125,0.43994140625],[0.29150390625,0.43994140625],[0.39306640625,0.44677734375],[0.39892578125,0.44677734375],[0.39892578125,0.45263671875],[0.39306640625,0.44677734375],[0.39892578125,0.45263671875],[0.39306640625,0.45263671875],[0.26611328125,0.44677734375],[0.27197265625,0.44677734375],[0.27197265625,0.45263671875],[0.26611328125,0.44677734375],[0.27197265625,0.45263671875],[0.26611328125,0.45263671875],[0.16455078125,0.35791015625],[0.17041015625,0.35791015625],[0.17041015625,0.36376953125],[0.16455078125,0.35791015625],[0.17041015625,0.36376953125],[0.16455078125,0.36376953125],[0.77001953125,0.67822265625],[0.77587890625,0.67822265625],[0.77587890625,0.68408203125],[0.77001953125,0.67822265625],[0.77587890625,0.68408203125],[0.77001953125,0.68408203125],[0.70654296875,0.64013671875],[0.71240234375,0.64013671875],[0.71240234375,0.64599609375],[0.70654296875,0.64013671875],[0.71240234375,0.64599609375],[0.70654296875,0.64599609375],[0.30419921875,0.33251953125],[0.31005859375,0.33251953125],[0.31005859375,0.33837890625],[0.30419921875,0.33251953125],[0.31005859375,0.33837890625],[0.30419921875,0.33837890625],[0.35498046875,0.37060546875],[0.36083984375,0.37060546875],[0.36083984375,0.37646484375],[0.35498046875,0.37060546875],[0.36083984375,0.37646484375],[0.35498046875,0.37646484375],[0.69384765625,0.74169921875],[0.69970703125,0.74169921875],[0.69970703125,0.74755859375],[0.69384765625,0.74169921875],[0.69970703125,0.74755859375],[0.69384765625,0.74755859375],[0.32958984375,0.42138671875],[0.33544921875,0.42138671875],[0.33544921875,0.42724609375],[0.32958984375,0.42138671875],[0.33544921875,0.42724609375],[0.32958984375,0.42724609375],[0.44384765625,0.33251953125],[0.44970703125,0.33251953125],[0.44970703125,0.33837890625],[0.44384765625,0.33251953125],[0.44970703125,0.33837890625],[0.44384765625,0.33837890625],[0.16455078125,0.33251953125],[0.17041015625,0.33251953125],[0.17041015625,0.33837890625],[0.16455078125,0.33251953125],[0.17041015625,0.33837890625],[0.16455078125,0.33837890625],[0.30419921875,0.35791015625],[0.31005859375,0.35791015625],[0.31005859375,0.36376953125],[0.30419921875,0.35791015625],[0.31005859375,0.36376953125],[0.30419921875,0.36376953125],[0.69384765625,0.75439453125],[0.69970703125,0.75439453125],[0.69970703125,0.76025390625],[0.69384765625,0.75439453125],[0.69970703125,0.76025390625],[0.69384765625,0.76025390625]]},plan=seed.keep.map(i=>face33(a,i))
 for(let i=0;i<seed.v.length;i+=3){
  let v=seed.v.slice(i,i+3)
  plan.push({v:v.map(q=>q+1e4),xyz:v.map(q=>seed.xyz[q-305]),uv:seed.u.slice(i,i+3)})
 }
 let c=writeMesh(a,plan)
 check35([c.p,c.t,c.q].map(v=>shaFile(new Uint8Array(v.buffer,v.byteOffset,v.byteLength))),["d37debc78110922f12649a814c59f2ebd1153a8e3224535e95c6040b23cb1415","3ff48cac0043617663992f06270fe9394cc50f4fb060440ad93fc04f7bcac596","f7cb612a19264f24ae9cf13b4a9b1f173cfbf7d5eb62c937c91b8f16b242b64a"],'stairs and parapet')
 return c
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
function panels126(A,B){
 let F=planes(B),S=scene32(B),q=groupFaces(A).filter(g=>[7,8].includes(g.first)||g.first>=46&&g.first<=59)
 let links=new Map,paint=[],proof=[],mask=new Set
 assert(q.length===16)
 for(let g of q){
   let f=g.arr[0],candidate=F.filter(h=>dot(f.n,h.n)>.99999&&Math.abs(dot(h.n,sub(f.xyz[0],h.xyz[0]))-.03)<.00001)
   let H={first:g.first,n:0,hit:0,mm:0,pixels:0,area:0,walls:[]}
   assert(g.count===2)
   proof.push(H)
   for(let f of g.arr){
      H.area+=f.area
      for(let i=0;i<15;i++)for(let j=0;j+i<15;j++){
         let u=(i+.31)/15,v=(j+.38)/15,p=mix126(f.xyz,[1-u-v,u,v])
         let hit=S.intersect(p,mul(f.n,-1),.09)
         H.n++
         if(hit.i>=0&&candidate.some(h=>h.f===hit.i)){H.hit++;H.mm=Math.max(H.mm,Math.abs(hit.d-.03)*1000)}
      }
   }
   for(let h of candidate){
      if(!links.has(h))links.set(h,[])
      links.get(h).push({g,H})
   }
 }
 for(let [h,L]of links){
   let tri=h.uv.map(([u,v])=>[u*1024,1024-v*1024,0])
   let [a,b]=limits(tri.flat())
   for(let y=Math.floor(a[1]);y<b[1];y++)for(let x=Math.floor(a[0]);x<b[0];x++){
      let r=factors126(tri,[x+.5,y+.5,0])
      if(!r)continue
      let p=plus(mix126(h.xyz,r),h.n,.03)
      for(let {g,H}of L){
         for(let f of g.arr){
            let s=factors126(f.xyz,p)
            if(!s)continue
            let k=x+y*1024
            if(!mask.has(k)){
               paint.push([k,...mix126(f.uv,s)])
               H.pixels++
               if(!H.walls.includes(h.f))H.walls.push(h.f)
               mask.add(k)
            }
            break
         }
      }
   }
 }
 return {paint,proof}
}
function transfer126(tex,paint,tag){
 let {W,H,c,colors}=tex,trial=colors.slice(),changed=0,minimum=Array(c).fill(255),maximum=Array(c).fill(0)
 assert(W===1024&&H===1024)
 for(let [k,u,v]of paint){
   let edit=false
   for(let i=0;i<c;i++){
      let n=Math.round(sample52(tex,u,v,i))
      if(tag==='Normal'){
         assert(i===2?n===255:n===127||n===128)
         n=i===2?255:128
      }
      if(colors[k*c+i]!==n)edit=true
      minimum[i]=Math.min(minimum[i],n);maximum[i]=Math.max(maximum[i],n)
      trial[k*c+i]=n
   }
   if(edit)changed++
 }
 let after=shaFile(trial)
 return {trial,info:{W,H,c,tag,changed,minimum,maximum,after}}
}
function farW126(get){
 let old=get(2),seed=seed126(old),final=get(2,'',true),plan=wRange126(seed)
 verifyWriter(seed,plan.out,final)
 let cameras=sweep111(16,[0,3,15,32,60,85],68,[0,0,14],396,368)
 function inspect(m){
   let contact=contact11(m)
   return {contact,attach:physical122(m),edges:countEdges120(m),indices:indexedEdges126(m),views:fastViews111(m,cameras,6),uv:overlapReport34(m),entrance:pass126(m)}
 }
 return {plan:plan.proof,original:inspect(old),prior:inspect(seed),trial:inspect(final)}
}
const tags126=['Normal','MaskMap','ControlMask','Emissive','BaseColor']
function testTransfer126(get,texture){
 let {paint,proof}=panels126(get(2),get(2,'',true))
 let tiles=tags126.map(t=>{
   let a=transfer126(texture(t),paint,t),b=texture(t,true)
   assert(a.info.after===shaFile(b.colors),'reprojected backing '+t)
   return a.info
 })
 return {pixels:paint.length,proof,tiles}
}
function splitEast126(m,D){
 let [x,y]=[idx3(m.p,8)[0],idx3(m.p,9)[0]]
 assert(x===y&&Math.abs(x-16.6)<.00001)
 function cut(f,a,b,id){
   let u=f.v.indexOf(a),v=f.v.indexOf(b),point=idx3(m.p,id),r=(x-f.xyz[u][0])/(f.xyz[v][0]-f.xyz[u][0])
   assert(r>.1&&r<.9&&Math.hypot(...sub(plus(f.xyz[u],sub(f.xyz[v],f.xyz[u]),r),point))<1e-7,'cut edge')
   return {v:id,xyz:point,uv:plus(f.uv[u],sub(f.uv[v],f.uv[u]),r)}
 }
 function amend(f,pairs){
    let q=new Map(pairs)
    return Object.fromEntries(['v','xyz','uv'].map(k=>[k,f[k].map((a,i)=>q.has(f.v[i])?q.get(f.v[i])[k]:a)]))
 }
 let q=D[15],r=D[67],a=cut(q,1,2,9),b=cut(r,5,3,8)
 D[15]=amend(q,[[1,a]])
 D[67]=amend(r,[[1,a],[5,b]])
 for(let [i,u,v,id]of [[14,1,2,9],[22,5,3,8]]){
    let old=D[i],p=cut(old,u,v,id)
    D[i]=amend(old,[[u,p]])
    D.push(amend(old,[[v,p]]))
 }
 return {from:[21.6,-5.23,18.6],to:[x,-5.23,18.6],removed_m2:93,split:[14,22],trim:[15,67]}
}
function hiddenEast126(get){
 let m=get(2),w=get(2,'_Win'),S=scene32(m),C=[],all=new Array(w.t.length/3).fill(0)
 for(let a=-85;a<=85;a+=10)for(let b of [-70,-25,-6,0,8,20,39,66,85])C.push({az:a,el:b,w:27,h:25,W:432,H:400,origin:[18.65,-5.28,9.3]})
 for(let a of C){
    let c=camera34(a),b=depth123(m,c).depth,{depth:d,labels}=wId126(w,c)
    for(let i=0;i<b.length;i++)if(labels[i]!==-1&&d[i]>b[i]+.0005)all[labels[i]]++
 }
 let stats=[]
 for(let g of groupFaces(w).filter(g=>[145,170,172].includes(g.first))){
    let min=10,max=0,hits=0,n=0,visible=0
    for(let f of g.arr){
      visible+=all[f.f]
      for(let i=0;i<12;i++)for(let j=0;j<12-i;j++){
        let x=(i+.317)/12,y=(j+.319)/12,p=mix126(f.xyz,[1-x-y,x,y])
        let h=S.intersect(p,f.n,5)
        n++;if(h.i>=0){hits++;min=Math.min(min,h.d);max=Math.max(max,h.d)}
      }
    }
    stats.push({first:g.first,n,hits,min,max,visible})
 }
 return {shots:C.length,stats}
}
function wRange126(m){
 let F=planes(m),O=[],skip=new Set([5,6,76,77,16,83,23,90,36,105,12,41,110,51,52,53,54,119,120,121,122,124]),changed=new Set()
 for(let i=42;i<=49;i++){skip.add(i);skip.add(i+69)}
 let add=(xyz,uv,n,v)=>{
    assert(dot(n,cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0])))>1.e-7)
    assert(Math.abs(ar(uv))>1.e-10)
    O.push({xyz,uv,v})
 }
 let peak=new Map([[49,77],[50,78],[51,79],[52,80]])
 let snap=p=>Math.abs(p[0]+15.7)<.000003?[-15.7,p[1],p[2]]:p
 let modify=(f,xyz,uv,v)=>{changed.add(f.f);add(xyz,uv,f.n,v)}
 for(let g of [196,300])for(let off of [0,2,5]){
   let ids=[g+off,g+off+1,g+off+8,g+off+9],points=new Map
   for(let i of ids){
      let f=F[i]
      skip.add(i)
      for(let j=0;j<3;j++)if(Math.abs(f.xyz[j][0]-8)>.02)points.set(f.v[j],{p:f.xyz[j],u:f.uv[j],v:f.v[j]})
   }
   let P=[...points.values()],norm=F[ids[0]].n
   assert(P.length===4,'dormer')
   let center=P.reduce((a,q)=>plus(a,q.u,.25),[0,0])
   P.sort((a,b)=>Math.atan2(a.u[1]-center[1],a.u[0]-center[0])-Math.atan2(b.u[1]-center[1],b.u[0]-center[0]))
   if(ar(F[ids[0]].uv)<0)P.reverse()
   for(let a of [[0,1,2],[0,2,3]])add(a.map(j=>P[j].p),a.map(j=>P[j].u),norm,a.map(j=>P[j].v))
 }
 let f=F[124],p=f.xyz,U=f.uv,cut=F[19].xyz[1][1],get=(a,b,t)=>plus(a,sub(b,a),t)
 let s=(cut-p[1][1])/(p[2][1]-p[1][1]),r=(cut-p[0][1])/(p[2][1]-p[0][1])
 let b=get(p[1],p[2],s),a=get(p[0],p[2],r)
 let v=get(U[1],U[2],s),u=get(U[0],U[2],r)
 add([p[0],p[1],b],[U[0],U[1],v],f.n,[81,87,99990])
 add([p[0],b,a],[U[0],v,u],f.n,[81,99990,99991])
 for(let f of F){
   if(skip.has(f.f))continue
   if(f.f>=37&&f.f<=40||f.f>=106&&f.f<=109){
      let other=F[f.f<=40?f.f+14:f.f+13],right=F[other.f+(other.f>60?-68:68)]
      const links=f.v.map(i=>peak.get(i)??i)
      let xyz=links.map(i=>idx3(m.p,i)),uv=links.map((i,j)=>{
        if(i===f.v[j])return f.uv[j]
        let q=[other,right].find(k=>k.v.includes(i))
        assert(q,'course joint')
        return q.uv[q.v.indexOf(i)]
      })
      modify(f,xyz,uv,links)
   }else if(f.f>=62&&f.f<=71||f.f>=130&&f.f<=139){
      modify(f,f.xyz.map(x=>x[2]>28.4?[x[0],x[1],28.61]:x),f.uv,f.v)
   }else if(f.xyz.some(y=>snap(y)!==y)){
      modify(f,f.xyz.map(snap),f.uv,f.v)
   }else O.push(face33(m,f))
 }
 let east=splitEast126(m,O),prior=O.length,boxes=[]
 for(let [j,x]of [-7.408,-6.192,6.892,8.108].entries()){
   let z0=28.565,z1=29.15,a=x-.2,b=x+.2,c=3.34,d=4.7
   let X=[[a,c],[b,c],[b,d],[a,d]],row=0
   function quad(i,n,width,height){
     let j0=1e5+j*8
     const V=i.map(k=>[...X[k%4],k>=4?z1:z0])
     const x0=844+28*(j%2),y0=616+96*Math.floor(j/2)+row*18
     let e=[[0,0],[width,0],[width,height],[0,height]].map(([x,y])=>[(x+x0)/1024,(y+y0)/1024])
     for(let seq of [[0,1,2],[0,2,3]])add(seq.map(l=>V[l]),seq.map(l=>e[l]),n,seq.map(l=>j0+i[l]))
     row++
   }
   quad([0,1,5,4],[0,-1,0],4,6)
   quad([1,2,6,5],[1,0,0],13,6)
   quad([2,3,7,6],[0,1,0],4,6)
   quad([3,0,4,7],[-1,0,0],13,6)
   quad([4,5,6,7],[0,0,1],4,13)
   boxes.push([[a,c,z0],[b,d,z1]])
 }
 return {out:O,proof:{east,prior,boxes,skip:[...skip],changed:[...changed],bottom:[b,a]}}
}
function planeW126(g){
 let f=g.arr.slice().sort((a,b)=>b.area-a.area)[0],[p,q,r]=f.xyz,[a,b,c]=f.uv
 let axis=Math.abs(g.arr[0].n[0])>.9?1:0
 let H=(q[axis]-p[axis])*(r[2]-p[2])-(q[2]-p[2])*(r[axis]-p[axis])
 function uv(e){
   let x=e[axis]-p[axis],h=e[2]-p[2],u=(x*(r[2]-p[2])-h*(r[axis]-p[axis]))/H,v=(h*(q[axis]-p[axis])-x*(q[2]-p[2]))/H
   return plus(plus(a,sub(b,a),u),sub(c,a),v)
 }
 let error=Math.max(...g.arr.flatMap(f=>f.xyz.map((p,j)=>Math.hypot(...sub(uv(p),f.uv[j])))))
 return {uv,error,axis}
}
function wCut126(w,t,bodyMiddle){
 let V=groupFaces(w),H=planes(bodyMiddle),D=[],rows=[],borders={},old=0,worst=0,last=1e6
 let low=[310,312,316,318,320,322,324]
 let bars=H.filter(f=>f.n[2]>.9999&&Math.abs(f.xyz[0][2]-20.2)<.0001)
 for(let g of V){
   let j=g.first,Y=g.arr[0].xyz[0][1]
   let attic=j>=240&&j<=266,arc=t!==0&&j<=145&&g.count===25
   let hidden=low.includes(j)||t===2&&[145,170,172].includes(j),slope=t===2&&(j===314||j===326)
   if(!attic&&!arc&&!hidden&&!slope){
      for(let f of g.arr)D.push(face33(w,f))
      continue
   }
   old+=g.count
   let {uv,error,axis}=planeW126(g),f=g.arr[0],normal=f.n
   worst=Math.max(worst,error)
   let [A,B]=limits(g.arr.flatMap(f=>f.xyz.flat())),L=A[axis],R=B[axis],Z=A[2],T=B[2],X=(L+R)/2
   let polygons=[]
   function polygon(P){
      if(P.length<3)return
      let xyz=P.map(([x,z])=>axis?[A[0],x,z]:[x,Y,z]),v=P.map(()=>last++)
      for(let i=1;i+1<P.length;i++){
         let a=xyz[0],b=xyz[i],c=xyz[i+1]
         let turn=dot(normal,cross(sub(b,a),sub(c,a)))
         assert(Math.abs(turn)>1e-7,'cut '+j)
         let idx=turn>0?[0,i,i+1]:[0,i+1,i]
         D.push({xyz:idx.map(k=>xyz[k]),uv:idx.map(k=>uv(xyz[k])),v:idx.map(k=>v[k])})
      }
      polygons.push(P)
   }
   if(arc&&!hidden){
     let C=H.filter(h=>h.xyz.every(([x,y,z])=>x>=L-.001&&x<=R+.001&&z>=4.39&&z<=5.41&&y<-4.885&&y>-5.235)&&Math.abs(h.n[1])<.0001&&h.n[2]<-.01)
     let points=[...new Map(C.flatMap(h=>h.xyz.map(([x,y,z])=>[x.toFixed(4),[x,z]]))).values()].sort((a,b)=>b[0]-a[0])
     assert(points.length===11,'arch count')
     let q=points.map(([x,z])=>[X+(x-X)*(1-.0025/(R-X)),z-.0025])
     polygon([[L+.0025,Z],[R-.0025,Z],...q])
     borders[j]=points
   }
   if(attic){
     let blocks=[]
     for(let f of bars){
       let [a,b]=limits(f.xyz.flat())
       if(a[0]<R&&b[0]>L&&Y>a[1]&&Y<b[1]&&b[0]-a[0]>.85&&b[0]-a[0]<.95&&!blocks.some(d=>Math.abs(d[0]+.002-a[0])<1e-4))blocks.push([a[0]-.002,b[0]+.002])
     }
     assert(blocks.length>=1&&blocks.length<=2,'attic '+j)
     borders[j]=blocks
     for(let [x1,x2]of [[L,X-.007],[X+.007,R]]){
        let pts=[x1,...blocks.flat().filter(u=>u>x1+.002&&u<x2-.002).sort((x,y)=>x-y),x2]
        for(let k=1;k<pts.length;k++){
           let a=pts[k-1],b=pts[k],c=(a+b)/2
           if(b-a<.005)continue
           let h=blocks.some(([s,e])=>s<c&&c<e)?20.202:19.552
           polygon([[a,h],[b,h],[b,T],[a,T]])
        }
     }
   }
   if(slope){
      let h=y=>24.3-Math.abs(y-4.02)*5.7/9.25+.004
      let a=[[L,Z],[R,Z],[R,T],[L,T]],b=[]
      for(let s=0;s<4;s++){
         let q=a[s],r=a[(s+1)%4],u=q[1]-h(q[0]),v=r[1]-h(r[0])
         if(u>=0)b.push(q)
         if(u*v<0)b.push(plus(q,sub(r,q),u/(u-v)))
      }
      polygon(b)
   }
   rows.push({first:j,from:g.count,hidden,polygons})
 }
 return {out:D,proof:{rows,old,worst,borders}}
}
function levels126(get){return switch123(get,sweep111(16,[3,23,52],68,[0,0,14],516,480))}
function certifyMapping126(m){
 let P=val(m.g,'Vertices'),v=baseStrip126(m)
 function audit(box){
    let [u,t,w,h]=box,low=1e5,flat=0
    function uv(p){return [(u+w*(p[0]+13.6)/35.2)/1024,(t+h*(13.27-p[1])/18.5)/1024].map(q=>Math.f16round(Math.fround(q)))}
    for(let e of v.list){
       if(e.wall===0&&Math.abs(e.A[0]-16.6)<.0001)continue
       let s=ar([[4,4.02,0],idx3(P,e.b),idx3(P,e.a)].map(uv))
       low=Math.min(low,s)
       if(s<=0)flat++
    }
    return {box,low,flat}
 }
 let candidate=[931.27,589.06,47.9,24.72]
 assert(chart126.every((x,i)=>i<2?x>=candidate[i]:x+chart126[i-2]<=candidate[i]+candidate[i-2]))
 return {discarded:audit(candidate),trial:audit(chart126)}
}
function measure35(info,get,texture){
 let R={}
 for(let t of [0,1])R['floor'+t]=checkPlate126(get,t)
 for(let t of [0,1,2]){
    R['mark'+t]=markW126(get,t)
    R['win'+t]=window126(get,t)
    R['blind'+t]=blind126(get,t)
 }
 R.range=farW126(get)
 R.east=hiddenEast126(get)
 R.transfer=testTransfer126(get,texture)
 R.levels=levels126(get)
 for(let t of [0,1])R['grid'+t]=grade6(get,t)
 for(let t of tags126)R['chart'+t]=inspectChart126(texture(t,false,true),t)
 return R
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
 let m=oriented33({...input126(records[0],sha,ref),bytes,ref,sha,f})
 assert(m.sourceOpposite||shaFile(new Uint8Array(new Float32Array(m.q).buffer))===expected&&m.t.length===3*ref.triangles,'array '+f)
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


