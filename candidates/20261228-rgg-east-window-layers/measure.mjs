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
function rayAudit37(old,newM){
 let row=[]
 let sample=[[1/3,1/3],[.12,.12],[.76,.12],[.12,.76]]
 for(let [a,b] of [[1,0],[2,0],[2,1],[0,2]]){
   let x=scene32(old[b]),y=scene32(newM[b]),z=scene32(newM[a])
   let info={from:a,to:b,total:0,unmatched:0,new_unmatched:0,lost_area:0,offset_area:0,invalid_after:0,old_error_area:0,new_error_area:0,max_delta:0,stations:0,missed_source:0,max_source_m:0,max_source_uv:0}
   let uv=(f,t,s)=>rayBlend32(f.uv.map(q=>q.map(Math.fround)),t,s)
   for(let f of planes(old[a]))for(let [r,s]of sample){
       let p=rayBlend32(f.xyz,r,s),u=x.closest(p,f.n,2.1,.97),v=y.closest(p,f.n,2.1,.97),g=z.closest(p,f.n,.00012,.999)
       let w=f.area/4;info.total+=w;info.stations++
       if(g.i<0){info.missed_source+=w;continue}
       info.max_source_m=Math.max(info.max_source_m,Math.abs(g.d))
       let f0=uv(f,r,s),f1=uv(g.f,g.u,g.v)
       info.max_source_uv=Math.max(info.max_source_uv,max37(f0,f1))
       if(u.i<0){info.unmatched+=w;continue}
       if(v.i<0){info.new_unmatched+=w;continue}
       let d0=sub(f0,uv(u.f,u.u,u.v)),d1=sub(f1,uv(v.f,v.u,v.v)),oldBad=max37(d0,[0,0])>.0001,newBad=max37(d1,[0,0])>.0001,e=max37(d0,d1)
       if(oldBad)info.old_error_area+=w
       if(newBad)info.new_error_area+=w
       if(newBad&&!oldBad)info.lost_area+=w
       if(e>.0001)info.offset_area+=w
       if(e>.0001||newBad&&!oldBad)info.invalid_after++
       info.max_delta=Math.max(info.max_delta,e)
   }
   for(let k of Object.keys(info))if(typeof info[k]==='number')info[k]=+info[k].toFixed(10)
   row.push(info)
 }
 return row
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
function verify38(a,b,room=true){
 let layers=[]
 for(let [j,m] of a.entries()){
    let n=b[j]
    let original=audit38(m),trial=audit38(n)
    let probes=m.sha===n.sha?null:checkWindows38(m,n,room)
    layers.push({original,trial,probes})
 }
 return {layers,projections:room?rayAudit37(a,b):null}
}
function distance44(p,m,n,span=.00005){
 let best=Infinity,face=-1,bz=0
 for(let f of planes(m)){
   if(dot(f.n,n)<.99999)continue
   for(let i=0;i<3;i++){
     let a=f.xyz[i],b=f.xyz[(i+1)%3],v=sub(b,a),u=Math.min(1,Math.max(0,dot(sub(p,a),v)/dot(v,v)))
     let d=Math.hypot(...sub(p,plus(a,v,u)))
     if(d<best){best=d;face=f.f;bz=u}
   }
 }
 return {face,bz,distance:best}
}
function missed44(before,after,room){
 let fallback=[]
 for(let [a,b,dir]of [[before,after,1],[after,before,-1]]){
   let dst=scene32(b)
   for(let f of planes(a))for(let [x,y]of [[1/3,1/3],[.12,.12],[.76,.12],[.12,.76],[.001,.001],[.998,.001],[.001,.998]]){
      let p=rayBlend32(f.xyz,x,y),h=dst.closest(p,f.n,.00008,.99999)
      if(h.i>=0)continue
      let {face,bz,distance}=distance44(p,b,f.n),dest=planes(b)[face],pos=rayBlend32(f.uv,x,y)
      assert(dest&&distance<.00002,'open join '+[f.f,distance])
      let best=Infinity,drift=Infinity
      for(let i=0;i<3;i++){
         let w=plus(dest.xyz[i],sub(dest.xyz[(i+1)%3],dest.xyz[i]),bz),d=Math.hypot(...sub(w,p))
         if(d>=best)continue
         best=d;drift=max37(pos,plus(dest.uv[i],sub(dest.uv[(i+1)%3],dest.uv[i]),bz))
      }
      assert(drift<.00121,'boundary drift')
      fallback.push({direction:dir,src:f.f,dst:face,at:nd(p,8),distance,drift})
   }
 }
 return fallback
}
function batch44(before,after,room){
 let result=verify38(before,after,room)
 for(let [i,g]of result.layers.entries()){
    for(let t of [g.trial.raw,g.trial.half])assert(t.small+t.inv+t.intersections===0,'UV data '+i)
    for(let q of g.probes||[])assert(q.room_change===0&&q.n_flip===0&&q.mismatch===0&&q.uv<.00121,'UV or orientation '+i)
    if(g.probes?.some(q=>q.missing>0))g.boundary=missed44(before[i],after[i],room)
    g.surface_m2=[before[i],after[i]].map(m=>planes(m).reduce((a,f)=>a+f.area,0))
 }
 for(let q of result.projections||[])assert(!q.lost_area&&!q.new_unmatched&&!q.missed_source&&!q.invalid_after&&q.max_delta<=.0001,'LOD change '+JSON.stringify(q))
 return result
}
function flat44(m,opt={}){
 let eps=opt.eps||.00002,fs=planes(m),groups={},hits=[],dup=[],sum=0
 for(let f of fs){
   let k=f.n.findIndex(x=>Math.abs(x)>.999997)
   if(k<0)continue
   let x=f.xyz[0][k],bin=Math.floor(x/eps),project=p=>[p[(k+1)%3],p[(k+2)%3]],q=f.xyz.map(project),[a,b]=limits(q.flat(),2)
   for(let j of [-1,0,1])for(let g of groups[k+'/'+(bin+j)]||[]){
      if(Math.abs(g.x-x)>=eps||g.b[0]<=a[0]||g.b[1]<=a[1]||g.a[0]>=b[0]||g.a[1]>=b[1])continue
      let area=overlap34(q,g.q)
      if(area<1e-7)continue
      hits.push([g.f.f,f.f,area,Math.abs(f.n[k]-g.f.n[k])<.5?1:-1,k,x])
      sum+=area
   }
   ;(groups[k+'/'+bin]??=[]).push({x,a,b,q,f})
 }
 let area={}
 for(let [i,j,t,h,k,x]of hits){let key=k+'/'+x.toFixed(3)+'/'+h;let r=area[key]??={count:0,area:0,ids:[]};r.count++;r.area+=t;r.ids.push(i,j)}
 return {hits,sum,area}
}
function rgFilter45(ms){
 let bad=[...Array.from({length:14},(_,i)=>i+618),...Array.from({length:32},(_,i)=>i+1790)],src=planes(ms[2]),removed=new Set(bad)
 let orig=ms[2],m={...orig,faces:src.filter(f=>!removed.has(f.f)).map((f,i)=>({...f,f:i,original:f.f}))}
 return {bad,src,ms:[ms[0],ms[1],m]}
}

function overlap46(old,win,body){
  let {ms:filtered,bad,src}=rgFilter45(old)
  let drop=new Set(bad),coll=flat44(old[2]),totals=[]
  for(let [first,last,wallX]of [[618,631,-13.99],[1790,1821,26.87]]){
    let cancel=0,area=0,cnt=0,keep=0,prior=[0,0],clear=[0,0],align=[0,0],peak=[0,0],source=[[],[]],outer=[],sites=0
    let wscenes=[scene32(old[0]),scene32(old[1])],final=scene32(win[2]),base=scene32(filtered[2])
    for(let k=first;k<=last;k++){
      let f=src[k],h=coll.hits.filter(t=>t[0]===k&&!drop.has(t[1]))
      cancel+=Math.abs(h.reduce((n,a)=>n+a[2],0)-f.area);area+=f.area;cnt+=h.length
      for(let i=0;i<18;i++)for(let j=0;i+j<18;j++){
         let x=(i+1/3)/18,y=(j+1/3)/18,pos=rayBlend32(f.xyz,x,y),p=pos.slice();p[0]=wallX+1.4
         let uv0=rayBlend32(f.uv,x,y),g=base.intersect(p,[-1,0,0],1.42,t=>t.n[0]>.99),z=final.intersect(p,[-1,0,0],1.42,t=>t.n[0]>.99)
         if(g.i<0||z.i<0)continue
         keep++;let gone=rayBlend32(g.f.uv,g.u,g.v),u=rayBlend32(z.f.uv,z.u,z.v)
         outer.push(Math.abs(g.d-z.d));sites++
         for(let l of [0,1]){
           let s=wscenes[l],a=s.intersect(p,[-1,0,0],2.5,t=>t.n[0]>.99)
           if(a.i<0)continue
           let v=rayBlend32(a.f.uv,a.u,a.v),q=s.intersect(p,[-1,0,0],2.5,t=>t.n[0]>.99,a.d+.01)
           if(q.i>=0){
              source[l].push(q.d-a.d)
              if(max37(rayBlend32(q.f.uv,q.u,q.v),uv0)<.0001)prior[l]++
           }
           if(max37(v,gone)<.0001)clear[l]++
           let d=max37(v,u);if(d<.0001)align[l]++;peak[l]=Math.max(peak[l],d)
         }
      }
    }
    totals.push({first,last,wallX,area,cancel,intersections:cnt,keep,prior,clear,align,peak,sites,planes:source.map(q=>quant(q)),max_plane_delta:Math.max(...outer)})
  }
  return totals
}
function equalDepth47(mid,prior,trial,cam,options={}){
 let c=camera34(cam),{W,H}=c,layer=m=>raster34(m,c,{uv:true,front:true,keep:g=>Math.abs(g.xyz[0][0]-cam.origin[0])<.04&&g.n[0]>.9999})
 let {ms,bad}=rgFilter45([null,null,prior]),others=new Set(bad),twin={faces:planes(prior).filter(g=>others.has(g.f))}
 let data=[mid,ms[2],twin,trial].map(layer),probes=0,both=0,roomChange=0,fixed=0,peak=0,after=0,priorMiss=0,trialMiss=0
 let u0=new Uint8Array(W*H),index=(q,i)=>Math.floor(q.U[i]*5)+5*Math.floor(q.V[i]*5)
 for(let i=0;i<W*H;i++){
    let [a,b,d,e]=data;if(d.ids[i]<0)continue
    probes++
    if(b.ids[i]<0||Math.abs(b.depth[i]-d.depth[i])>1e-5)continue
    both++;u0[i]=1
    if(index(b,i)!==index(d,i))roomChange++
    if(a.ids[i]<0){priorMiss++;continue}
    if(e.ids[i]<0){trialMiss++;continue}
    let r=max37([e.U[i],e.V[i]],[a.U[i],a.V[i]])
    peak=Math.max(peak,r)
    if(index(e,i)===index(a,i))fixed++
    if(r>.0001)after++
 }
 let stats={probes,both,roomChange,fixed,peak,after,priorMiss,trialMiss}
 if(!options.output)return stats
 function frame(a,b){
   let pixels=new Uint8Array(W*H*3)
   for(let i=0;i<W*H;i++){
     let j=i%W,k=Math.floor(i/W),s=3*(j+W*(H-k-1)),q=b&&u0[i]?b:a,color=[228,235,237]
     if(q.ids[i]>=0){
       let h=index(q,i),t=.90+.075*Math.sin(q.V[i]*185.3)+.025*Math.cos(q.U[i]*613.6)
       color=[66+(h*53+23)%155,63+(h*113+49)%155,72+(h*37+59)%155].map(v=>Math.round(v*t))
     }
     pixels.set(color,s)
   }
   return {W,H,pixels}
 }
 return {stats,pics:[frame(data[0]),frame(data[1],data[2]),frame(data[1]),frame(data[3])]}
}
function parallel47(m,tol=.004){
 let fs=planes(m),far=[],totals={},by=new Map(),pool={}
 for(let f of fs){
   let k=f.n.findIndex(x=>Math.abs(x)>.999997);if(k<0)continue
   let d=dot(f.n,f.xyz[0]),s=f.n[k]>0?1:-1,h=k+'/'+s+'/',j0=Math.floor(d/tol),q=f.xyz.map(p=>[p[(k+1)%3],p[(k+2)%3]]),[a,b]=limits(q.flat(),2)
   let v={f,k,d,q,a,b}
   for(let j of [j0-1,j0,j0+1])for(let g of pool[h+j]||[]){
     let dz=Math.abs(d-g.d)
     if(dz>=tol||dz<.00002||a[0]>=g.b[0]||a[1]>=g.b[1]||g.a[0]>=b[0]||g.a[1]>=b[1])continue
     let area=overlap34(q,g.q);if(area<1e-10)continue
     let [lo,hi]=d>g.d?[g,v]:[v,g],it=by.get(lo.f.f)
     if(!it){it={id:lo.f.f,area:0,full:lo.f.area,dst:[],gap:dz,src:lo};by.set(lo.f.f,it)}
     it.area+=area;it.dst.push(hi.f.f)
   }
   ;(pool[h+j0]??=[]).push(v)
 }
 for(let r of by.values()){
   let key=r.src.k+'/'+r.src.d.toFixed(4),z=totals[key]??={count:0,first:1e7,last:-1,full:0,partial:0,total:0,covered:0,min:100,max:0}
   z.count++;z.first=Math.min(z.first,r.id);z.last=Math.max(z.last,r.id)
   if(Math.abs(r.full-r.area)<1e-7)z.full++;else z.partial++
   z.total+=r.full;z.covered+=r.area;z.min=Math.min(z.min,r.gap);z.max=Math.max(z.max,r.gap)
 }
 return {totals,by}
}
function shadow49(m,extra=.010){
 let {by,totals}=parallel47(m),faces=planes(m),blocked=new Set(by.keys()),safe=new Set(),mins=[],rest=[]
 let expand=[]
 for(let [i,t]of by){
    let {q,k,d,f}=t.src,r=[]
    for(let p of q)for(let a of [-extra,extra])for(let b of [-extra,extra])r.push([p[0]+a,p[1]+b])
    r.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    let hull=pts=>{let h=[];for(let p of pts){while(h.length>1&&ar([h.at(-2),h.at(-1),p])<=0)h.pop();h.push(p)}return h.slice(0,-1)}
    let h=hull(r).concat(hull(r.reverse())),[lo,hi]=limits(h.flat(),2)
    let cand=[]
    for(let g of faces){
      if(blocked.has(g.f)||dot(g.n,f.n)<.999999||Math.abs(dot(g.xyz[0],f.n)-d-t.gap)>.00001)continue
      let p=g.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
      if([0,1].some(j=>p.every(v=>v[j]<lo[j])||p.every(v=>v[j]>hi[j])))continue
      cand.push(p)
    }
    let left=0
    for(let j=2;j<h.length;j++){
      let tri=[h[0],h[j-1],h[j]]
      left+=Math.abs(ar(tri))*.5-cand.reduce((z,g)=>z+overlap34(tri,g),0)
    }
    if(Math.abs(left)<1.e-7)safe.add(i);else rest.push([i,left])
 }
 return {by,safe,totals,rest}
}
function rg47trim(ms){
 let {by:original,safe,totals}=shadow49(ms[2],.08),by=new Map([...original].filter(([k])=>safe.has(k))),fs=planes(ms[2]),m={...ms[2],faces:fs.filter(g=>!by.has(g.f)).map((f,i)=>({...f,f:i}))}
 assert(original.size===200&&by.size===40&&Object.values(totals).every(t=>t.partial===0))
 return {ms:[ms[0],ms[1],m],by,totals}
}
function cover47(a,ms,mf,mw){
 let {ms:b,by,totals}=rg47trim(a),camera={origin:[0,0,16],w:102,W:352,H:280}
 let results=[],cases=[],src=a[2],left=b[2],layers=[src,left,ms[2]],fc=planes(src)
 let cameras=[-54,-22,-4,3,16,29,47,66,82].flatMap(el=>Array.from({length:24},(_,j)=>({...camera,az:15*j,el})))
 for(let c of cameras){
   let cam=camera34(c),body=raster34(mf,cam,{front:true})
   let focus=[],all=layers.map(m=>raster34(m,cam,{front:true}))
   let [s,k,g]=all,area=0,missing=0,visible=0,pix=0,fg=0,across=0
   for(let j=0;j<s.ids.length;j++){
      if(s.depth[j]<=body.depth[j]+.00075)continue
      pix++;if(by.has(s.ids[j]))fg++
      if(g.depth[j]+.000001<s.depth[j]&&by.has(s.ids[j])){
         visible++;focus.push(j)
         if(g.depth[j]<=body.depth[j]+.00075)missing++
         if(!isFinite(body.depth[j]))across++
      }
   }
   if(visible){
  let ba=raster34(mw,cam,{front:true}),wm=raster34(a[1],cam,{front:true})
  cases.push({az:c.az,el:c.el,visible,missing,across,points:focus.map(i=>({i,j:[i%cam.W,Math.floor(i/cam.W)],face:s.ids[i],mid:wm.depth[i]>ba.depth[i]+.00075,clearance_m:+(s.depth[i]-body.depth[i]).toFixed(7)}))})
 }
   results.push([pix,fg,visible,missing,across])
 }
 let sum=results.reduce((x,y)=>x.map((v,i)=>v+y[i]),[0,0,0,0,0])
 let mid=scene32(a[1]),ext=scene32(ms[2]),old=scene32(src),n=0,coverage=0,match=0,delta=0,hit=[],drift=0,back=[]
 for(let {id:r}of by.values()){
    let f=fc[r]
    for(let i=0;i<16;i++)for(let j=0;i+j<16;j++){
       let p=rayBlend32(f.xyz,(i+.3333)/16,(j+.3333)/16),o=plus(p,f.n,.030),d=mul(f.n,-1),x=old.intersect(o,d,.0295,t=>dot(t.n,f.n)>.9999),y=ext.intersect(o,d,.0295,t=>dot(t.n,f.n)>.9999),z=mid.intersect(o,d,.12,t=>dot(t.n,f.n)>.9999)
       n++
       if(x.i<0||y.i<0)continue
       coverage++;hit.push(.03-y.d)
       let v=rayBlend32(y.f.uv,y.u,y.v)
       delta=Math.max(delta,max37(v,rayBlend32(x.f.uv,x.u,x.v)))
       if(z.i<0)continue
       let e=max37(v,rayBlend32(z.f.uv,z.u,z.v))
       if(e<.0001)match++
       drift=Math.max(e,drift)
       back.push(z.d-y.d)
    }
 }
 return {totals,protected_m:.08,discarded_m2:[...by.values()].reduce((r,g)=>r+g.full,0),count:by.size,probes:n,cover:coverage,middle:match,offset_m:quant(hit),mid_offset_m:quant(back),drift,delta,cameras:cameras.length,frame:camera,sum,cases}
}
function rgAll49(ms){
 let {by,totals}=parallel47(ms[2]),fs=planes(ms[2]),m={...ms[2],faces:fs.filter(g=>!by.has(g.f)).map((f,i)=>({...f,f:i}))}
 assert(by.size===200&&Object.values(totals).every(t=>t.partial===0))
 return {ms:[ms[0],ms[1],m],by,totals}
}
function reject49(a,ms,mf,mw){
 let {ms:b,by,totals}=rgAll49(a),camera={origin:[0,0,16],w:102,W:352,H:280}
 let results=[],cases=[],src=a[2],left=b[2],layers=[src,left,ms[2]],fc=planes(src)
 let cameras=[-54,-22,-4,3,16,29,47,66,82].flatMap(el=>Array.from({length:24},(_,j)=>({...camera,az:15*j,el})))
 for(let c of cameras){
   let cam=camera34(c),body=raster34(mf,cam,{front:true})
   let focus=[],all=layers.map(m=>raster34(m,cam,{front:true}))
   let [s,k,g]=all,area=0,missing=0,visible=0,pix=0,fg=0,across=0
   for(let j=0;j<s.ids.length;j++){
      if(s.depth[j]<=body.depth[j]+.00075)continue
      pix++;if(by.has(s.ids[j]))fg++
      if(g.depth[j]+.000001<s.depth[j]&&by.has(s.ids[j])){
         visible++;focus.push(j)
         if(g.depth[j]<=body.depth[j]+.00075)missing++
         if(!isFinite(body.depth[j]))across++
      }
   }
   if(visible){
  let ba=raster34(mw,cam,{front:true}),wm=raster34(a[1],cam,{front:true})
  cases.push({az:c.az,el:c.el,visible,missing,across,points:focus.map(i=>({i,j:[i%cam.W,Math.floor(i/cam.W)],face:s.ids[i],mid:wm.depth[i]>ba.depth[i]+.00075,clearance_m:+(s.depth[i]-body.depth[i]).toFixed(7)}))})
 }
   results.push([pix,fg,visible,missing,across])
 }
 let sum=results.reduce((x,y)=>x.map((v,i)=>v+y[i]),[0,0,0,0,0])
 let mid=scene32(a[1]),ext=scene32(ms[2]),old=scene32(src),n=0,coverage=0,match=0,delta=0,hit=[],drift=0,back=[]
 for(let {id:r}of by.values()){
    let f=fc[r]
    for(let i=0;i<16;i++)for(let j=0;i+j<16;j++){
       let p=rayBlend32(f.xyz,(i+.3333)/16,(j+.3333)/16),o=plus(p,f.n,.030),d=mul(f.n,-1),x=old.intersect(o,d,.0295,t=>dot(t.n,f.n)>.9999),y=ext.intersect(o,d,.0295,t=>dot(t.n,f.n)>.9999),z=mid.intersect(o,d,.12,t=>dot(t.n,f.n)>.9999)
       n++
       if(x.i<0||y.i<0)continue
       coverage++;hit.push(.03-y.d)
       let v=rayBlend32(y.f.uv,y.u,y.v)
       delta=Math.max(delta,max37(v,rayBlend32(x.f.uv,x.u,x.v)))
       if(z.i<0)continue
       let e=max37(v,rayBlend32(z.f.uv,z.u,z.v))
       if(e<.0001)match++
       drift=Math.max(e,drift)
       back.push(z.d-y.d)
    }
 }
 return {totals,count:by.size,probes:n,cover:coverage,middle:match,offset_m:quant(hit),mid_offset_m:quant(back),drift,delta,cameras:cameras.length,frame:camera,sum,cases}
}
function measure35(info,get,texture){
 let read=(key,t=false)=>[0,1,2].map(l=>get(l,key,t)),orig=read('_Win'),after=read('_Win',true),gra=read('_Gra'),newG=read('_Gra',true)
 let removed=overlap46(orig,after),equivalent=rgFilter45(orig).ms
 for(let x of removed){
   assert(x.sites===171*(x.last+1-x.first)&&x.max_plane_delta<.00001&&x.cancel<.0001&&x.align.every(n=>n===x.sites)&&x.prior.every(n=>n===x.sites),'overlap provenance')
 }
 let physical=[orig,after,gra,newG].map(list=>list.map(m=>{let {hits,sum}=flat44(m);return {pairs:hits.length,area_m2:sum}}))
 assert(physical[0][2].pairs===101&&!physical[1][2].pairs)
 let ties=info.tie.map(cam=>equalDepth47(orig[1],orig[2],after[2],cam))
 let cull=rg47trim(equivalent),kept=batch44(cull.ms,after,true),overlays=batch44(gra,newG,false),oldUV=audit38(orig[2])
 let m=get(1),f=get(2),config={origin:[0,0,16],w:102,W:376,H:296,rings:[4,18,41,65],locals:info.cameras}
 let views=views35(config,m,f,f,after[1],orig[2],after[2])
 let thinning=cover47(equivalent,after,f,m),back=[orig[2],after[2]].map(w=>back34(f,w,7).summary)
 assert(thinning.cover===thinning.probes&&thinning.cover===thinning.middle&&thinning.sum[4]===0&&thinning.sum[3]===0&&thinning.sum[2]===0&&thinning.delta<.0001&&thinning.drift<.0001&&!back[1].missing)
 let rejected=reject49(equivalent,rgAll49(equivalent).ms,f,m)
 let result={rejected,thinning,back,removed,physical,oldUV,kept,overlays,ties,views}
 return result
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
