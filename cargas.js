const {gzipSync,gunzipSync}=require('node:zlib')
const blocks=require('./bloques')
const space=require('./espacio')
const panel=require('./panel')
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
function check(ok,status=400){
 if(!ok)throw Object.assign(Error('Carga inválida'),{status})
}
module.exports=async function upload(pool,user,path,{uid,key,revision,part,parts,lines,count}){
 check(uuid.test(uid)&&uuid.test(key)&&Number.isSafeInteger(revision))
 check(Number.isInteger(parts)&&parts>0&&parts<=64)
 const args=[user.id,key,uid,revision]
 const c=await pool.connect()
 try{
  await c.query('begin')
  if(path==='/upload-part'){
   check(Number.isInteger(part)&&part>=0&&part<parts)
   check(typeof lines==='string'&&lines.length&&Buffer.byteLength(lines)<=2600000,413)
   check(/^[-a-zA-Z0-9_.:@\n]+$/.test(lines))
   if(part===0){
    await c.query("delete from ppay_panel.upload_parts where created < now()-interval '30 minutes' or (session_id=$1 and upload_id<>$2)",args.slice(0,2))
    await space.guard(c,Buffer.byteLength(lines)*parts)
   }
   const result=await c.query(`insert into ppay_panel.upload_parts(session_id,upload_id,challenge,revision,part,payload)
    select $1,$2,d.clave,$4,$5,$6 from desafios_ppay.desafios d,desafios_ppay.control v
    where d.clave=$3 and v.id=1 and v.revision=$4 on conflict do nothing`,[...args,part,gzipSync(lines,{level:1})])
   check(result.rowCount===1,409)
   await c.query('commit')
   return {part}
  }
  check(Number.isSafeInteger(count)&&count>0)
  const version=await c.query('update desafios_ppay.control set revision=revision+1 where id=1 and revision=$1 returning revision',[revision])
  check(version.rowCount===1,409)
  const {rows}=await c.query(`delete from ppay_panel.upload_parts where session_id=$1 and upload_id=$2
    and challenge=$3 and revision=$4 returning part,payload`,args)
  check(rows.length===parts,409)
  const chunks=rows.sort((a,b)=>a.part-b.part).map((r,i)=>{
   check(r.part===i,409)
   return gunzipSync(r.payload,{maxOutputLength:2600000}).toString()
  })
  const {rows:[run]}=await c.query(`select d.datos->>'code' code,l.clave,l.cantidad
    from desafios_ppay.desafios d left join desafios_ppay.lanzamientos l on l.desafio=d.clave where d.clave=$1`,[uid])
  check(run,409)
  const previous=run.cantidad||0
  check(count>previous)
  await space.guard(c,space.estimate([{runs:[{key}]}],{[key]:chunks}))
  if(!run.clave)await c.query('insert into desafios_ppay.lanzamientos(clave,desafio,dia,cantidad,orden) values($1,$2,null,$3,0)',[key,uid,count])
  const added=await blocks.append(c,run.clave||key,chunks)
  check(previous+added===count,409)
  if(run.clave)await c.query('update desafios_ppay.lanzamientos set cantidad=cantidad+$1 where clave=$2',[added,run.clave])
  await space.guard(c,0)
  await panel.audit(c,user,'IDs agregados',run.code+' · '+added)
  await c.query('commit')
  return {revision:version.rows[0].revision,key:run.clave||key,count,added}
 }catch(e){
  await c.query('rollback').catch(()=>{})
  throw e
 }finally{c.release()}
}
