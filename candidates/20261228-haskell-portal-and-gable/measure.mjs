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
function visibleLoss34(m,cut,spec){
 let active=new Set(cut),drop={faces:planes(m).filter(g=>active.has(g.f))},left={faces:planes(m).filter(g=>!active.has(g.f))},results=[]
 for(let cam of spec){
    let camera=camera34(cam)
    let a=raster34(drop,camera,{front:true}),b=raster34(left,camera,{front:true}),loss=0,area=0,flat=0,worst=0,change={},missing=0
    for(let i=0;i<a.ids.length;i++)if(a.ids[i]>=0){
       area++
       let d=a.depth[i]-b.depth[i];if(d>1.e-5){loss++;let f=a.ids[i];change[f]=(change[f]||0)+1;if(!isFinite(d))missing++;else worst=Math.max(d,worst)}
       else if(Math.abs(d)<.00001)flat++
    }
    results.push({az:cam.az,el:cam.el,cover:area,loss,missing,flat,worst,change})
 }
 return results
}
function contact34(m,mode='both'){
 let e=new Map(),q=planes(m)
 for(let f of q)for(let j=0;j<3;j++){
   let p=f.xyz[j],r=f.xyz[(j+1)%3],a=nd(p,5).join('/'),b=nd(r,5).join('/'),k=a<b?a+'|'+b:b+'|'+a
   if(!e.has(k))e.set(k,[]);e.get(k).push([f.f,p,r,a<b?1:-1])
 }
 return [...e.values()]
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
function planeSet34(m,layer){
 let fs=planes(m),ts=val(m.g,'LayerElementTangent/Tangents'),bs=val(m.g,'LayerElementBinormal/Binormals')
 return fs.map(f=>[f.xyz,f.uv,face33(m,f).nrm,ts&&Array.from(ts.subarray(9*f.f,9*(f.f+1))),bs&&Array.from(bs.subarray(9*f.f,9*(f.f+1)))])
}
function keep34(m,b,removed,start=0){
 let ids=new Set(removed),old=planeSet34(m).filter((_,i)=>!ids.has(i)),next=planeSet34(b).slice(start,start+old.length)
 assert(old.length===next.length&&old.every((g,i)=>JSON.stringify(g)===JSON.stringify(next[i])),'retained array change')
 return old.length
}
function images34(m) {
 let refs=new Set()
 function walk(n){
   for(let s of n.props||[])if(typeof s==='string'&&s.toLowerCase().endsWith('.png')){assert(!s.includes('\\')&&!s.includes('/'),'absolute image');refs.add(s)}
   for(let v of n.nodes||[])walk(v)
 }
 walk(m.doc);return [...refs].sort()
}
function range34(x1,x2,n){return Array.from({length:n},(_,i)=>x1+(x2-x1)*(i+.5)/n)}
function back34(m,w,d=8){
 let s=scene32(m),pts=[],flat=0,no=0,min=Infinity,max=0,dirs=[],snapped=0
 for(let g of planes(w)){
   for(let i=0;i<d;i++)for(let j=0;j<d-i;j++){
      let u=(i+.3333333)/d,v=(j+.3333333)/d,p=rayBlend32(g.xyz,u,v)
      let q=s.intersect(p,mul(g.n,-1),2.1)
      let front=s.intersect(p,g.n,.7)
      if(q.i===-1)no++;else{
        min=Math.min(q.d,min);max=Math.max(q.d,max);pts.push(q.d);if(q.d<.001)flat++
      }
      if(front.i!==-1)snapped++
      dirs.push(q.i<0?null:+q.d.toFixed(6))
   }
 }
 return {data:dirs,summary:{positions:dirs.length,gap_m:quant(pts,[0,.05,.5,.95,1],7),lt1mm:flat,missing:no,forward_70cm:snapped}}
}
function pairedBack34(a,b,wa,wb,degree=8){
 let x=back34(a,wa,degree),y=back34(b,wb,degree)
 let changes=0,diffs=[]
 if(x.data.length===y.data.length)for(let [j,v]of x.data.entries()){let u=y.data[j];if(v!=null&&u!=null&&Math.abs(u-v)>.00001){diffs.push(u-v);changes++}}
 return {original:x.summary,trial:y.summary,changed:changes,delta_m:quant(diffs)}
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
function rle35(d,compress=true){
 assert(d.length>0&&d.length<2e8)
 let fields=[Uint8Array.of(40,181,47,253,160),le32(d.length)],count=0,b=0
 function part(a,e,rle=false){
  for(let i=a;i<e;){
   let n=Math.min(131072,e-i)
   fields.push(le32((n<<3)|(rle?2:0)|(i+n===d.length?1:0)).subarray(0,3),d.subarray(i,i+(rle?1:n)))
   i+=n;count++
  }
 }
 if(compress)for(let i=0;i<d.length;){
    let j=i+1;while(j<d.length&&d[j]===d[i])j++
    if(j-i>22){part(b,i);part(i,j,true);b=j}
    i=j
 }
 part(b,d.length)
 let z=link32(fields),u=zread32(z)
 assert(u.length===d.length&&u.every((v,j)=>v===d[j]),'decode of '+count)
 return z
}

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

function maps35(m,get,start,end){
 let report={}
 for(let tag of ['BaseColor','ControlMask','Emissive','MaskMap','Normal']){
  let t=get(tag),total=0,lo=new Array(t.c).fill(255),hi=new Array(t.c).fill(0),acc=new Array(t.c).fill(0)
  for(let f of planes(m).slice(start,end)){
   let q=f.uv.map(x=>x.map(Math.f16round))
   for(let i=0;i<=12;i++)for(let j=0;j<=12-i;j++){
      let t1=t.sample(...rayBlend32(q,i/12,j/12))
      for(let k=0;k<t.c;k++){lo[k]=Math.min(lo[k],t1[k]);hi[k]=Math.max(hi[k],t1[k]);acc[k]+=t1[k]}total++
   }
  }
  report[tag]={size:[t.W,t.H,t.c],total,min:nd(lo,3),max:nd(hi,3),mean:nd(mul(acc,1/total),3)}
 }
 return report
}
function max37(a,b){let m=0;for(let i=0;i<a.length;i++)m=Math.max(m,Math.abs(a[i]-b[i]));return m}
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
 let remaining=0,rows=new Int32Array(W),best=null,bins=[]
 for(let y=0;y<W;y++){
   let stack=[]
   for(let i=0;i<=W;i++){
    let h=i===W?0:(used[i+W*y]?0:1+rows[i])
    if(h)remaining++;if(i<W)rows[i]=h
    let start=i
    while(stack.length>0&&h<stack[stack.length-1][1]){
       let [x,t]=stack.pop(),a=(i-x)*t
       start=x
       if(!best||best.area<a)best={x,y:y+1-t,w:i-x,h:t,area:a}
       if(t>=64&&i-x>=48)bins.push({x,y:y+1-t,w:i-x,h:t,area:a})
    }
    if(!stack.length||h>stack[stack.length-1][1])stack.push([start,h])
   }
 }
 return {remaining,best,bins,used}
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
function textureProof39(info,mid,old,trial,texture){
 const d=info.operation,fs=planes(old),newFaces=planes(trial),base=info.base,roles=['BaseColor','ControlMask','Emissive','MaskMap','Normal']
 let W=texture('BaseColor').W,r=space38(old,W,10),no_overlap=0,out={},inside=0
 for(let box of d.bins){
   for(let j=box.y;j<box.y+box.h;j++)for(let i=box.x;i<box.x+box.w;i++){
     assert(!r.used[j*W+i],'map occupancy');no_overlap++
   }
 }
 const ids=d.ids
 for(let role of roles){
   let orig=texture(role,false),v=texture(role,true),source=orig
   assert(orig.W===v.W&&orig.H===v.H&&v.W===v.H&&v.W===W&&v.c===orig.c)
   let delta=0,refs=[],target=orig.colors.slice()
   for(let [tag,id] of ids){
     let avg=new Array(source.c).fill(0),count=0,t=fs[id],box=d.bins.find(x=>x.tag===tag)
     for(let i=0;i<=10;i++)for(let j=0;i+j<=10;j++){
         let q=source.sample(...rayBlend32(t.uv,(i+.5)/11.5,(j+.5)/11.5))
         for(let k=0;k<q.length;k++)avg[k]+=q[k]
         count++
     }
     avg=nd(mul(avg,1/count),0)
     let fill=avg
     check35(fill,box.color[role],'palette')
     for(let j=box.y;j<box.y+box.h;j++)for(let i=box.x;i<box.x+box.w;i++)target.set(fill,((v.H-1-j)*v.W+i)*v.c)
     refs.push({tag,id,prior:avg,trial:fill})
   }
   for(let i=0;i<v.colors.length;i++){
       assert(target[i]===v.colors[i],'map outside patch or filter error')
       if(v.colors[i]!==orig.colors[i])delta++
   }
   let tests=0
   for(let i=d.start;i<newFaces.length;i++){
      let f=newFaces[i],tag=d.tags[i-d.start],ref=d.bins.find(x=>x.tag===tag).color[role]
      for(let p of [Math.fround,Math.f16round]){
        let q=f.uv.map(u=>u.map(p))
        for(let j=0;j<=6;j++)for(let k=0;k<=6-j;k++){
           check35(v.sample(...rayBlend32(q,j/6,k/6)),ref,'map sample '+i);tests++
        }
      }
   }
   const change=null
   out[role]={size:[v.W,v.H,v.c],refs,tests,channel_values_changed:delta,change}
 }
 return {allocated_texels:no_overlap,margin_from_old:10,roles:out}
}
function keep41(info,old,assets){
 let detail=[]
 for(let [l,x]of old.entries()){
   let y=assets[l],config=info.edits[l],a=planes(x),b=planes(y),set=new Map(),moved=0,changes=0,original=0,changedUV=0,omitted=[],same=0
   for(let [v,k,to,...base]of config.moves||[]){
      check35(nd(idx3(x.p,v),7),base,'expected control')
      let p=idx3(x.p,v);p[k]=to;set.set(v,p)
   }
   let removed=new Set(l===2?info.operation.removed:[]),affected=new Set(config.affected||[]),ids=new Set(config.ids||[])
   let j=0,areaBefore=0,areaAfter=0
   for(let f of a){
     if(removed.has(f.f)){omitted.push(f.f);continue}
     let g=b[j++]
     let movedNow=max37(f.xyz.flat(),g.xyz.flat())>1e-8
     if(movedNow){assert(affected.has(f.f));moved++;areaBefore+=f.area;areaAfter+=g.area}
     if(l<2){
       assert(f.v.every((v,k)=>v===g.v[k]),'changed topology')
       for(let [k,v] of f.v.entries())check35(g.xyz[k],set.get(v)||f.xyz[k],'vertex')
     }
     if(max37(f.uv.flat(),g.uv.flat())>1e-12){assert(ids.has(f.f));changedUV++}
     if(!movedNow&&!ids.has(f.f)){
       assert(max37(face33(x,f).nrm.flat(),face33(y,g).nrm.flat())<1e-8,'changed normal')
       original++
     }
   }
   assert(omitted.length===removed.size&&moved===affected.size&&changedUV===ids.size)
   let fresh=newTopology39(y,j)
   if(b.length>j)assert(fresh.edges.slice(2).every(z=>z===0)&&fresh.components.filter(t=>l!==2||t.first<j+96).every(t=>t.relative_signed_sum_m3>0),'new shell')
   detail.push({l,original,moved,changedUV,removed:removed.size,added:b.length-j,areaBefore,areaAfter,fresh})
 }
 return detail
}
function axis37(n){
 let k=Math.abs(n[1])>Math.abs(n[0])?1:0
 if(Math.abs(n[2])>Math.abs(n[k]))k=2
 let sign=Math.sign(n[k])
 return {k,sign,project:p=>[p[(k+1)%3],p[(k+2)%3]],scale:Math.abs(n[k])}
}

function intersect37(f,g){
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
function weights37(tri,p){
 let [a,b,c]=tri,det=ar(tri);return [ar([a,p,c])/det,ar([a,b,p])/det]
}
function projectedQA37(old,now){
 let n=old[0].n,{project,scale,sign}=axis37(n)
 let total=0,narea=0,oarea=0,dx=0,du=0,dn=0,test=0,mindot=1,uv_flip=false
 let F=old.map(t=>t.xyz.map(project)),G=now.map(t=>t.xyz.map(project))
 for(let f of F)oarea+=Math.abs(ar(f))*.5
 for(let [j,f]of G.entries()){
    let a=now[j].xyz,d=unit(cross(sub(a[1],a[0]),sub(a[2],a[0])))
    narea+=Math.abs(ar(f))*.5;mindot=Math.min(mindot,dot(d,n))
    if(sign*ar(f)<=1e-10||Math.sign(ar(now[j].uv))!==Math.sign(ar(old[0].uv)))uv_flip=true
 }
 let covered=new Float64Array(F.length),cover=new Float64Array(G.length)
 for(let i=0;i<F.length;i++)for(let j=0;j<G.length;j++){
   let p=intersect37(F[i],G[j]);if(p.length<3)continue
   let s=0;for(let k=1;k+1<p.length;k++)s+=Math.abs(ar([p[0],p[k],p[k+1]]))*.5
   if(s<1.e-14)continue
   total+=s;covered[i]+=s;cover[j]+=s
   for(let x of p){
      let a=weights37(F[i],x),b=weights37(G[j],x)
      let dist=k=>max37(rayBlend32(old[i][k],...a),rayBlend32(now[j][k],...b))
      dx=Math.max(dx,dist('xyz'));du=Math.max(du,dist('uv'));dn=Math.max(dn,dist('nrm'));test++
   }
 }
 let diffs=F.map((f,i)=>Math.abs(Math.abs(ar(f))*.5-covered[i])/scale).concat(G.map((f,i)=>Math.abs(Math.abs(ar(f))*.5-cover[i])/scale))
 return {test,dx,du,dn,mindot,uv_flip,cover:oarea/scale,new_area:narea/scale,err:diffs.reduce((s,r)=>s+r,0),max:Math.max(...diffs)}
}

function shatter43(p,a,b){
 let pos=[],neg=[]
 for(let [j,c]of p.entries()){
   let d=p[(j+1)%p.length],u=ar([a,b,c]),w=ar([a,b,d])
   if(u>=-1e-11)pos.push(c)
   if(u<=1e-11)neg.push(c)
   if(u*w<0&&Math.min(Math.abs(u),Math.abs(w))>1e-11){let h=plus(c,sub(d,c),u/(u-w));pos.push(h);neg.push(h)}
 }
 return [pos,neg]
}

function issue37(flat,u=1){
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
       let v=overlap34(a.q,b.q)/(u*u)
       if(v>1.e-9){totals.intersections++;totals.max_area=Math.max(totals.max_area,v);bad.add(a.i);bad.add(b.i);pairs.push([a.i,b.i])}
   }
 }
 return {totals,bad,pairs}
}

function audit38(m){
 let faces=planes(m).map(g=>({sign:Math.sign(ar(g.uv)),l:0,uv:g.uv.map(p=>p.map(Math.fround))}))
 return {raw:issue37(faces).totals,half:issue37(faces.map(g=>({...g,q:g.uv.map(v=>v.map(Math.f16round))}))).totals}
}
function checkWindows38(before,after,room=true) {
 // Interpolate in both directions at corners inside each triangle and at interior points.
 let data=[],a=planes(before),b=planes(after),shift=0
 for(let [src,dst] of [[before,after],[after,before]]){
   let added=0,missing=0,missedArea=0,mismatch=0,uv_jump=0,n_flip=0,room_change=0,samples=0,xyz=0,uv=0
   let scene=scene32(dst)
   for(let g of planes(src)){
     if(src===after&&g.f>=planes(after).length-(after.appended||0)){added++;continue}
     for(let [x,y] of [[1/3,1/3],[.12,.12],[.76,.12],[.12,.76],[.001,.001],[.998,.001],[.001,.998]]){
       let pos=rayBlend32(g.xyz,x,y),q=rayBlend32(g.uv,x,y),z=scene.closest(pos,g.n,.00008,.99999)
       samples++
       if(z.i<0){missing++;missedArea+=g.area/7;continue}
       xyz=Math.max(xyz,Math.abs(z.d))
       let u=rayBlend32(z.f.uv,z.u,z.v),delta=max37(q,u)
       if(ar(g.uv)*ar(z.f.uv)<0)n_flip++
       uv=Math.max(uv,delta);if(delta>.00121)mismatch++
       if(room&&u.some((v,i)=>Math.floor(v*5)!==Math.floor(q[i]*5)))room_change++
     }
   }
   data.push({samples,added,missing,missedArea,mismatch,n_flip,room_change,xyz,uv})
 }
 return data
}

function checkH41(info,old,assets,win,texture){
 let near=planes(assets[0]),mid=planes(assets[1]),prev=planes(old[2]),far=planes(assets[2])
 let [n,m,f]=assets.map(q=>scene32(q)),before=scene32(old[2]),z=info.operation.start
 let bm=mid.slice(planes(old[1]).length),bf=far.slice(z,z+24),ids=info.sources
 let gap=0
 for(let [j,k]of ids.entries())for(let v of [bf[j],bm[j]]){
    let h=max37(near[k].xyz.flat(),v.xyz.flat())
    assert(h<.00001,'upper profile');gap=Math.max(gap,h)
 }
 let ridge=far.slice(z+24,z+48)
 for(let [j,k]of info.ridge.entries())check35(near[k].xyz,ridge[j].xyz,'edge')
 let oldStrip={probes:0,miss:0,worst:0},eaves={n:0,passes:[0,0,0,0],max_delta:0,avg_delta:0},targets=[n,m,before,f]
 for(let i of info.strip){
    let t=prev[i]
    for(let u=0;u<15;u++)for(let v=0;v+u<15;v++){
       let p=rayBlend32(t.xyz,(u+.33)/15,(v+.33)/15)
       let h=f.intersect(plus(p,t.n,.0002),mul(t.n,-1),.0004,g=>g.f>=z+24&&g.f<z+48&&dot(g.n,t.n)>.99999)
       oldStrip.probes++;if(h.i<0)oldStrip.miss++;else oldStrip.worst=Math.max(oldStrip.worst,Math.abs(.0002-h.d))
    }
 }
 let offsets=[]
 for(let side of [-1,1])for(let y of range34(-20.85,20.85,541))for(let h of range34(14.602,14.738,13)){
    if(side>0&&(Math.abs(y)<5.75||[9,17,21].some(k=>Math.abs(Math.abs(y)-k)<.60)))continue
    let ray=targets.map(s=>s.intersect([side*22,y,h],[-side,0,0],16))
    for(let [j,v]of ray.entries())if(v.i>=0)eaves.passes[j]++
    if(ray[1].i>=0&&ray[3].i>=0)offsets.push(Math.abs(ray[1].d-ray[3].d))
    eaves.n++
 }
 eaves.max_delta=Math.max(...offsets);eaves.avg_delta=offsets.reduce((a,b)=>a+b,0)/offsets.length
 assert(eaves.passes[3]===eaves.n&&oldStrip.miss===0)
 let cross=targets.map(s=>[24.78,24.87,25.06].map(h=>{
   let count=0
   for(let y of range34(-.34,.34,137)){
     let t=s.intersect([11,y,h],[-1,0,0],1.05)
     if(t.i!==-1)count++
   }
   return count
 }))
 let support=[]
 for(let center of [-5.20,5.20]){
   let shots=0,depth=[],oldhits=0
   for(let x of range34(10.205,10.285,31))for(let y of range34(center-.024,center+.024,25)){
      let p=[x,y,14.92],d=[0,0,1],t=f.intersect(p,d,.56,t=>t.f>=z+24&&t.f<z+48),prev=before.intersect(p,d,.7),top=f.intersect([x,y,15.76],[0,0,-1],.7,t=>t.f<z&&t.n[2]>.999)
      if(prev.i>=0)oldhits++
      shots++
      if(t.i>=0&&top.i>=0)depth.push(15.76-top.d-14.92-t.d)
   }
   support.push({center,shots,oldhits,joined:depth.length,penetration_m:quant(depth)})
   assert(shots===depth.length&&Math.min(...depth)>.05)
 }
 let bearing=[]
 for(let [l,pair]of assets.entries()){
   let a=scene32(old[l]),b=targets[l===2?3:l],rings=[],max=0
   for(let j of [-21,-17,-9,-5.1,5.1,9,17,21]){
     let x=Math.abs(j)===5.1?10.365:9.165
     let P=[],Q=[],samples=0
     for(let dx of range34(-.18,.18,23))for(let dy of range34(-.15,.15,21)){
        for(let [scene,at,arr]of [[a,l===2?9.285:x,P],[b,x,Q]]){
          let pa=[at+dx,j+dy,15.15],k=scene.intersect(pa,[0,0,1],.60,u=>u.n[2]<-.99&&u.xyz.every(q=>q[2]>15.47))
          let q=scene.intersect([at+dx,j+dy,15.58],[0,0,-1],.22,u=>u.n[2]>.99)
          if(k.i!==-1&&q.i!==-1)arr.push(15.15+k.d-15.58+q.d)
        }
        samples++
     }
     rings.push({x,y:j,samples,prior_hits:P.length,trial_hits:Q.length,prior:quant(P),trial:quant(Q)})
   }
   let steps=[a,b].map(scene=>{
      let v=[]
      for(let x of range34(11.14,11.73,23))for(let y of range34(-2.33,2.33,71)){
        let t=scene.intersect([x,y,-.1],[0,0,1],.21)
        if(t.i>=0)v.push(t.d-.1)
      }
      return {hits:v.length,ground_m:quant(v)}
   })
   bearing.push({l,rings,steps})
 }
 let sight={samples:0,affected:0,confirmed_N:0,confirmed_M:0,distance_m:[]}
 for(let g of planes(win))for(let i=0;i<18;i++)for(let j=0;j+i<18;j++){
    let p=rayBlend32(g.xyz,(i+1/3)/18,(j+1/3)/18)
    sight.samples++
    let h=f.intersect(p,g.n,.7)
    if(h.i<0)continue
    assert(h.f.f>=z+24&&h.f.f<z+48,'unexpected shade')
    sight.affected++;sight.distance_m.push(h.d)
    if(n.intersect(p,g.n,.7,t=>t.f>=7313&&dot(t.n,g.n)<0).i>=0)sight.confirmed_N++
    if(m.intersect(p,g.n,.7,t=>t.f>=3291&&dot(t.n,g.n)<0).i>=0)sight.confirmed_M++
 }
 sight.distance_m=quant(sight.distance_m)
 return {gap,oldStrip,eaves,cross,support,bearing,sight}
}
function portalQA43(info,old,next,win,trial){
 let d=info.door,m=planes(win),b=planes(trial),src=scene32(win),x=scene32(trial)
 let back=back34(next[2],trial,10).summary
 assert(back.lt1mm===0&&back.missing===0,'window contact')
 let select=d.omit.map(i=>m[i]),keep=0,cover=0,uv=0,lost=0,unexpected=0,samples=0
 let masks=d.portal.list.map((q,l)=>q.ids.map(i=>planes(old[l])[i].xyz.map(p=>p.slice(1))))
 let portal=d.portal.p
 let probe=[0,0],n=0,match=0,removed=0,retained=0
 for(let f of m){
    let chosen=d.omit.includes(f.f)
    let k=chosen?73:7
    for(let i=0;i<k;i++)for(let j=0;i+j<k;j++){
       let u=(i+1/3)/k,v=(j+1/3)/k,p=rayBlend32(f.xyz,u,v),w=rayBlend32(f.uv,u,v)
       let h=x.closest(p,f.n,.00005,.99999)
       samples++
       let inside=chosen&&portal.every((a,j)=>ar([a,portal[(j+1)%portal.length],p.slice(1)])>=0)
       if(h.i<0){
         lost++
         if(!inside)unexpected++
         if(inside)for(let [l,z]of masks.entries()){
           if(z.some(t=>t.every((a,j)=>ar([a,t[(j+1)%3],p.slice(1)])>=-1.e-10)))probe[l]++
         }
       }else{
         if(inside)unexpected++
         keep++;uv=Math.max(uv,max37(w,rayBlend32(h.f.uv,h.u,h.v)))
       }
    }
    if(chosen)removed+=f.area
 }
 for(let g of b.slice(d.start)){
    retained+=g.area
    let f=m[d.src[g.f-d.start]]
    for(let p of g.xyz){
       assert(Math.abs(p[0]-f.xyz[0][0])<1.e-7)
       let q=weights37(f.xyz.map(v=>v.slice(1)),p.slice(1));assert(Math.min(...q,1-q[0]-q[1])>-.000001)
    }
    let p=g.xyz.map(t=>t.slice(1))
    for(let i=0;i<portal.length;i++)p=shatter43(p,portal[i],portal[(i+1)%portal.length])[0]
    assert(Math.abs(clipSigned34(p))<1e-8,'pane on panel')
 }
 for(let f of select){
    let p=f.xyz.map(t=>t.slice(1))
    for(let i=0;i<portal.length;i++)p=shatter43(p,portal[i],portal[(i+1)%portal.length])[0]
    cover+=Math.abs(clipSigned34(p))
 }
 let error=Math.abs(removed-retained-cover),reverse=checkWindows38(trial,win)[0],precision=audit38(trial)
 assert(!unexpected&&error<1e-7&&probe.every(v=>v===lost)&&!reverse.missing&&!reverse.mismatch&&!reverse.room_change&&!reverse.n_flip,'portal check '+[unexpected,error,probe,lost,reverse.missing])
 for(let u of [precision.raw,precision.half])assert(u.small+u.inv+u.intersections===0,'room UV')
 return {samples,keep,lost,unexpected,covered_by_near_mid:probe,old_m2:removed,new_m2:retained,covered_m2:cover,error_m2:error,max_delta_uv:uv,reverse,precision,back}
}
function detail43(info,old,assets){
 let a=old[2],b=assets[2],start=info.operation.start
 let u=planes(a),v=planes(b)
 const before=commonPlanes39(a,.00002,u.length),after=commonPlanes39(b,.00002,start)
 assert(after.added_same+after.added_opposite===0,'new coincidence')
 let texture=overlapReport34(b,start)
 assert(!texture.f16.count&&!texture.f32.count)
 let tile=info.tile.map(t=>{
    let now=t.start<20?start+104+t.start:start+96+t.start-20
    let set=f=>({xyz:f.xyz,uv:f.uv,nrm:f.xyz.map(()=>f.n),n:f.n})
    let r=projectedQA37(t.src.map(i=>set(u[i])),v.slice(now,now+t.count).map(set))
    assert(r.err<1.e-6&&r.dx<1.e-5&&r.mindot>.99999)
    return [t.src.length,t.count,r.err,r.dx,r.mindot]
 })
 let faces=v.concat(info.buried.map(j=>({...u[j],f:v.length+j}))),cameras=[-43,-15,2,17,40,57,74,88].flatMap(el=>Array.from({length:16},(_,j)=>({az:22.5*j,el,w:info.profile.span,origin:info.profile.center,W:354,H:300})))
 let proof=visibleLoss34({faces},info.buried.map(j=>v.length+j),cameras)
 let summary={views:proof.length,samples:proof.reduce((s,p)=>s+p.cover,0),loss:proof.reduce((s,p)=>s+p.loss,0),no_hit:proof.reduce((s,p)=>s+p.missing,0)}
 assert(!summary.loss,'buried faces exposed')
 let contact=info.buried.map(i=>[i,nd(limits(u[i].xyz.flat()).flat(),5)])
 return {before,after,texture,tile,summary,contact}
}
function probe40(map,a,b){
 let change=[],count=0,overall=[]
 for(let f=0;f<a.length;f++){
    let err=[],base=[],test=[]
    for(let i=0;i<=20;i++)for(let j=0;i+j<=20;j++){
      let p=map.sample(...rayBlend32(a[f].uv,i/20,j/20)),q=map.sample(...rayBlend32(b[f].uv,i/20,j/20))
      err.push(...p.map((x,k)=>Math.abs(q[k]-x)));base.push(p.slice(0,3));test.push(q.slice(0,3));count++
    }
    change.push([+((err.reduce((x,y)=>x+y,0)/err.length)).toFixed(3),+Math.max(...err).toFixed(3)])
    overall.push(...err)
 }
 return {count,mae:+(overall.reduce((x,y)=>x+y,0)/overall.length).toFixed(4),max:+Math.max(...overall).toFixed(3),change}
}
function pairs40(A,B,pure=false){
 let sets=[]
 for(let fn of [Math.fround,Math.f16round]){
   let q=B.map(t=>{let pts=t.uv.map(p=>p.map(fn));return [pts,...limits(pts.flat(),2),t.f,Math.sign(ar(pts))]})
   let pairs=[],total=0,max=0
   for(let s of A){
     let p=s.uv.map(t=>t.map(fn)),[lo,hi]=limits(p.flat(),2)
     if(!ar(p))continue
     for(let [u,a,b,j,h]of q){
        if(!h||(pure&&s.f===j)||lo[0]>=b[0]||hi[0]<=a[0]||lo[1]>=b[1]||hi[1]<=a[1])continue
        let v=overlap34(u,p)
        if(v>1e-9){pairs.push([s.f,j,+v.toFixed(10)]);total+=v;max=Math.max(max,v)}
     }
   }
   sets.push({pairs:pairs.length,total,max,sample:pairs.slice(0,3)})
 }
 return sets
}
function part40(m,g){return g.map(i=>planes(m)[i])}
function measure35(info,get,texture){
 let old=[0,1,2].map(l=>get(l)),assets=[0,1,2].map(l=>get(l,'',true))
 let win=get(2,'_Win'),trial=get(2,'_Win',true),middle=get(1,'_Win')
 let audit=keep41(info,old,assets)
 let shape=detail43(info,old,assets),door=portalQA43(info,old,assets,win,trial)
 let targets=checkH41(info,old,assets,trial)
 let config={origin:info.profile.center,w:info.profile.span,W:380,H:328,rings:[5,24,42,68],locals:info.cameras.concat(info.close)}
 let views=views35(config,assets[1],old[2],assets[2],middle,win,trial)
 let maps=textureProof39(info,assets[1],old[2],assets[2],texture)
 let near=planes(assets[0]),mid=planes(assets[1]),A=info.sources.map(i=>near[i]),B=mid.slice(planes(old[1]).length)
 let appearance={},overlap=pairs40(B,mid,true)
 assert(overlap.every(t=>!t.pairs))
 for(let role of ['BaseColor','Normal','MaskMap','ControlMask','Emissive']){
   let change=probe40(texture(role,false,true),A,B);appearance[role]=[change.count,change.mae,change.max]
 }
 return {audit,shape,door,targets,views,maps,appearance,overlap}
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
 console.log(JSON.stringify({key:report.key,sha256:Object.values(report.changed).map(x=>x.sha256),offline:true,blender:'separate',game:'separate'}))
}
start35()
