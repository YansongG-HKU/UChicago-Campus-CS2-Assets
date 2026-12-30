// Rebuild and compare the cross-campus tables from three local repository snapshots.
// Optional fourth argument points to reconstructed complete-candidate directories.
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { createHash } from "node:crypto"

const args=process.argv.slice(2)
if(![3,4].includes(args.length))throw Error("node verify.mjs CHICAGO_REPO COLUMBIA_REPO PENN_REPO [COMPLETE_ROOT]")
const {config,trials}=JSON.parse(readFileSync(new URL("./sources.json",import.meta.url),"utf8"))
const read=(i,t,path)=>JSON.parse(readFileSync(join(args[i],"candidates",t,path),"utf8"))
function inventory40(config,read,trials=[]){
 const model=[],summary=[],files=[],lead=[],variants=[]
 const check=(ok,what)=>{if(!ok)throw Error(what)}
 const sorted=x=>Object.keys(x).sort()
 function same(a,b,name){check(sorted(a).join('|')===sorted(b).join('|')&&sorted(a).every(p=>a[p]===b[p]),'inventory '+name)}
 const round=x=>+x.toFixed(6),peak=t=>Math.max(...t.map(Math.abs))
 for(let [i,c]of config.entries()){
  let layer=read(i,c.complete,'layers.json'),full=read(i,c.complete,'full.json'),latest={},origin={}
  check(layer.patches.at(-1)===c.complete&&sorted(full).length===c.count,'catalog '+c.repo)
  for(let t of [layer.base,...layer.patches]){
   let manifest=read(i,t,'patches/manifest.json')
   for(let [k,v]of Object.entries(manifest.assets)){
    if(!full[k])continue
    if(latest[k])same(v.original,latest[k],k+' / '+t)
    check(v.base===full[k].base,'reference '+k)
    latest[k]=v.final;origin[k]=t
   }
  }
  for(let k of sorted(full)){
   let {base,final}=full[k],stage=origin[k],name=k.split('/')[1]
   same(final,latest[k],k)
   let path='records/'+name+'.json',q=read(i,stage,path),r=q.readback||q.new_readback||q.fbx
   let s=q.surface||q.after||q.complete,z=q.zip||q.zip_new||q.record
   let directory=z.bytes??z.unpacked_bytes
   check(z.zip_bytes>0&&directory>0&&/^[a-f0-9]{64}$/.test(z.zip_sha256),'size '+k)
   let fbx=sorted(final).filter(f=>f.endsWith('.fbx'))
   check(fbx.join('|')===sorted(r).join('|')&&final['settings.json'],'member list '+k)
   let levels=[0,1,2].map(j=>({j,body:0,all:0,glass:0,window:0,grass:0,water:0,base:Infinity,crest:-Infinity}))
   let half=0,refs=0,kind=k.startsWith('Penn/Quad')?'quad_segment':'asset'
   for(let f of sorted(final)){
      check(/^[a-f0-9]{64}$/.test(final[f])&&!/[\\/]/.test(f),'sha/path '+f)
      files.push({asset:k,file:f,sha256:final[f]})
   }
   for(let f of fbx){
    let a=r[f],ext=f.slice(base.length,-4),j=ext.startsWith('_LOD1')?1:ext.startsWith('_LOD2')?2:0,fx=ext.replace(/^_LOD[12]/,'')
    let slot=({'':'body',_Win:'window',_Gls:'glass',_Gra:'grass',_Wat:'water'})[fx]
    check(f.startsWith(base)&&slot&&a.sha===final[f]&&[7400,7500].includes(a.version)&&[1,100].includes(a.units_cm),'FBX '+f)
    check([a.bad_uv,a.zero,a.uv_1e12,a.point].every(v=>v===0)&&a.objects.length===1&&a.triangles>0,'readback '+f)
    let row=levels[j]
    check(!row[slot]&&a.images.every(u=>final[u]&&u.endsWith('.png')),'layer or image '+f)
    row[slot]=a.triangles;row.all+=a.triangles
    row.base=Math.min(row.base,a.bounds[0][2]);row.crest=Math.max(row.crest,a.bounds[1][2])
    half+=a.uv_half_zero;refs+=a.images.length
    model.push({asset:k,lod:j,layer:slot,file:f,sha256:a.sha,fbx_version:a.version,unit_cm:a.units_cm,bytes:a.bytes,triangles:a.triangles,z_min_m:a.bounds[0][2],z_max_m:a.bounds[1][2],png_names:a.images.join('|'),uv_zero_1e12:a.uv_1e12,sim_half_zero:a.uv_half_zero,pos_sha256:a.pos_sha,normal_sha256:a.normal_sha,uv_sha256:a.uv_sha})
   }
   let [n,m,f]=levels
   check(n.body>=m.body&&m.body>=f.body&&f.body>0&&s.views.length===17,'LOD '+k)
   let b=s.ground,roof=s.roof.find(e=>e.pair==='12'),h=q.grid,az=j=>s.views.reduce((a,d)=>a.iou[j]<=d.iou[j]?a:d),am=az(0),af=az(1)
   let rec={asset:k,kind,stage,zip_bytes:z.zip_bytes,unpacked_bytes:directory,zip_sha256:z.zip_sha256,fbx_count:fbx.length,png_count:sorted(final).filter(x=>x.endsWith('.png')).length,refs,sim_half_zero:half}
   for(let u of levels){
     let j=u.j
     Object.assign(rec,{['body_'+j]:u.body,['all_'+j]:u.all,['z_min_'+j+'_m']:u.base,['z_max_'+j+'_m']:u.crest,['plan_low_'+j+'_m']:b[j].bottom_m,['plan_high_'+j+'_m']:b[j].top_m})
   }
   Object.assign(rec,{far_win:f.window,far_gls:f.glass,far_gra:f.grass,far_wat:f.water,d_floor01_m:round(n.base-m.base),d_floor12_m:round(m.base-f.base),d_top01_m:round(n.crest-m.crest),d_top12_m:round(m.crest-f.crest),
     max_plan_floor_error_m:round(peak(levels.map(v=>v.base-b[v.j].bottom_m))),max_plan_top_error_m:round(peak(levels.map(v=>v.crest-b[v.j].top_m))),worst_iou01:am.iou[0],az01:am.az,el01:am.el,worst_iou12:af.iou[1],az12:af.az,el12:af.el,roof_gt1m_m2:roof.delta_gt_1m_m2,mid_only_m2:roof.only_first_m2,far_only_m2:roof.only_second_m2,floor_gt5cm_m2:h?.floor_delta_gt_5cm?.projected_m2??'',window_missing_m2:q.window_rays?.from_main?.[1]?.no_match_m2??'',window_different_uv_m2:q.window_rays?.from_main?.[1]?.different_uv_m2??'',editor:'NOT_RUN',game:'NOT_RUN'})
   let flags=[]
   if(half)flags.push('half')
   if(f.body>500)flags.push('body500')
   if(f.all>500)flags.push('total500')
   if(Math.abs(rec.d_top01_m)>.4)flags.push('crest01')
   if(Math.abs(rec.d_top12_m)>.4)flags.push('crest12')
   if(af.iou[1]<.95)flags.push('outline')
   if(roof.delta_gt_1m_m2>5)flags.push('roof')
   if(Math.abs(rec.max_plan_floor_error_m)>.005)flags.push('plan_floor')
   if(Math.abs(rec.max_plan_top_error_m)>.005)flags.push('plan_top')
   rec.review_flags=flags.join('|');summary.push(rec)
   for(let key of ['floor_delta_gt_5cm','top_loss_gt_1m','top_gain_gt_1m','over_2m_only_mid','over_2m_only_far']){
     let v=h?.[key],zone=v?.zones?.[0]
     if(!zone)continue
     let ex=zone.sample_xy_mid_far||[]
     lead.push({asset:k,kind:key,projected_m2:v.projected_m2,step_m:h.pixel_m,first_zone_m2:zone.plan_m2,x_m:ex[0]??'',y_m:ex[1]??'',middle_m:ex[2]??'',far_m:ex[3]??'',bounds_xy:JSON.stringify(zone.xy),record:'https://github.com/YansongG-HKU/'+c.repo+'/blob/'+c.head+'/candidates/'+stage+'/'+path})
   }
  }
 }
 for(let [school,ref,t] of trials){
   let pkg=read(school,t,'patches/manifest.json')
   for(let [k,d]of Object.entries(pkg.assets)){
      let b=Object.fromEntries(files.filter(v=>v.asset===k).map(v=>[v.file,v.sha256]))
      same(d.original,b,'alternative source '+k)
      check(!d.removed.length&&sorted(d.final).join('|')===sorted(d.original).join('|'),'membership '+k)
      for(let f of sorted(d.final))if(d.final[f]!==b[f]){
        let patch=d.patches[f]
        check(patch.bytes>0&&patch.delta_bytes>0&&patch.delta_sha256.length===64,'patch '+f)
        variants.push({asset:k,file:f,revision:ref,candidate:t,old_sha256:b[f],trial_sha256:d.final[f],size:patch.bytes,delta_bytes:patch.delta_bytes,delta_sha256:patch.delta_sha256,blender:'PENDING',game:'NOT_RUN'})
      }
   }
 }
 check(summary.length===153&&summary.filter(x=>x.kind==='quad_segment').length===34&&model.length===987,'totals')
 function csv(rows){
    let head=Object.keys(rows[0])
    function atom(x){check(x!==undefined&&x!==null&&(typeof x!=='number'||isFinite(x)),'bad field')
      return /[",\n\r]/.test(x)?'"'+String(x).replaceAll('"','""')+'"':x
    }
    return head.join(',')+'\n'+rows.map(row=>head.map(c=>atom(row[c])).join(',')).join('\n')+'\n'
 }
 return {summary,model,files,lead,tables:{'assets.csv':csv(summary),'meshes.csv':csv(model),'members.csv':csv(files),'zones.csv':csv(lead),'alternatives.csv':csv(variants)}}
}
const output=inventory40(config,read,trials)
for(let [file,data] of Object.entries(output.tables)){
   if(data!==readFileSync(new URL("./"+file,import.meta.url),"utf8").replaceAll("\r\n","\n"))throw Error("table differs "+file)
}
if(args.length===4){
   for(let {asset} of output.summary){
      let base=join(args[3],asset)
      let list=output.files.filter(x=>x.asset===asset)
      if(list.map(t=>t.file).sort().join('|')!==readdirSync(base).sort().join('|'))throw Error('members '+asset)
      for(let {file,sha256} of list){
        let bytes=readFileSync(join(base,file))
        if(bytes.subarray(0,42).toString('ascii').startsWith("version https://git-lfs.github.com/"))throw Error('pointer '+asset+'/'+file)
        if(createHash("sha256").update(bytes).digest("hex")!==sha256)throw Error('sha256 '+asset+'/'+file)
      }
   }
}
console.log(JSON.stringify({units:output.summary.length,fbx:output.model.length,files:output.files.length,checked_inventory:true,checked_materialized_files:args.length===4,game:"NOT_RUN"}))
