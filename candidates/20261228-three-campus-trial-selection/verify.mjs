// Rebuild the selection and verify every compressed patch in the three draft snapshots.
import {readFileSync, readdirSync, lstatSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
const args=process.argv.slice(2)
if(![3,4].includes(args.length))throw Error('node verify.mjs CHICAGO COLUMBIA PENN [ASSEMBLED_MODELS]')
const here=f=>readFileSync(new URL('./'+f,import.meta.url),'utf8').replaceAll('\r\n','\n')
const plan=JSON.parse(here('inputs.json')), source=(i,p)=>JSON.parse(readFileSync(join(args[i],p),'utf8'))
const digest=b=>createHash('sha256').update(b).digest('hex')
const check=(ok,k)=>{if(!ok)throw Error(k)}
function select(plan,read,base){
 const check=(v,s)=>{if(!v)throw Error(s)},keys=o=>Object.keys(o).sort(),sha=s=>/^[0-9a-f]{64}$/.test(s),r=x=>+x.toFixed(6)
 const parse=f=>{
   let raw=base(f+'.csv').trimEnd()
   check(!raw.includes('"'),'unexpected quoting '+f)
   let [h,...rows]=raw.split(/\r?\n/),cols=h.split(',')
   return rows.map(line=>{let p=line.split(',');check(p.length===cols.length,f+' columns');return Object.fromEntries(cols.map((k,i)=>[k,p[i]]))})
 }
 let assets=parse('assets'),files=parse('members'),meshes=parse('meshes'),input={},members=[],selection=[],fbx=[],deltas=[]
 for(let v of files){
   let b=input[v.asset]??={}
   check(!b[v.file]&&sha(v.sha256)&&!/[\\/]/.test(v.file),'member '+v.file)
   b[v.file]=v.sha256
 }
 check(assets.length===153&&files.length===2671&&meshes.length===987,'input counts')
 for(let v of assets){
   let k=v.asset,n=k.split('/')[1],i=['Chicago','Columbia','Penn'].indexOf(k.split('/')[0]),t=plan.targets[k],U=input[k],F={...U},e,m
   let zip=+v.zip_bytes,digest=v.zip_sha256,unpack=+v.unpacked_bytes,method='complete archive',stage='candidates/'+v.stage,edited=0,maps=0
   check(i>=0&&U['settings.json']&&/^[A-Za-z0-9_/-]+$/.test(k),'source '+k)
   if(t){
     stage=t.dir
     check(i===t.i&&stage.startsWith('candidates/')&&!stage.includes('..'),'stage '+k)
     m=read(i,stage+'/patches/manifest.json').assets[k]
     check(m&&!m.removed?.length&&keys(U).join('|')===keys(m.original).join('|')&&keys(U).join('|')===keys(m.final).join('|'),'members '+k)
     e=read(i,stage+'/'+t.evidence)
     const a=e.size
     zip=t.archive?.[0]??a.trial_zip_bytes??a.trial_zip_bytes_estimate??a.estimated_trial_zip_bytes
     digest=t.archive?.[1]??a.trial_zip_sha256??''
     method=digest?'trial archive':'deflate estimate'
     unpack=a.trial_directory_bytes??a.new_uncompressed_package_bytes
     for(let f of keys(U)){
        check(U[f]===m.original[f]&&sha(m.final[f]),'parent '+k+'/'+f)
        let p=m.patches[f]
        if(!p){check(m.final[f]===U[f],f);continue}
        F[f]=m.final[f]
        check(F[f]!==U[f]&&p.bytes>0&&p.delta_bytes>0&&sha(p.delta_sha256),f)
        if(f.endsWith('.fbx'))edited++
        else if(f.endsWith('.png'))maps++
        else throw Error('unsupported edit '+f)
        deltas.push({asset:k,file:f,was:U[f],now:F[f],patch:stage+'/patches/'+k+'/'+f+'.zst',bytes:p.bytes,delta_bytes:p.delta_bytes,delta_sha256:p.delta_sha256})
     }
     check(edited+maps===keys(m.patches).length,'patch count '+k)
     if(a.rebuilt?.trial){
       let q=a.rebuilt.trial
       check(q.bytes===unpack&&q.zip_bytes===zip&&q.zip_sha256===digest,'zip trace '+k)
       check(q.records.length===keys(F).length&&q.records.every(u=>F[u.f]===u.sha),'record '+k)
     }
   }
   check(zip>0&&unpack>0&&(digest?sha(digest):method==='deflate estimate'),'size '+k)
   let levels=[0,1,2].map(t=>({body:0,all:0,win:0,glass:0,zmin:Infinity,zmax:-Infinity})),half=0,old=meshes.filter(q=>q.asset===k)
   check(old.length===+v.fbx_count,'FBX scope '+k)
   for(let u of old){
      let f=u.file,L=levels[+u.lod],changed=F[f]!==U[f],p={...u}
      check(u.sha256===U[f]&&+u.uv_zero_1e12===0,'FBX origin '+f)
      if(changed){
         let a=e.changed?.[f]||e.trial
         if(!a&&e.export?.after){
            let x=e.export.after
            a={sha256:x.sha256,bytes:x.bytes,version:+u.fbx_version,units_cm:x.units,triangles:x.geometry.triangles,bounds_m:x.geometry.aabb,uv_sha256:e.trial_uv_f32_sha256,uv:x.precision.map(d=>({zero:0,tiny:d.small,flips:d.flip}))}
         }
         check(a&&a.sha256===F[f]&&a.bytes===m.patches[f].bytes&&a.units_cm===+u.unit_cm&&sha(a.uv_sha256),'readback '+k+'/'+f)
         check(!a.uv[0].zero&&!a.uv[1].zero&&!a.uv[1].flips,'trial UV '+f)
         Object.assign(p,{sha256:F[f],bytes:a.bytes,fbx_version:a.version,unit_cm:a.units_cm,triangles:a.triangles,z_min_m:a.bounds_m[0][2],z_max_m:a.bounds_m[1][2],uv_sha256:a.uv_sha256,sim_half_zero:a.uv[1].zero})
      }
      let {normal_sha256,pos_sha256,png_names,...row}=p
      check(!png_names||png_names.split('|').every(q=>F[q]&&q.endsWith('.png')),'texture '+f)
      fbx.push({...row,reference_png_names:png_names,source:changed?'trial report':'archived Blender'})
      check(L&&+p.triangles>0&&+p.z_min_m<=+p.z_max_m,'bounds '+f)
      if(p.layer==='body')L.body=+p.triangles
      if(p.layer==='window')L.win=+p.triangles
      if(p.layer==='glass')L.glass=+p.triangles
      L.all+=+p.triangles;L.zmin=Math.min(L.zmin,+p.z_min_m);L.zmax=Math.max(L.zmax,+p.z_max_m)
      half+=+p.sim_half_zero
   }
   check(levels.every(l=>l.body>0),'body '+k)
   for(let f of keys(F))members.push({asset:k,file:f,sha256:F[f]})
   let [a,b,c]=levels
   selection.push({asset:k,kind:v.kind,choice:t?'independent trial':'complete',stage,edited_fbx:edited,edited_png:maps,before_zip:+v.zip_bytes,zip_bytes:zip,delta_bytes:zip-v.zip_bytes,unpacked_bytes:unpack,size_proof:method,zip_sha256:digest,half_before:+v.sim_half_zero,half_after:half,...Object.assign(...levels.map((l,j)=>({['body_'+j]:l.body,['all_'+j]:l.all,['min_'+j+'_m']:l.zmin,['max_'+j+'_m']:l.zmax}))),window_2:c.win,glass_2:c.glass,base_01_m:r(a.zmin-b.zmin),base_12_m:r(b.zmin-c.zmin),top_01_m:r(a.zmax-b.zmax),top_12_m:r(b.zmax-c.zmax),editor:'NOT_RUN',game:'NOT_RUN'})
 }
 const table=rows=>{
   const order=Object.keys(rows[0])
   return [order.join(','),...rows.map(row=>order.map(k=>{let s=row[k];check(s!==undefined&&!/[,"\r\n]/.test(String(s)),k+' contains special characters');return s}).join(','))].join('\n')+'\n'
 }
 check(keys(plan.targets).length===selection.filter(q=>q.choice==='independent trial').length,'unmapped choice')
 return {selection,fbx,members,deltas,tables:{'selection.csv':table(selection),'fbx.csv':table(fbx),'files.csv':table(members),'deltas.csv':table(deltas)}}
}
const r=select(plan,source,f=>here('../20261228-three-campus-review/'+f))
for(let [file,data]of Object.entries(r.tables))check(data===here(file),file)
for(let d of r.deltas){
 const b=readFileSync(join(args[plan.targets[d.asset].i],d.patch))
 check(b.length===d.delta_bytes&&digest(b)===d.delta_sha256,d.patch)
}
if(args[3])for(let {asset,unpacked_bytes}of r.selection){
 const folder=join(args[3],asset)
 const members=r.members.filter(q=>q.asset===asset)
 check(members.map(q=>q.file).sort().join('|')===readdirSync(folder).sort().join('|'),asset)
 let bytes=0
 for(let q of members){
   let path=join(folder,q.file)
   check(lstatSync(path).isFile(),path)
   let b=readFileSync(path)
   check(b.length&&!b.subarray(0,80).toString('ascii').startsWith('version https://git-lfs.github.com/')&&digest(b)===q.sha256,path)
   bytes+=b.length
 }
 check(bytes===unpacked_bytes,asset+' bytes')
}
console.log(JSON.stringify({units:r.selection.length,meshes:r.fbx.length,members:r.members.length,patches:r.deltas.length,assembled:!!args[3],editor:'NOT_RUN',game:'NOT_RUN'}))
