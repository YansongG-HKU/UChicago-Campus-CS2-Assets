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
// For every pane, locate its existing tinted backing. Slide ONLY vertices
// on the inner reveal from the glass plane to the matching backing. The
// outline, glass plane and sill profile are not moved.
function gaSeat(m,w){
 const index=new Map(),L=groupFaces(w),moves=new Map(),link=[],sn=a=>a.map(v=>Math.round(v*1000)).join(',')
 for(let g of groupFaces(m))if(g.arr.length===2){
    for(let a of g.arr.flatMap(v=>v.xyz))index.set(sn(a),[a,g.first])
 }
 const near=new Map(),p0=new Map
 for(let g of L){
    let n=g.arr[0].n,seen=new Set
    let row={id:g.first,panel:-1,corners:[],found:0}
    for(let v of g.arr.flatMap(f=>f.xyz)){
       let k=sn(v)
       if(seen.has(k))continue
       seen.add(k)
       let [x,id]=index.get(sn(plus(v,n,-.018)))||[]
       if(!x){
          for(let [a,b]of index.values())if(Math.hypot(...sub(a,plus(v,n,-.018)))<.0001){x=a;id=b;break}
       }
       assert(x&&Math.hypot(...sub(x,plus(v,n,-.018)))<.0001&&(!~row.panel||row.panel===id),'backplate '+g.first)
       row.panel=id
       let a={n,k,v,x,used:0}
       row.corners.push(a)
       assert(!p0.has(k),'reveal key '+g.first)
       p0.set(k,a)
    }
    for(let i=0;i<4;i++)for(let j=0;j<i;j++){
        let a=row.corners[i],b=row.corners[j],delta=sub(b.v,a.v)
        if(Math.abs(delta[2])>.0001&&Math.hypot(delta[0],delta[1])>.0001)continue
        let proj=mul(delta,1/dot(delta,delta))
        let [l,h]=limits([...a.v,...b.v])
        let edge={a,b,n,delta,proj}
        for(let u=Math.floor(l[0]-.0001);u<=Math.floor(h[0]+.0001);u++)
          for(let v=Math.floor(l[1]-.0001);v<=Math.floor(h[1]+.0001);v++){
             let k=u*1000+v
             if(!near.has(k))near.set(k,[])
             near.get(k).push(edge)
          }
    }
    link.push(row)
 }
 for(let f of planes(m))for(let i=0;i<3;i++){
    let v=f.v[i]
    if(moves.has(v))continue
    let src=f.xyz[i],c=p0.get(sn(src))
    if(!c){
       // Some reveals are divided across the middle of a pane edge.
       for(let e of near.get(Math.floor(src[0])*1000+Math.floor(src[1]))||[]){
          if(Math.abs(dot(e.n,f.n))>.0002)continue
          let t=dot(sub(src,e.a.v),e.proj)
          if(t<-.0001||t>1.0001||Math.hypot(...sub(src,plus(e.a.v,e.delta,t)))>.00006)continue
          let x=plus(e.a.x,sub(e.b.x,e.a.x),t)
          moves.set(v,x);break
       }
       continue
    }
    if(Math.abs(dot(c.n,f.n))>.0002||Math.hypot(...sub(src,c.v))>.00009)continue
    c.used++;moves.set(v,c.x)
 }
 let missing=[]
 for(let row of link){
   row.found=row.corners.filter(a=>a.used).length
   if(row.found<4)missing.push([row.id,row.found])
 }
 return {moves,link,missing}
}
function classify120(m,t){
 const ids=new Map
 for(let g of groupFaces(m)){
   const [[x,y,z],[X,Y,Z]]=bbox(g),i=g.first,N=g.arr.length,side=x>0?1:-1,rear=side>0?x:X
   const wall=side>0?6.6375:-6.6625,gap=(rear-wall)*side,L=Y-y
   let tag=null
   if(Math.abs(gap-.045)<.0001&&Math.abs(Z-z-.17)<.0001)tag='sill'
   else if(Math.abs(gap-.020)<.0001&&L>23&&Math.abs(Z-z-.20)<.0001)tag='band'
   else if(Math.abs(gap-.0675)<.0001&&N===144&&side===1)tag='roundel'
   else if((t?[4342,4348,10168,10174]:[9446,9452,23312,23318]).includes(i))tag='doorbar'
   else if([t?4264:9356,t?10090:23222].includes(i))tag='arch'
   else if([t?5915:13581,t?5934:13600].includes(i))tag='finial'
   else if([t?6184:13850,t?6279:14018].includes(i))tag='crest'
   else if((t?[6935,6945]:[16343,16353,16359]).includes(i))tag='gates'
   else if((t?[6951,6961]:[16360,16370,16376]).includes(i))tag='omit'
   else if((t?[12517,12527]:[28959,28969,28975]).includes(i))tag='blake'
   if(!tag)continue
   if(tag==='gates'||tag==='omit'||tag==='blake'){
      let cy={gates:-18.10,omit:-7.10,blake:9.196}[tag]
      assert(Math.abs((y+Y)/2-cy)<.0001&&Math.abs((x+X)/2+.0125)<.0001)
   }
   ids.set(i,{tag,side,rear,wall,L,box:[[x,y,z],[X,Y,Z]],g})
 }
 return ids
}
function posed120(p,v){
 let [x,y,z]=p,h=Math.abs(x-v.rear)<.0001
 switch(v.tag){
    case 'blake':return [x-1.2875,y+7.904,z-1.065]
    case 'gates':return [x-1.2875,y+3.05,z-1.39]
    case 'roundel':return [x-.0695,y,z]
    case 'doorbar':return [h?6.3155:x,y,z]
    case 'sill':case 'arch':case 'band':return [h?v.wall-.002*v.side:x,y,z]
    case 'crest':return [x,y,z<29.401?29.145:z]
    case 'finial':return [x,y,z<27.101?26.93:z]
    default:throw Error(v.tag)
 }
}
// Respect the original UV spans when shortening a horizontal diamond course.
// The two school sections meet at Y=3.4. Remove the interior diaphragm.
function split120(q,f,v){
 let A=f.xyz,umin=Math.min(...A.map(p=>p[1])),umax=Math.max(...A.map(p=>p[1]))
 let cap=Math.abs(f.n[1])>.9999,low=v.side===1&&v.box[0][2]<1.06
 if(cap&&v.L>50&&Math.abs(umin-3.4)<.001)return []
 let first=umax<3.41,s=first?-28.6:3.4,e=first?3.4:28.6,slots=[]
 if(!low)slots=[[s,e]]
 else if(first)slots=[[s,-13.805],[-11.395,e]]
 else slots=[[s,13.535],[15.945,e]]
 if(cap&&low){
    let ys=f.n[1]<0?[-28.6,-11.395,15.945]:[-13.805,13.535,28.6]
    return ys.map(y=>({xyz:A.map(p=>{
       let [x,_,z]=posed120(p,v)
       return [x,y,Math.round(z*1000)/1000]
    }),uv:q.uv,section:'band9cap'+y,origin_index:f.f}))
 }
 const out=[]
 for(let [j,[a,b]]of slots.entries()){

    let XYZ=[],UV=[]
    for(let i=0;i<3;i++){
       let [x,y,z]=posed120(A[i],v),newY=y<(s+e)/2?a:b,coord=q.uv[i]
       if(!cap){
         let pair=[[0,1],[1,2],[2,0]].find(([l,r])=>Math.abs(A[l][1]-A[r][1])>1&&Math.abs(A[l][0]-A[r][0])<.00005&&Math.abs(A[l][2]-A[r][2])<.00005)
         assert(pair,'course UV')
         let [c,d]=pair
         coord=plus(coord,sub(q.uv[d],q.uv[c]),(newY-y)/(A[d][1]-A[c][1]))
       }
       XYZ.push([x,newY,Math.round(z*1000)/1000]);UV.push(coord)
    }
    out.push({xyz:XYZ,uv:UV,section:'band'+Math.round(v.box[0][2]*10)+'_'+v.side,origin_index:f.f})
 }
 return out
}
function capReturn120(g,v){
 let E=new Map(),out=[]
 for(let f of g.arr)for(let k=0;k<3;k++){
    let a=k,b=(k+1)%3,I=f.xyz[a].join(','),J=f.xyz[b].join(',')
    if(E.has(J+'|'+I))E.delete(J+'|'+I)
    else E.set(I+'|'+J,{f,a,b})
 }
 assert(E.size===4,'flue collar')
 const vent=v.tag==='vent',move=p=>vent?p:posed120(p,v),length=vent?.032:.007
 let [u,w]=limits(g.arr.flatMap(f=>f.uv.flat()),2)
 let L=[[u[0],u[1]],[w[0],u[1]],[w[0],w[1]],[u[0],w[1]]]
 for(let {f,a,b}of E.values()){
    let p=move(f.xyz[a]),q=move(f.xyz[b])
    let X=[plus(p,f.n,-length),plus(q,f.n,-length),q,p],V=[null,null,f.v[b],f.v[a]]
    assert(vent?Math.abs(f.n[0])>.999:f.n[2]>.999,'cap normal')
    for(let tri of [[0,1,2],[2,3,0]])out.push({xyz:tri.map(k=>X[k]),uv:tri.map(k=>L[k]),v:tri.map(k=>V[k]),section:'rim'+g.first,origin_index:f.f})
 }
 return out
}
function gaBody120(m,t,w,N=m){
 let seat=gaSeat(m,w)
 assert(seat.moves.size>=1048&&!seat.missing.length,'apertures')
 let ids=classify120(m,t),out=[],F=planes(m),G=groupFaces(m),of=[],ops=[],stats={inside:0,ground:0}
 for(let g of G)for(let f of g.arr)of[f.f]=g.first
 for(let [i,v] of ids){
    stats[v.tag]=(stats[v.tag]||0)+1
    if((v.tag==='gates'||v.tag==='blake')&&v.g.arr.length===2)ops.push(...capReturn120(v.g,v))
 }
 stats.connected=seat.moves.size
 let covered=eCovered111(G.filter(g=>!ids.has(g.first)),-1)
 for(let f of F){
    let id=of[f.f],v=ids.get(id)
    if(v?.tag==='omit')continue
    if(!v&&covered(f,id)){stats.inside++;continue}
    const q=face33(m,f)
    q.origin_index=f.f
    if(f.v.some(j=>seat.moves.has(j))){
       assert(!v)
       q.xyz=q.xyz.map((p,j)=>seat.moves.get(f.v[j])||p)
       let [x,y,z]=q.xyz,d=dot(f.n,unit(cross(sub(y,x),sub(z,x))))
       assert(d>.99999,'reveal slope')
       delete q.orig;delete q.nrm
       stats.joined=(stats.joined||0)+1
    }
    if(v?.tag==='band'){
       out.push(...split120(q,f,v));continue
    }
    if(v){
       q.xyz=q.xyz.map(p=>posed120(p,v))
       if(!['blake','gates','roundel'].includes(v.tag)){delete q.orig;delete q.nrm}
    }
    if(q.xyz.some(a=>Math.abs(a[2])<.00005)){
       q.xyz=q.xyz.map(([x,y,z])=>[x,y,Math.abs(z)<.00005?0:z])
       delete q.orig;delete q.nrm;stats.ground++
    }
    out.push(q)
 }
 out.push(...ops);stats.lips=ops.length
 let a=scrub94(out)
 let list=a.out.filter(f=>{
   let [x,y,z]=f.xyz.map(p=>p.map(Math.fround))
   if(Math.hypot(...cross(sub(y,x),sub(z,x)))>1e-10)return true
   assert(f.section==='trim','sliver in source')
   stats.slivers=(stats.slivers||0)+1;return false
 })
 for(let f of list)if(f.section==='trim'&&f.origin_index!=null)f.section='trim'+of[f.origin_index]
 let fix=adjust98(list)
 assert(stats.doorbar===4&&stats.band===8&&stats.crest===2&&stats.finial===2&&stats.arch===2&&stats.blake===(t?2:3)&&stats.gates===stats.blake&&stats.omit===stats.blake,'source identities')
 if(!t)assert(stats.sill===456&&stats.roundel===6)
 // Preserve the two dark panels and two dark flue openings through M.
 // The original N panels stand 30 mm clear. Close their four sides 2 mm into the wall.
 let src=t?groupFaces(N):G
 stats.darkReturns=0
 for(let [id,tag]of [[13938,'vent'],[14106,'vent'],[16359,'gates'],[28975,'blake']]){
    if(!t&&tag!=='vent')continue
    let g=src.find(h=>h.first===id),v={tag}
    assert(g.arr.length===2,'dark inset')
    if(t)for(let f of g.arr)list.push({xyz:tag==='vent'?f.xyz:f.xyz.map(p=>posed120(p,v)),uv:f.uv,section:'rim'+id})
    let J=capReturn120(g,v)
    for(let f of J)if(t)delete f.v
    list.push(...J);stats.darkReturns+=J.length+(t?2:0)
 }
 return {stats,out:list,passes:a.passes,fix}
}
// Original per-pane atlas. Interpolate in local metres, retaining the
// mapping on every surviving piece. Z cuts follow the actual crossbars.
function gaWin120(w,t,omit=[],move=null){
 let G=groupFaces(w),info=[],list=[],hidden=[]
 for(let g of G){
    let id=g.first,fc=g.arr[0],n=fc.n,axis=unit([-n[1],n[0],0]),local=p=>[dot(p,axis),p[2]]
    assert(g.arr.length===2&&Math.abs(n[2])<1e-4)
    let [L,H]=limits(g.arr.flatMap(f=>f.xyz.map(p=>local(p)).flat()),2),[A,B]=limits(g.arr.flatMap(f=>f.uv.flat()),2)
    let uv=([x,y])=>[A[0]+(B[0]-A[0])*(x-L[0])/(H[0]-L[0]),A[1]+(B[1]-A[1])*(y-L[1])/(H[1]-L[1])]
    let error=Math.max(...g.arr.flatMap(f=>f.xyz.map((p,i)=>Math.hypot(...sub(f.uv[i],uv(local(p)))))))
    assert(error<1e-6,'pane map '+id)
    let start=list.length,dx=move?move(g,L,H):0,reasons=[]
    let xyz=([x,z])=>plus(plus([0,0,z],axis,x),n,fc.w+dx)
    let esc=([u,v])=>[(u-n[0]*(fc.w+dx))/axis[0],v],seq=[[L[1],H[1],null]]
    function split(z,w,limit=null){
       let a=[]
       for(let [l,h,p]of seq){
          if(w<=l||z>=h){a.push([l,h,p]);continue}
          if(l<z)a.push([l,z,p])
          if(limit!==null)a.push([Math.max(l,z),Math.min(h,w),limit])
          if(h>w)a.push([w,h,p])
       }
       seq=a
    }
    if(omit.includes(id)){seq=[];hidden.push(id);reasons.push('covered')}
    else if((id>=272&&id<=276||id>=284&&id<=288)&&t<2){
       let center=4.8+12.35/3*((id-(id>=284?284:272))/2+1)-.95
       split(center-.035,center+.035);reasons.push('east return crossbar')
    }else if(id>=506&&id<=522&&t<2){
       let j=((id-506)/2)%3,center=4.15+3.9*j
       split(center-.035,center+.035);reasons.push('west crossbar')
       if(id<512||id>516){
          seq=seq.map(([l,h])=>[l,h,-6.747])
          if(!t){
            if(j===0)split(4.593,4.769,-6.88)
            if(j===1){split(5.372,5.548,-6.88);split(8.611,8.653,-6.8)}
            if(j===2)split(9.473,9.648,-6.88)
          }
          reasons.push('jamb')
       }
    }
    // Clip in metres at the two sides of the finite bay. The west
    // glass uses decreasing Y as local horizontal coordinate.
    let left=L[0],right=H[0]
    if(t===2&&(id>=312&&id<=316||id>=322&&id<=326)){
       assert(axis[1]<-.99999&&Math.abs(xyz([left,1])[0]+6.6765)<.00002)
       let d=.014*(9.511-9.106)/.75-.002
       if(id<=316)left=-(9.106+d)
       else right=-(11.806-d)
       reasons.push('bay return')
    }
    if(!reasons.length){
       for(let f of g.arr)list.push({xyz:f.xyz.map(p=>plus(p,n,dx)),uv:f.uv,section:'pane'+id})
    }else for(let [i,[a,b,p]]of seq.entries()){
       let c=left,d=right
       if(p!==null){
         let bound=esc([p,a])[0]
         if(axis[0]>0)d=Math.min(d,bound)
         else c=Math.max(c,bound)
       }
       assert(a<b&&c<d,'pane clip '+id)
       let Q=[[c,a],[d,a],[d,b],[c,b]],U=Q.map(p=>uv(p).map(Math.fround)),X=Q.map(xyz)
       for(let inds of [[0,1,2],[0,2,3]])list.push({xyz:inds.map(i=>X[i]),uv:inds.map(i=>U[i]),section:'pane'+id+'_'+i})
    }
    info.push({id,start,faces:list.length-start,dx,reason:reasons,affine:error})
 }
 return {list,info,hidden}
}
// Emit convex horizontal sections, preserving outward winding on both wings.
// Index each group independently for the far atlas. Seed IDs reference the original LOD2.
function pieces120(){
 let out=[],stats={},at=0
 function count(tag){stats[tag]=out.length-at;at=out.length}
 function face(X,N,section,seed){
   let q=X.map(p=>p.map(x=>Math.round(x*1e6)/1e6))
   let n=cross(sub(q[1],q[0]),sub(q[2],q[0]))
   assert(Math.abs(dot(n,N))>.000001,'piece normal '+section)
   if(dot(n,N)<0)q.reverse()
   for(let j=2;j<q.length;j++)out.push({xyz:[q[0],q[j-1],q[j]],uv:[[0,0],[1,0],[1,1]],section,seed})
 }
 function polygon(P,z,Z,part,seed,skip=[]){
   let L=P.map(p=>[...p,z]),U=P.map(p=>[...p,Z]),c=mul(P.reduce((a,b)=>add(a,b),[0,0]),1/P.length)
   if(!skip.includes('bottom'))face(L,[0,0,-1],part,seed)
   if(!skip.includes('top'))face(U,[0,0,1],part,seed)
   for(let j=0;j<P.length;j++){
      if(skip.includes(j))continue
      let k=(j+1)%P.length,p=sub(mul(add(P[j],P[k]),.5),c)
      face([L[j],L[k],U[k],U[j]],[...p,0],part,seed)
   }
 }
 function box(x,y,z,X,Y,Z,part,seed,skip=[]){polygon([[x,y],[X,y],[X,Y],[x,Y]],z,Z,part,seed,skip)}
 return {out,stats,count,face,polygon,box}
}
function bay120(east){
 return east?[[6.6375,-14.475],[7.7875,-13.9125],[7.7875,-11.2875],[6.6375,-10.725]]:
             [[-6.6625,9.106],[-7.4125,9.511],[-7.4125,11.401],[-6.6625,11.806]]
}
function gaMove120(g){
 let f=g.arr[0],n=f.n,id=g.first
 if(id>=272&&id<=288||id>=506&&id<=522){
    let isEast=id<300,j=(id-(isEast?272:506))/6|0
    return dot(n,[...bay120(isEast)[j],0])-f.w+.014
 }
 const x=f.xyz[0][0],side=x>0?1:-1,high=Math.abs(x)>6.43&&Math.abs(x+(side<0?.0125:-.0125))<6.52
 const face=side>0?(high?6.6625:6.6375):(high?-6.6875:-6.6625)
 return side*(face-x)+.014
}
// Preserve the depth of both entrance leaves. Replace the two rectangles by
// rings around a seven-point reconstruction using the matching M vertices.
function gaDoors120(frame,face){
 let doors=[]
 for(let [id,cy,l,h,z,seed,body]of [[4172,-12.6,-28.6,3.4,20.3,6,2],[9998,14.74,3.4,28.6,16.8,43,37]]){
    let M=frame(id),all=M.arr.flatMap(f=>f.xyz.map(p=>nd(p,4)))
    let p=[...new Map(all.map(q=>[q.join(','),q])).values()]
    p.sort((a,b)=>a[1]-b[1]||Math.sign(cy-a[1])*(a[2]-b[2]))
    assert(p.length===13&&p[0][2]===.25&&p[6][2]===3.65&&p[12][2]===.25&&p.every(x=>x[0]===6.3175))
    let I=[0,1,3,6,9,11,12].map(i=>p[i]),O=I.map(([x,y,z])=>[6.6375,y,z]),X=[1,0,0]
    let L=[6.6375,l,0],R=[6.6375,h,0],U=[6.6375,l,z],V=[6.6375,h,z]
    function panel(A){face(A,X,'facade',body)}
    panel([L,R,O[6],O[0]])
    panel([L,O[0],O[1]]);panel([L,O[1],U])
    panel([R,O[6],O[5]])
    if(h===3.4){
       const D=[6.6375,3.4,16.8]
       panel([R,O[5],D]);panel([D,O[5],V])
    }else panel([R,O[5],V])
    for(let i=1;i<=2;i++){
       panel([U,O[i],O[i+1]])
       panel([V,O[6-i],O[5-i]])
    }
    panel([U,V,O[3]])
    face(I,X,'leaf'+id,seed)
    for(let j=0;j<I.length;j++){
       let k=(j+1)%I.length,a=I[j],b=I[k]
       // Looking into the opening, +Y at the left jamb, -Z at the lintel.
       face([I[j],O[j],O[k],I[k]],[0,b[2]-a[2],a[1]-b[1]],'return'+id,body)
    }
    let stem=z=>[[6.3175,cy-.06,z],[6.5475,cy,z],[6.3175,cy+.06,z]],a=stem(.25),b=stem(3.05)
    for(let j=0;j<2;j++)face([a[j],a[j+1],b[j+1],b[j]],[1,j?1:-1,0],'bar'+id,seed)
    face(b,[0,0,1],'bar'+id,seed)
    doors.push({id,cy,profile:I})
 }
 return doors
}
function gaPortal120(M,group,face){
 let roof=[]
 for(let [id,cy,seed]of [[4264,-12.6,6],[10090,14.74,43]]){
   let pts=group(id).arr.flatMap(f=>f.xyz.map(p=>nd(p,4))).filter(q=>Math.abs(q[0]-6.6775)<.0001)
   let P=[...new Map(pts.map(p=>[p.join(','),p])).values()]
   P.sort((a,b)=>a[1]-b[1]||Math.sign(cy-a[1])*(a[2]-b[2]))
   assert(P.length===13&&P[0][2]<.16&&P.at(-1)[2]<.16&&P[6][2]>3.82,'portal section '+id)
   let path=P.filter((_,j)=>![2,5,7,10].includes(j)).map(p=>[p[1],p[2]])
   let list=path.map(([y,z],j)=>{
      let [dy,dz]=unit(sub(path[Math.min(j+1,path.length-1)],path[Math.max(0,j-1)]))
      let A=[6.6345,y-.1*dz,z+.1*dy],B=[6.6345,y+.1*dz,z-.1*dy],C=[6.8775,y,z]
      return [A,B,C]
   })
   let name='arch'+id
   for(let j=0;j<list.length-1;j++){
      let L=list[j],R=list[j+1],a=mul(L.reduce(add),1/3)
      for(let [u,v]of [[1,2],[2,0]]){
         let n=sub(mul(add(L[u],L[v]),.5),a)
         face([L[u],L[v],R[v],R[u]],n,name,seed)
      }
   }
   face(list[0],[0,0,-1],name,seed);face(list.at(-1),[0,0,-1],name,seed)
   roof.push({id,cy,path})
 }
 return roof
}
function gaFar120(m,M){
 const {out,stats,face,count,polygon,box}=pieces120(),G=groupFaces(m),pieces=groupFaces(M)
 let frame=i=>pieces.find(g=>g.first===i),body=G.find(q=>q.first===0)
 for(let f of body.arr){
    if([36,121,5,40,98,125,2,37,95,122,3,4,10,96].includes(f.f))continue
    out.push({xyz:f.xyz.map(p=>nd(p,4)),uv:f.uv,section:f.f===7||f.f===8||f.f===44||f.f===45||f.f===100||f.f===101||f.f===129||f.f===130?'pitch':'facade',seed:f.f})
 }
 // The lower portion of the shared end plane is inside both wings.
 // Only the strip above the Blake pitch is exterior at Y=3.4.
 const x=-6.6625,X=6.6375,X0=-.0125,y=3.4
 const A=[x,y,16.8],B=[x,y,20.3],C=[X0,y,27.1],D=[X0,y,22.3]
 const E=[X,y,16.8],F=[X,y,20.3],Q=[x,-28.6,0]
 face([A,B,C,D],[0,1,0],'facade',10)
 face([D,C,F,E],[0,1,0],'facade',10)
 face([Q,B,A],[-1,0,0],'facade',4)
 face([Q,A,[x,y,0]],[-1,0,0],'facade',4)
 count('shell')
 for(let i of [11,19,27,47,55,63,71,79]){
    let g=G.find(q=>q.first===i),[[x,y,z],[X,Y,Z]]=bbox(g).map(q=>nd(q,4)),w=(y+Y)/2
    let a=[x,y,z],b=[X,y,z],c=[x,Y,z],d=[X,Y,z],e=[x,w,Z],f=[X,w,Z],tag='end'+i
    face([a,e,c],[-1,0,0],tag,g.first);face([b,f,d],[1,0,0],tag,g.first+3)
    face([a,b,f,e],[0,-1,1],'slope'+i,i+1);face([c,d,f,e],[0,1,1],'slope'+i,i+2)
 }
 count('gables')
 for(let [j,y,z]of [[0,-15.05,25.31],[1,17.10,20.835]]){
    box(-1.65,y-.475,z,-.95,y+.475,z+1.70,'flue'+j,88,['top','bottom'])
    box(-1.73,y-.55,z+1.65,-.87,y+.55,z+1.83,'cap'+j,92)
 }
 count('stacks')
 for(let [i,j]of [[6184,6194],[6279,6289],[5915,5925],[5934,5944]]){
    for(let k of [i,j]){
       let isBase=k===i,crest=i>=6184
       for(let f of frame(k).arr){
          let xyz=f.xyz.map(p=>nd(p,4)).map(([x,y,z])=>[x,y,isBase&&z<(crest?29.41:27.11)?(crest?29.145:26.93):z])
          if(!crest&&isBase&&f.n[2]>.999)continue
          out.push({xyz,uv:f.uv,section:'finial'+k,seed:88})
       }
    }
 }
 count('crests')
 for(let e of [0,1]){
    let P=bay120(e),a=e?4.8:1.2,b=e?17.15:12.9,k=e?312:185
    polygon(P,a,b,'bay'+k,k,[3,'top','bottom'])
    for(let j=0;j<4;j++){
       let z=a+j*(b-a)/3
       let Q=P.map(([x,y],l)=>[x+(l===0||l===3?0:e?.21:-.21),y+(l<2?-.103:.103)])
       polygon(Q,z-.11,z+.11,'belt'+k+'s'+j,k,[3])
    }
 }
 count('bays')
 let ports=gaPortal120(M,frame,face)
 count('portals')
 let doors=gaDoors120(frame,face)
 count('doors')
 return {out,stats,ports,doors}
}
function charts99(out){
 const faces=planes(surfaces15(out.map(f=>({...f,part:f.section})))),charts=[]
 for(let f of faces){
    let g=charts.find(h=>h.part===f.part&&dot(h.n,f.n)>.9999999&&Math.abs(dot(h.n,f.xyz[0])-h.c)<.00006)
    if(!g){
       let n=f.n,x=Math.abs(n[2])>.9999999?[1,0,0]:unit([-n[1],n[0],0])
       if(Math.abs(dot(x,n))>1e-10)x=unit(sub(x,mul(n,dot(x,n))))
       let y=unit(cross(n,x))
       let priority=n[2]<-.84?.28:n[2]>.98?.72:n[2]>.18?.85:/^(post|turret)/.test(f.part)?.72:/^steps|^porch$|^dormer/.test(f.part)?1.4:1
       if(f.part==='tower')priority=1.22
       if(f.part.startsWith('door'))priority=2.2
       if(f.part.startsWith('post50'))priority=1.7
       if(f.part.startsWith('steps'))priority=1.18
       if(f.part==='plinth')priority=.12
       if(/^leaf/.test(f.part))priority=2.5
       if(/^arch|^bar/.test(f.part))priority=1.32
       if(/^finial/.test(f.part))priority=1.2
       g={x,y,n,c:f.w,part:f.part,priority,f:[],ids:[]}
       charts.push(g)
    }
    g.f.push(f);g.ids.push(f.f)
 }
 for(let g of charts){
   let pts=g.f.flatMap(f=>f.xyz.map(p=>[dot(p,g.x),dot(p,g.y)]))
   let [l,h]=limits(pts.flat(),2)
   g.l=l;g.extent=sub(h,l);g.area=g.f.reduce((p,f)=>p+f.area,0)
   assert(Math.min(...g.extent)>.001,'length '+g.part)
 }
 return charts
}
function fit99(charts,density,size=1024,border=6){
 let items=charts.map((g,i)=>{
    let [w,h]=g.extent.map(d=>Math.max(6,Math.ceil(d*density*g.priority))+border*2)
    return {i,w,h}
 }).sort((a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)||b.w*b.h-a.w*a.h)
 let choices=[[0,0,size,size]]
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
function unwrap99(far,density=15,size=1024,border=6){
 const charts=charts99(far.out),positions=fit99(charts,density,size,border)
 assert(positions,'atlas full')
 let mapped=far.out.map(f=>({...f,uv:null}))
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


function gaBake120(entry,old,far,a,texture,ss=2){
 const O=planes(old),F=planes(far),S=scene32(entry),T=scene32(old),K=a.size,G=new Map(groupFaces(old).map(v=>[v.first,v.arr]))
 const tags=['BaseColor','MaskMap','Normal','Emissive'],near={},prior={},result={},stats={lowAlphaPrior:0,palette:{},direct:0,backup:0,template:0,active:0,edge:0,unused:0,sourceRange:[1,0],parts:{}}
 let linear=Float64Array.from({length:256},(_,i)=>i<=10?i/(255*12.92):((i/255+.055)/1.055)**2.4)
 const encode=x=>x<=.0031308?x*3294.6:255*(1.055*Math.pow(x,1/2.4)-.055)
 for(let tag of tags){
    let c=tag==='MaskMap'||tag==='BaseColor'||tag==='ControlMask'?4:3,v=near[tag]=texture(tag,false,true),p=prior[tag]=texture(tag,false,false)
    assert(v.c===c&&p.c===c&&v.W===4096&&v.H===4096&&p.W===1024&&p.H===1024)
    // Exact byte palette for the two repeated maps, retaining all channels.
    if(tag==='MaskMap'||tag==='Emissive'){
       let dict=new Map,old=v.colors,table=[],ids=new Uint8Array(v.W*v.H)
       for(let i=0,j=0;i<ids.length;i++,j+=c){
          let code=old[j]+256*old[j+1]+65536*old[j+2]+(c===4?16777216*old[j+3]:0)
          let id=dict.get(code)
          if(id===undefined){
             id=dict.size;assert(id<256,'palette capacity')
             dict.set(code,id);for(let k=0;k<c;k++)table.push(old[j+k])
          }
          ids[i]=id
       }
       stats.palette[tag]=dict.size
       // Do not mutate cached input maps.
       near[tag]=v={c,W:v.W,H:v.H,colors:Uint8Array.from(table),ids}
    }
    let im=result[tag]=new Uint8Array(K*K*c)
    if(tag==='BaseColor'){
       im.set([0,0,0,255])
       for(let k=c;k<im.length;k*=2)im.copyWithin(k,0,k)
    }
    if(tag==='Normal'||tag==='MaskMap'){
        im.set(tag==='Normal'?[128,128,255]:[0,0,0,90])
        for(let k=c;k<im.length;k*=2)im.copyWithin(k,0,k)
    }
 }
 function deposit(img,uv,tar,index,gamma){
    let {c,W,H,colors}=img,x=uv[0]*W-.5,y=(1-uv[1])*H-.5,X=Math.floor(x),Y=Math.floor(y),u=x-X,v=y-Y,i0=(X+W)%W,i1=(X+1+W)%W,j0=(Y+H)%H*W,j1=(Y+1+H)%H*W
    let A=(i0+j0)*c,B=(i1+j0)*c,C=(i0+j1)*c,D=(i1+j1)*c
    if(img.ids){let id=img.ids;A=id[i0+j0]*c;B=id[i1+j0]*c;C=id[i0+j1]*c;D=id[i1+j1]*c}
    for(let k=0;k<c;k++){
       let a=colors[A+k],b=colors[B+k],r=colors[C+k],s=colors[D+k]
       if(gamma&&k<3){
         a=linear[a]*colors[A+3];b=linear[b]*colors[B+3]
         r=linear[r]*colors[C+3];s=linear[s]*colors[D+3]
       }
       tar[k+index]+=(1-v)*((1-u)*a+u*b)+v*((1-u)*r+u*s)
    }
 }
 function backup(g,f){
    let id=a.out[f.f].seed
    assert(id!==undefined,'missing template');return O[id]
 }
 for(let g of a.charts){
    let {x,y,w,h}=g.pos,polys=g.f.map(f=>({f:F[f.f],P:F[f.f].uv.map(([u,v])=>[u*K,(1-v)*K]),fallback:backup(g,f)}))
    const n=g.n,dir=mul(n,-1),cache=new Map(),r=stats.parts[g.part]??=[0,0,0]
    let small=/^flue|^cap|^arch|^finial|^belt/.test(g.part),reach=small?.16:g.part==='facade'?.51:.35,depth=small?.31:.56
    for(let y0=y;y0<y+h;y0++)for(let x0=x;x0<x+w;x0++){
       let center=nearest65([x0+.5,y0+.5],polys)
       if(center.d>a.border+.66){stats.unused++;continue}
       let ratio=center.d>.83?1:ss,den=ratio*ratio
       if(ratio===1)stats.edge++;else stats.active++
       let accum=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],N=[0,0,0]
       for(let i=0;i<ratio;i++)for(let j=0;j<ratio;j++){
          let q=ratio===1?center:nearest65([x0+(i+.5)/ratio,y0+(j+.5)/ratio],polys)
          let f=q.q.f,p=rayBlend32(f.xyz,q.u,q.v)
          let origin=plus(p,n,reach),ray=S.intersect(origin,dir,reach+depth,face=>dot(face.n,n)>.52)
          let src,uv,im
          if(ray.i>=0){
             src=ray.f;uv=rayBlend32(src.uv,ray.u,ray.v);im=near
             stats.direct++;r[0]++
             stats.sourceRange[0]=Math.min(stats.sourceRange[0],ray.d-reach);stats.sourceRange[1]=Math.max(stats.sourceRange[1],ray.d-reach)
          }else{
             im=prior;let v=T.intersect(origin,dir,reach+depth,face=>dot(face.n,n)>.52)
             let ok=v.i>=0
             if(ok){
                src=v.f;uv=rayBlend32(src.uv,v.u,v.v)
                ok=sample52(prior.BaseColor,uv[0],uv[1],3)>254.9999
                if(!ok)stats.lowAlphaPrior++
             }
             if(ok){stats.backup++;r[1]++}
             else{src=q.q.fallback;uv=rayBlend32(src.uv,1/3,1/3);stats.template++;r[2]++}
          }
          deposit(im.BaseColor,uv,accum,0,true);deposit(im.MaskMap,uv,accum,4,false)
          deposit(im.Emissive,uv,accum,8,false)
          let nn=[0,0,0];deposit(im.Normal,uv,nn,0,false)
          let code=1e6*f.f+(im===near?0:500000)+src.f
          if(!cache.has(code))cache.set(code,orient67(src,f))
          let e=cache.get(code),dx=nn[0]-128,dy=nn[1]-128
          N[0]+=e[0]*dx+e[1]*dy;N[1]+=e[2]*dx+e[3]*dy;N[2]+=nn[2]-128
       }
       let offset=y0*K+x0,norm=unit(N),col=v=>Math.max(0,Math.min(255,Math.round(v)))
       for(let k=0;k<3;k++){
         result.BaseColor[4*offset+k]=col(encode(accum[k]/(accum[3]||1)))
         result.Emissive[3*offset+k]=col(accum[k+8]/den)
         result.Normal[3*offset+k]=col(128+norm[k]*127)
       }
       result.BaseColor[4*offset+3]=col(accum[3]/den)
       for(let k=0;k<4;k++)result.MaskMap[4*offset+k]=col(accum[k+4]/den)
    }
 }
 assert(stats.direct+stats.backup+stats.template===stats.active*ss*ss+stats.edge)
 return {stats,result}
}

// Independent tests against the delivered coordinates, including the
// façade section and the actual lower edge of the shafts in the export.
function gaProbe120(m,w){
 const S=scene32(m),V=scene32(w),down=[0,0,-1],west=[-1,0,0]
 const stats=A=>A.length?quant(A,[0,.05,.5,.95,1],6):null
 let entrances=[],hoods=[],towers=[],bays=[],seam=[]
 const P=planes(m).flatMap(f=>f.xyz)
 for(let cy of [-12.6,14.74]){
   let jamb=0,open=0,glass=0,bar=0,n=0,blocked=0,deep=0,leaf=[],step=[],lintel=0,roof=0
   for(let i=0;i<53;i++)for(let j=0;j<73;j++){
      let y=cy+2*((i+.331)/53-.5),z=.26+((j+.729)/73)*2.625,p=[7.05,y,z],a=S.intersect(p,west,1),u=V.intersect(p,west,1)
      n++
      if(a.i<0)open++
      else{
         let x=p[0]-a.d
         leaf.push(x)
         if(x<6.32&&x>6.31)deep++
         if(x>6.65&&z>.84&&z<1.06){
             // A vertical jamb bevel reaches the outermost sample on either side.
             // Count it separately only if a single original vertical face spans
             // >2 m, lies wholly outside the 1.90 m clear width and has a vertical plane.
             const [l,h]=limits(a.f.xyz.flat())
             if((l[1]>=cy+.94999||h[1]<=cy-.94999)&&h[2]-l[2]>2&&Math.abs(a.f.n[2])<.0001)jamb++
             else blocked++
         }
      }
      if(u.i>=0&&(a.i<0||u.d<a.d))glass++
      let q=S.intersect([6.3165,y,z],[1,0,0],.004,f=>f.n[0]>.97)
      if(q.i>=0)bar++
   }
   for(let i=0;i<211;i++){
      let y=cy+((i+.459)/211-.5)*2
      let q=S.intersect([6.395,y,.32],down,.095,f=>f.n[2]>.95)
      if(q.i>=0)step.push(.32-q.d)
      let h=S.intersect([6.444,y,2.875],[0,0,1],1.22,f=>f.n[2]<-.18)
      if(h.i>=0)lintel++
      let r=S.intersect([6.96,y,3.7],west,.321)
      if(r.i>=0)roof++
   }
   entrances.push({cy,jamb,open,glass,n,blocked,deep,plane:bar,leaf:stats(leaf),threshold:stats(step),landing:step.length,rays:211,lintel,roof})
 }
 for(let [x,y,z]of [[-1.30,-15.05,25.31],[-1.30,17.1,20.835]]){
   let verts=P.filter(([X,Y,Z])=>Math.abs(Math.abs(X-x)-.35)<.00005&&Math.abs(Math.abs(Y-y)-.475)<.00005&&Z>=z-.25&&Z<=z+1.74)
   let foot=verts.length?Math.min(...verts.map(p=>p[2])):null
   let top=[],surface=[],inside=[],n=0,supported=0,seated=0
   for(let i=0;i<43;i++)for(let j=0;j<53;j++){
      let X=x+((i+.321)/43-.5)*.6996,Y=y+((j+.718)/53-.5)*.9496
      let q=S.intersect([X,Y,z+2.07],down,.32,f=>f.n[2]>.999)
      let h=S.intersect([X,Y,z+1.46],down,1.97,f=>f.n[2]>.3&&f.n[2]<.99)
      if(q.i>=0){top.push(z+2.07-q.d);if(Math.abs(q.d-.24)<.006)seated++}
      if(h.i>=0){
         let h0=z+1.46-h.d;surface.push(h0)
         if(foot!==null){let d=h0-foot;inside.push(d);if(d>=-.000001)supported++}
      }
      n++
   }
   hoods.push({x,y,n,foot,top:stats(top),seated,surface:stats(surface),covered:surface.length,supported,lap:stats(inside)})
 }
 for(let [x,y,r,top,base,z]of [[-6.6875,-12.6,.13,29.95,29.145,29.4],[6.6625,-12.6,.13,29.95,29.145,29.4],[-.0125,-28.6,.14,27.98,26.93,27.1],[-.0125,3.4,.14,27.98,26.93,27.1]]){
    let verts=P.filter(([X,Y,Z])=>Math.abs(Math.hypot(X-x,Y-y)-r)<.0001&&Z>=base-.002&&Z<=z+.003)
    let foot=verts.length?Math.min(...verts.map(p=>p[2])):null
    let n=0,seen=0,supported=0,hit=0,overlap=[],height=[]
    for(let i=0;i<63;i++)for(let j=0;j<63;j++){
       let a=((i+.361)/63-.5)*2*r,b=((j+.724)/63-.5)*2*r
       if(Math.hypot(a,b)>.91*r)continue
       n++
       let R=S.intersect([x+a,y+b,top+.1],down,.56,f=>f.n[2]>.1)
       if(R.i>=0){seen++;height.push(top+.1-R.d)}
       let H=S.intersect([x+a,y+b,z+.11],down,.55,f=>f.n[2]>.24&&f.n[2]<.99)
       if(H.i<0)continue
       hit++
       if(foot!==null){
          let h=z+.11-H.d-foot
          overlap.push(h);if(h>=-.000005)supported++
       }
    }
    towers.push({x,y,foot,n,seen,hit,supported,overlap:stats(overlap),height:stats(height)})
 }
 // Sample two orthogonal projections of the shared end. The lower area
 // is buried by Blake and is excluded from the visible check.
 for(let k of [-1,1]){
    let n=0,ok=0,hit=[]
    for(let i=0;i<61;i++)for(let j=0;j<41;j++){
       let r=(i+.443)/61,x=-.0125+6.65*k*r,z0=22.3-5.5*r,z1=27.1-6.8*r
       let z=z0+.015+(z1-z0-.03)*(j+.224)/41
       let q=S.intersect([x,3.62,z],[0,-1,0],.4,f=>f.n[1]>.99&&Math.abs(f.xyz[0][1]-3.4)<.002)
       n++
       if(q.i>=0){ok++;hit.push(3.62-q.d)}
    }
    seam.push({k,n,ok,plane:stats(hit)})
 }
 for(let east of [false,true]){
    const Q=bay120(east),low=east?4.8:1.2,high=east?17.15:12.9
    for(let j=0;j<3;j++){
       let a=Q[j],b=Q[j+1],t=unit(sub(b,a)),v=[t[1],-t[0],0].map(x=>east?x:-x)
       let seen=0,clear=0,offset=[],n=0,bare=0
       for(let i=0;i<53;i++)for(let k=0;k<99;k++){
          let f=(i+.35)/53,h=(k+.774)/99
          let p=plus([...plus(a,sub(b,a),f),low+(high-low)*h],v,.49),D=mul(v,-1)
          let g=S.intersect(p,D,.87),l=V.intersect(p,D,.87)
          if(g.i>=0){seen++;offset.push(.49-g.d)}
          if(l.i>=0&&(g.i<0||g.d-l.d>.00075))clear++
          if(l.i>=0&&g.i<0)bare++
          n++
       }
       bays.push({east,j,n,seen,clear,bare,offset:stats(offset)})
    }
 }
 return {entrances,hoods,towers,seam,bays}
}
function relay119(w,v,plan){
 let Q=planes(v),groups=new Map(groupFaces(w).map(g=>[g.first,g.arr])),stats={count:0,missing:0,maxUV:0,centres:0,maxCentreUV:0,maxDepth:0}
 for(let a of plan.info){
    if(!a.faces)continue
    let L=groups.get(a.id),axis=L[0].n
    for(let j=a.start;j<a.start+a.faces;j++){
       const q=Q[j]
       for(let k=0;k<4;k++){
         let p=plus(k===3?rayBlend32(q.xyz,1/3,1/3):q.xyz[k],axis,-a.dx)
         let val=k===3?rayBlend32(q.uv,1/3,1/3):q.uv[k],best=Infinity,depth=Infinity
         for(let f of L){
            let [o,r,s]=f.xyz,u=sub(r,o),v=sub(s,o),h=sub(p,o),n=unit(cross(u,v)),d=dot(cross(u,v),n)
            let tx=dot(cross(h,v),n)/d,ty=dot(cross(u,h),n)/d
            if(tx<-.0005||ty<-.0005||tx+ty>1.0005)continue
            let projected=f.uv[0].map((z,i)=>z+tx*(f.uv[1][i]-z)+ty*(f.uv[2][i]-z))
            let error=Math.hypot(...sub(val,projected))
            if(error<best){best=error;depth=Math.abs(dot(h,n))}
         }
         if(!isFinite(best)){stats.missing++;continue}
         if(k===3){stats.centres++;stats.maxCentreUV=Math.max(stats.maxCentreUV,best)}
         else{stats.count++;stats.maxUV=Math.max(stats.maxUV,best)}
         stats.maxDepth=Math.max(stats.maxDepth,depth)
       }
    }
 }
 return stats
}
function back119(m,w,info,limit=.035){
 let F=planes(w),id=[]
 for(let g of info)for(let j=0;j<g.faces;j++)id[g.start+j]=g.id
 let T=scene32(m),backs={}
 for(let f of F)for(let [a,b]of [[.51,.41],[.01,.02],[.05,.94],[.928,.054],[.333,.34]]){
     let p=rayBlend32(f.xyz,a,b),g=T.intersect(p,mul(f.n,-1),Math.max(.25,limit+.001))
     let h=backs[id[f.f]]??={n:0,far:0,flat:0,l:1,h:0,eg:null}
     h.n++;if(g.i<0||g.d>limit){h.far++;h.eg=nd(p,4)}
     if(g.d<.001)h.flat++
     if(g.i>=0){h.l=Math.min(h.l,g.d);h.h=Math.max(h.h,g.d)}
 }
 let counts=Object.values(backs).reduce((s,q)=>[s[0]+q.n,s[1]+q.far,s[2]+q.flat,Math.min(s[3],q.l),Math.max(s[4],q.h)],[0,0,0,1,0])
 return {backs,counts}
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
function markProbe120(m,t){
 const S=scene32(m),r=[]
 const markers=[[-6.7175,-12.6,27.775,0,-1,.4,.75,.03],[6.6925,-12.6,27.775,0,1,.4,.75,.03],[-1.30,-15.05,27.145,2,1,.52,.72,.005],[-1.30,17.10,22.67,2,1,.52,.72,.005]]
 for(let [x,y,z,d,s,w,h,ref]of markers){
    let X=[x,y,z],H=d===0?1:0,V=d===0?2:1,U=[0,0,0];U[d]=s
    let count=0,front=[],T=[],sides=0,skips=0,uv=[]
    for(let i=0;i<17;i++)for(let j=0;j<27;j++){
       let P=X.slice()
       P[H]+=w*((i+.4463)/17-.5)
       P[V]+=h*((j+.6337)/27-.5)
       let a=S.intersect(plus(P,U,.064),mul(U,-1),.124,f=>dot(f.n,U)>.9999)
       let b=S.intersect(plus(P,U,-.0003),mul(U,-1),.059,f=>dot(f.n,U)>.9999)
       if(a.i>=0){front.push(.064-a.d);if(Math.abs(.064-a.d)<.00002){count++;uv.push(rayBlend32(a.f.uv,a.u,a.v))}}
       if(b.i>=0)T.push(b.d+.0003)
    }
    for(let [axis,size]of [[H,w],[V,h]])for(let sign of [-1,1])for(let i=0;i<57;i++){
       let Q=plus(X,U,-ref*((i+.5673)/57)),A=[0,0,0];A[axis]=sign
       let j=axis===H?V:H;Q[j]+=(axis===H?h:w)*.0134
       let l=S.intersect(plus(Q,A,size*.5+.0015),mul(A,-1),.003,f=>dot(f.n,A)>.99)
       if(l.i>=0)sides++;else skips++
    }
    r.push({X,ref,count,side_hits:sides,skips,depth:T.length?quant(T,[0,.5,1],6):null,range:front.length?quant(front,[0,.5,1],6):null,uv:uv.length?limits(uv.flat(),2):null})
 }
 return r
}
function gaProof120(get,t){
 const A=get(t),B=get(t,'',true),W=get(t,'_Win'),V=get(t,'_Win',true),near=t<2
 const w=near?W:get(1,'_Win')
 const plan=near?gaWin120(w,t):gaWin120(w,t,[192,194,196],gaMove120)
 const model=near?gaBody120(A,t,W,get(0)):gaFar120(A,get(1))
 const a=near?model:unwrap99(model,10.6,1024,6)
 let vertex=recheck67(a.out,B),window=recheck67(plan.list,V)
 verifyWriter(A,a.out,B)
 verifyWriter(W,plan.list,V)
 let before=eCheck111(A,W),after=eCheck111(B,V)
 let support=[gaProbe120(A,W),gaProbe120(B,V)]
 let orientation=edge111(B),precision=float94(B),glass=back119(B,V,plan.info)
 let relay=relay119(w,V,plan),counts=glass.counts
 assert(!after.crossings&&!after.glass&&!after.contacts.same_count&&!after.contactsWin.same_count,'intersections '+t)
 assert(Object.values(after.windowUV).every(q=>!q.intersections&&!q.zeros&&!q.inv&&!q.small),'window charts '+t)
 assert(!precision.zero&&!precision.nr&&!precision.uv&&!orientation.length,'precision '+t)
 assert(!counts[1]&&!counts[2]&&counts[0]===V.t.length/3*5,'backs '+t)
 assert(!relay.missing&&relay.count===V.t.length&&relay.maxUV<1.e-6&&relay.maxCentreUV<1.e-6&&relay.maxDepth<.00001,'transfer '+t)
 let h=support[1]
 assert(h.entrances.every(v=>!v.open&&!v.glass&&!v.blocked&&v.plane===v.n&&v.deep>0),'portals '+t)
 assert(h.hoods.every(v=>v.seated===v.n&&v.supported===v.n&&v.lap[0]>.11),'stacks '+t)
 assert(h.towers.every(v=>v.seen>0&&v.hit&&v.supported===v.hit&&v.overlap[0]>.0001),'gable '+t)
 assert(h.bays.every(v=>!v.bare&&v.clear>0),'bays '+t)
 if(!near)assert(h.seam.every(v=>v.ok===v.n),'shared pitch')
 let builds={counts:model.stats,clip:model.passes||[],fix:model.fix||[],arch:model.ports||[],door:model.doors||[],charts:a.charts?.length||0,used:a.used||0}
 let markers=[markProbe120(A,t),markProbe120(B,t)]
 if(near)assert(markers[1].every(v=>v.count===459&&!v.skips&&v.depth&&Math.abs(v.depth[1]-v.ref)<.00002),'dark profiles '+t+' '+JSON.stringify(markers[1]))
 return {markers,vertex,window,before,after,edgeCounts:[A,B].map(countEdges120),support,precision,orientation,glass,counts,relay,builds}
}
function gaStats120(get){
 const A=[0,1,2].map(t=>get(t)),B=A.map((_,t)=>get(t,'',true)),W=A.map((_,t)=>get(t,'_Win')),V=A.map((_,t)=>get(t,'_Win',true))
 let plan=[0,1].map(t=>gaWin120(W[t],t)),far=gaWin120(W[1],2,[192,194,196],gaMove120)
 assert(planes(B[2]).length<=500)
 const dir=round111().map(q=>({...q,w:70,W:486,H:384,origin:[0,0,14]}))
 let effect=[0,1].map(t=>clEffect118(A[t],B[t],W[t],V[t],plan[t],dir))
 let visible=outside111(B[2],V[2],dir)
 let windowIds=far.info.filter(v=>v.faces).map(q=>({id:q.id,start:q.start,segments:Object.entries(visible).filter(([k])=>k>=q.start&&k<q.start+q.faces).map(([k,v])=>[+k,v.seen,v.angles,v.best])}))
 let panes={directions:dir.length,effect,windowIds,omitted:far.hidden,near:plan[0].info,middle:plan[1].info,distant:far.info}
 const seq=(v,u)=>v.flatMap((m,i)=>[m,u[i]])
 let M=seq(A,B),X=seq(W,V),config={origin:[0,0,14],w:73,W:466,H:352,rings:[0,15,36,60]}
 let transitions=exterior111(M,X,['near','near'],config)
 let grid=gridSpec(M),geom={spacing:grid.step,shell:contourStats(M,grid,[[0,2],[1,3],[2,4],[3,5]],[.0157,.0751,.113,.2503,.485,.94,1.2001,1.481,2.28,3.61,4.85,7.911,10.86,12.61,16.65,18.33,20.17,22.65,25.9,27.12,27.81,29.65,29.87])}
 geom.grid=[[.321752,.64196],[.75,.195],[.149,.51],[.119,.923]].map((off,i)=>{
   let G=gridSpec(M,off)
   return {G,source:gridSurvey(A,G,!i),result:gridSurvey(B,G,!i)}
 })
 const angles=sweep111(16,[0,6,17,33,52,74,89],70,[0,0,14],426,354)
 const check=M.map(m=>fastViews111(m,angles,12))
 const oblique=fastViews111(B[2],sweep111(32,[0,1,7,17,35,52,72,80,87],76,[0,0,14],531,416),15)
 return {panes,geom,config,transitions,angles,check,oblique}
}
function gaInk120(get,texture){
 const markers=[[-6.7175,-12.6,27.775,0,-1,.4,.75],[6.6925,-12.6,27.775,0,1,.4,.75],[-1.30,-15.05,27.145,2,1,.52,.72],[-1.30,17.10,22.67,2,1,.52,.72]]
 return [false,true].map(b=>{
    let m=get(2,'',b),img=texture('BaseColor',b,false),S=scene32(m)
    return markers.map(([x,y,z,d,s,w,h])=>{
       let U=[0,0,0],H=d===0?1:0,V=d===0?2:1,L=[],A=[],edge=[]
       U[d]=s
       for(let i=0;i<29;i++)for(let j=0;j<29;j++){
          let p=[x,y,z],u=(i+.732)/29-.5,v=(j+.621)/29-.5
          p[H]+=1.37*w*u;p[V]+=1.37*h*v
          let a=S.intersect(plus(p,U,.060),mul(U,-1),.14,f=>dot(f.n,U)>.999)
          if(a.i<0)continue
          let [r,t]=rayBlend32(a.f.uv,a.u,a.v),q=[0,1,2,3].map(l=>sample52(img,r,t,l)),gray=dot(q,[.2126,.7152,.0722,0]),span=1.37*Math.max(Math.abs(u),Math.abs(v))
          if(span<.36){L.push(gray);A.push(q[3])}
          if(span>.595)edge.push(gray)
       }
       let metric=arr=>arr.length?quant(arr,[0,.1,.5,.9,1],2):null
       return {centre:metric(L),n:L.length,alpha:metric(A),edge:metric(edge),m:edge.length}
    })
 })
}
function measure35(info,get,texture){
 let details=[0,1,2].map(t=>gaProof120(get,t)),survey=gaStats120(get)
 const atlas=unwrap99(gaFar120(get(2),get(1)),10.6,1024,6)
 let maps=verifyMaps(info,gaBake120(get(0,'',true),get(2),get(2,'',true),atlas,texture,3),texture,3)
 let ink=gaInk120(get,texture)
 assert(ink[1].every(q=>q.n===225&&q.centre[2]<40&&q.edge[2]>140&&q.alpha[0]>254),'far contrast')
 return {details,...survey,maps,ink}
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

