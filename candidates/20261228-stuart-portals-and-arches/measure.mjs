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
function casts46(info,mid,far){
 const {bins,start}=info.operation,scene=scene32(mid),G=planes(far),maps=[]
 for(let t of bins){
   if(t.tag==="ashlar")continue
   let section=G[start+t.first],p=section.xyz,r=G[start+t.first+1].xyz
   check35(p[0],r[0]);check35(p[2],r[1])
   let n=t.w-2*t.dx,m=t.h-2*t.dy,u=new Float64Array(2*n*m*4),faces=new Set(),missing=0,idx=0,max=0,slim=0
   for(let j=0;j<m;j++)for(let i=0;i<n;i++)for(let a of [.25,.75])for(let b of [.25,.75]){
     let pos=rayBlend32([p[0],p[1],r[2]],(i+a)/n,(j+b)/m),d
     if(t.tag==='gate'){pos[0]=-12;d=[1,0,0]}
     else{
       let c=[...t.center,Math.min(27.295,Math.max(25.805,pos[2]))]
       d=unit([t.center[0]-pos[0],t.center[1]-pos[1],0]);pos=plus(c,d,-1.84)
     }
     let hit=scene.intersect(pos,d,t.tag==='gate'?3:.85,f=>dot(f.n,d)<-.00002)
     if(hit.i<0){missing++;u[idx++]=-1;u[idx++]=-1;continue}
     faces.add(hit.i);max=Math.max(max,hit.d)
     let q=rayBlend32(hit.f.uv,hit.u,hit.v)
     if(q[0]<.25&&q[1]>.75)slim++
     u[idx++]=q[0];u[idx++]=q[1]
   }
   maps.push({t,u,n,m,meter:{samples:idx/2,faces:faces.size,missing,slot_hits:slim,depth:+max.toFixed(5)}})
 }
 return maps
}
function tiles46(info,maps,source,role,c){
 const last=info.operation.bins.at(-1),neutral=role==='Normal'?[128,128,255]:last.color[role]
 assert(neutral.length===c)
 let list=[],pass=0
 for(let {t,u,n,m} of maps){
   let samples=new Uint8Array(n*m*c)
   for(let i=0;i<m*n;i++){
     let values=new Array(c).fill(0)
     for(let j=i*8;j<i*8+8;j+=2){
       let p=u[j]<0||role==='Normal'?neutral:source.sample(u[j],u[j+1])
       assert(p.length===c)
       for(let k=0;k<c;k++)values[k]+=p[k]
     }
     for(let k=0;k<c;k++)samples[i*c+k]=Math.round(values[k]*.25)
   }
   let pixels=new Uint8Array(t.w*t.h*c)
   for(let j=0;j<t.h;j++)for(let i=0;i<t.w;i++){
     let x=Math.min(n-1,Math.max(0,i-t.dx)),y=Math.min(m-1,Math.max(0,j-t.dy))
     for(let k=0;k<c;k++)pixels[(j*t.w+i)*c+k]=samples[(y*n+x)*c+k]
   }
   list.push({...t,pixels})
 }
 let pixels=new Uint8Array(last.w*last.h*c)
 for(let j=0;j<pixels.length;j+=c)pixels.set(neutral,j)
 return list.concat({...last,pixels})
}
function bakeQA46(info,mid,old,trial,texture){
 const refs=casts46(info,mid,trial),channels={},d=info.operation,counts=[]
 assert(refs.every(t=>t.meter.missing===0))
 let occ=space38(old,1024,10),touched=0
 for(let b of d.bins)for(let i=b.x;i<b.x+b.w;i++)for(let j=b.y;j<b.y+b.h;j++){
    let k=i+1024*j
    assert(!occ.used[k]);occ.used[k]=1;touched++
 }
 let points=[0,1,2].flatMap(i=>[0,1,2].map(j=>[i,j]))
 for(let role of ['BaseColor','Normal','MaskMap','ControlMask','Emissive']){
    let a=texture(role,false),b=texture(role,true)
    assert(a.W===1024&&b.W===a.W&&a.H===1024&&a.H===b.H&&a.c===b.c)
    let orig=a.colors.slice(),near=role==='Normal'?null:texture(role,false,true)
    let tiles=tiles46(info,refs,near,role,b.c)
    for(let tile of tiles){
       for(let i=0;i<tile.w;i++)for(let j=0;j<tile.h;j++){
         let k=(tile.x+i+(1023-j-tile.y)*1024)*b.c
         for(let c=0;c<b.c;c++)orig[k+c]=tile.pixels[(j*tile.w+i)*b.c+c]
       }
    }
    let delta=0
    for(let i=0;i<orig.length;i++){
       assert(orig[i]===b.colors[i],'changed outside selected quads or wrong samples')
       if(orig[i]!==a.colors[i])delta++
    }
    let raw=[],quantized=[]
    for(let ref of refs){
       let {t,n,m}=ref,U=planes(trial)[d.start+t.first].uv,V=planes(trial)[d.start+t.first+1].uv
       let q=[U[0],U[1],V[2]]
       check35(U[2],V[1])
       let e=0,p=0,k=0,peak=0,half=0
       let rect=[[t.x+t.dx,t.y+t.dy],[t.x+t.w-t.dx,t.y+t.dy],[t.x+t.dx,t.y+t.h-t.dy]]
       check35(q,rect.map(t=>mul(t,1/1024)),'bake controls')
       let H=q.map(p=>p.map(Math.f16round))
       for(let x=0;x<n;x++)for(let y=0;y<m;y++){
         let s=(x+.5)/n,u=(y+.5)/m
         let p1=rayBlend32(q,s,u),q1=rayBlend32(H,s,u),a=b.sample(...p1),c=b.sample(...q1)
         for(let j=0;j<b.c;j++){let val=Math.abs(a[j]-c[j]);e+=val;peak=Math.max(peak,val);k++}
       }
       quantized.push([k/b.c,+(e/k).toFixed(6),+peak.toFixed(6)])
    }
    channels[role]={changed:delta,size:[a.W,a.H,a.c],decoded_fp16:quantized}
 }
 return {texels:touched,charts:refs.map(q=>q.meter),channels}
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
function joints44(info,old,trial,l){
 let def=info.edits[l],A=planes(old),B=planes(trial),original=0,changed=0,touched=0,pp=new Set(def.affected),ids=new Set(def.ids),mp=new Map(),prior=scene32(old),fresh=scene32(trial)
 for(let [i,k,dest,...base]of def.moves){
    let v=idx3(old.p,i)
    check35(nd(v,7),base,'pinned location');v[k]=dest;mp.set(i,v)
 }
 assert(A.length===B.length)
 for(let f of A){
    let g=B[f.f]
    assert(f.v.every((v,i)=>v===g.v[i]&&max37(mp.get(v)||f.xyz[i],g.xyz[i])<1.e-7),'surface change '+f.f)
    if(max37(f.xyz.flat(),g.xyz.flat())>1.e-7){assert(pp.has(f.f));changed++}
    else original++
    if(max37(f.uv.flat(),g.uv.flat())>0){
       assert(ids.has(f.f)&&ar(f.uv)*ar(g.uv)>0,'jamb UV');touched++
    }
 }
 assert(touched===ids.size&&changed===pp.size)
 let zones=[]
 for(let [a,b]of [[.67,1.12],[5.19,5.64]]){
    let gap=[],pen=[],missing=0
    for(let y of range34(a+.004,b-.004,33))for(let z of range34(2.554,9.246,107)){
      let d=[1,0,0],back=[-1,0,0],h=prior.intersect([-10.316,y,z],d,.1,f=>!pp.has(f.f)),k=fresh.intersect([-10.27,y,z],back,.1,f=>pp.has(f.f)),u=prior.intersect([-10.27,y,z],back,.1,f=>pp.has(f.f))
      if(h.i<0||k.i<0||u.i<0){missing++;continue}
      let wall=-10.316+h.d
      gap.push(wall-(-10.27-u.d));pen.push((-10.27-k.d)-wall)
    }
    zones.push({a,b,missing,samples:gap.length,gap_m:quant(gap),entry_m:quant(pen)})
 }
 let u=def.ids.map(i=>A[i]),v=def.ids.map(i=>B[i])
 let rest=B.filter(f=>!ids.has(f.f)&&f.uv.some(p=>p[0]>=.4985)&&f.uv.some(p=>p[0]<=.5001)&&f.uv.some(p=>p[1]<=.502))
 let external=pairs40(v,rest),own=pairs40(v,v,true)
 assert(external.concat(own).every(t=>!t.pairs))
 return {original,changed,touched,zones,external,own,oldUV:u.map(t=>t.uv),newUV:v.map(t=>t.uv)}
}
function summit44(info,mid,prior,trial,win,trialwin){
 const f=info.operation,a=planes(prior),b=planes(trial),cut=new Set(f.removed)
 let kept=0
 for(let t of a)if(!cut.has(t.f)){
    let g=b[kept++]
    check35(g.xyz,t.xyz,'unchanged position');check35(g.uv,t.uv,'unchanged UV');check35(face33(prior,t).nrm,face33(trial,g).nrm,'unchanged normal')
 }
 assert(kept===f.start)
 let before=commonPlanes39(prior,.00002,a.length),after=commonPlanes39(trial,.00002,kept),topology=newTopology39(trial,kept)
 let overlap=overlapReport34(trial,kept)
 assert(!overlap.f16.count&&!overlap.f32.count)
 assert(after.added_same+after.added_opposite===0&&topology.edges[1]===6&&topology.edges.slice(2).every(v=>v===0)&&topology.components.length===5&&topology.components.every(t=>t.relative_signed_sum_m3>0))
 let shots=[-39,-18,2,16,30,44,60,80].flatMap(el=>Array.from({length:16},(_,i)=>({az:22.5*i,el,origin:info.profile.center,w:info.profile.span,W:448,H:374})))
 let local=[-25,3,17,35,59].flatMap(el=>Array.from({length:16},(_,i)=>({az:i*22.5,el,origin:[-10.83,3.15,.67],w:7.5,W:386,H:276})))
 let proof=visibleLoss34(prior,info.buried,shots.concat(local))
 let hidden={views:proof.length,pixels:proof.reduce((z,t)=>z+t.cover,0),loss:proof.reduce((z,t)=>z+t.loss,0),missing:proof.reduce((z,t)=>z+t.missing,0)}
 let wallDepth=[],wall=scene32(prior)
 for(let i of info.buried){
    let q=a[i];assert(q.n[0]>.999)
    for(let j=0;j<28;j++)for(let k=0;k+j<28;k++){
       let p=rayBlend32(q.xyz,(j+1/3)/28,(k+1/3)/28)
       let h=wall.intersect(p,[-1,0,0],.1,g=>g.f<286)
       assert(h.i>=0);wallDepth.push(h.d)
    }
 }
 hidden.contacts=wallDepth.length;hidden.depth_m=quant(wallDepth)
 let scenes=[mid,prior,trial].map(m=>scene32(m)),ring=[]
 for(let x of [11.405,-10.295])for(let y of [-23.065,29.375]){
    let top=[[],[],[]],entries=[],probes=0,err=[0,0],agree=[0,0],peak=[0,0],valid=0
    for(let i of range34(-1.37,1.37,103))for(let j of range34(-1.37,1.37,101)){
       let p=[x+i,y+j,33],v=scenes.map(s=>s.intersect(p,[0,0,-1],8))
       probes++
       for(let k of [0,1,2])if(v[k].i>=0)top[k].push(33-v[k].d)
       if(v.every(g=>g.i>=0)){
          valid++
          for(let k=0;k<2;k++){
             let d=Math.abs(v[0].d-v[k+1].d);err[k]+=d;peak[k]=Math.max(peak[k],d)
             if(d<.1)agree[k]++
          }
       }
       if(Math.abs(i)>.75||Math.abs(j)>.75)continue
       let lo=scenes[2].intersect([x+i,y+j,25.55],[0,0,1],.35,g=>g.f>=kept),hi=scenes[2].intersect([x+i,y+j,26.0],[0,0,-1],.35,g=>g.f<kept&&g.n[2]>.99)
       if(lo.i>=0&&hi.i>=0)entries.push(26-hi.d-25.55-lo.d)
    }
    ring.push({x,y,probes,valid,extent_m:top.map(t=>quant(t,[0,1])),mean_abs_m:nd(mul(err,1/valid),7),peak_abs_m:nd(peak,7),within10cm:agree,contacts:entries.length,entry_m:quant(entries)})
 }
 let backing=[back34(prior,win,7).summary,back34(trial,trialwin,7).summary]
 return {kept,before,after,overlap,topology,hidden,ring,backing}
}
function gate47(m){
 let a=[],b=[],sc=scene32(m),samples=0
 for(let y of range34(1.156,5.154,116)){
   for(let z of range34(1.114,7.779,75)){
     let h=sc.intersect([-10.37,y,z],[1,0,0],.13,t=>t.f<308&&t.n[0]<-.99)
     assert(h.i>=0,'wall behind gate')
     a.push(h.d-0.075)
   }
   for(let x of range34(-10.32092,-10.29305,34)){
     let h=sc.intersect([x,y,1.14],[0,0,-1],.08,t=>t.f<308&&t.n[2]>.99)
     assert(h.i>=0,'landing under gate')
     b.push(1.14-h.d-1.112)
   }
 }
 return {contacts:[a.length,b.length],rear_wall_offset_m:quant(a),landing_entry_m:quant(b)}
}
function measure35(info,get,texture){
 let joints=[]
 for(let l of [0,1])joints.push(joints44(info,get(l),get(l,'',true),l))
 let tint={}
 for(let role of ['BaseColor','Normal','MaskMap','ControlMask','Emissive']){
   let q=texture(role,false,true)
   tint[role]=joints.map(t=>{
     let a=t.oldUV.map(uv=>({uv})),b=t.newUV.map(uv=>({uv}))
     return probe40(q,a,b)
   })
 }
 let old=get(2),trial=get(2,'',true),mid=get(1,'',true),win=[0,1,2].map(l=>get(l,'_Win')),newW=[0,1,2].map(l=>get(l,'_Win',true))
 let summit=summit44(info,mid,old,trial,win[2],newW[2])
 assert(summit.hidden.loss===0&&summit.hidden.depth_m[0]>.04&&summit.ring.every(t=>t.contacts&&t.entry_m[0]>.005)&&!summit.backing[1].missing)
 let windows=batch44(win,newW,true)
 let config={origin:info.profile.center,w:info.profile.span,W:407,H:340,rings:[7,22,41,65],locals:info.cameras.concat(info.close)}
 let views=views35(config,mid,old,trial,newW[1],win[2],newW[2])
 let maps=bakeQA46(info,mid,old,trial,texture)
 return {joints,tint,summit,windows,views,maps,gate:gate47(trial)}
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
