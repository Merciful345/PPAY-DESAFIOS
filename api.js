const http=require('node:http')
const pool=require('./db')
const space=require('./espacio')
const access=require('./access')
const panel=require('./panel')
const localOrigins=new Set(['http://localhost:3000','http://127.0.0.1:3000'])
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const check=(ok,code=400)=>{if(!ok)throw Object.assign(Error('Solicitud inválida'),{status:code})}
const blocks=require('./bloques')
async function catalog(c){
  const {rows:[{revision}]}=await c.query('select revision from desafios_ppay.control where id=1')
  const {rows}=await c.query("select d.clave,d.datos,coalesce(jsonb_agg(jsonb_build_object('key',l.clave,'count',l.cantidad,'day',coalesce(to_char(l.dia,'YYYY-MM-DD'),'')) order by l.orden) filter(where l.clave is not null),'[]') runs from desafios_ppay.desafios d left join desafios_ppay.lanzamientos l on l.desafio=d.clave group by d.clave order by d.orden")

  return {revision,records:rows.map(({clave,datos,runs})=>({...datos,uid:clave,runs}))}
}
async function persist(c,{revision,records,uploads={},removed=[],delta=false,password,newOnly=false},role){
  check(Array.isArray(records)&&Number.isInteger(revision)&&Array.isArray(removed))
  if(newOnly)check(delta&&!removed.length&&Object.keys(uploads).length>0)
  check(delta||revision===0,409)
  if(removed.length)access.verify(password,role)
  check(records.every(d=>Array.isArray(d.runs)&&d.runs.length<=1),423)
  const ver=await c.query('update desafios_ppay.control set revision=revision+1 where id=1 and revision=$1 returning revision',[revision])
  check(ver.rowCount===1,409)
  const uploading=Object.keys(uploads).length>0
  // El control de revisión serializa los guardados concurrentes.
  if(uploading)await space.guard(c,space.estimate(records,uploads))
  const prior=new Map()
  if(!delta||Object.keys(uploads).length){
    const before=await catalog(c)
    for(const d of before.records)prior.set(d.uid,d)
  }
  const keys=new Set(records.map(d=>d.uid))
  check(keys.size===records.length&&removed.length<=1)
  if(newOnly){
    const {dataKey}=require('./libro')
    const codes=new Set([...prior.values()].map(dataKey))
    for(const d of records){
      const code=dataKey(d)
      check(!prior.has(d.uid)&&!codes.has(code)&&d.runs.length===1,409)
      codes.add(code)
    }
  }
  for(const key of delta?removed:prior.keys())if(!keys.has(key)){
    check(removed.includes(key))
    await c.query('delete from desafios_ppay.desafios where clave=$1',[key])
  }
  for(const [order,d] of records.entries()){
    const {uid,runs,hadList,...info}=d
    check(uuid.test(uid)&&Array.isArray(runs)&&!info.demo)
    for(const k of ['id','code','name','prize','legal','start','end','from','until'])check(typeof info[k]==='string')
    check(info.code&&info.name&&info.start&&info.end&&info.start<=info.end)
    check(info.period===undefined||/^20\d\d-(0[1-9]|1[0-2])$/.test(info.period))
    for(const k of ['pct','cap'])check(info[k]===''||Number.isFinite(Number(info[k])))
    if(newOnly){
      await c.query('insert into desafios_ppay.desafios (clave,datos,orden) values($1,$2,(select coalesce(min(orden),0)-1 from desafios_ppay.desafios))',[uid,info])
    }else if(delta){
      await c.query("insert into desafios_ppay.desafios as d values($1,$2,(select coalesce(min(orden),0)-1 from desafios_ppay.desafios)) on conflict(clave) do update set datos=excluded.datos || case when d.datos ? 'hadList' then jsonb_build_object('hadList',true) else '{}'::jsonb end where (d.datos-'hadList') is distinct from excluded.datos",[uid,info])
      if(!Object.keys(uploads).length)continue
    }else await c.query('insert into desafios_ppay.desafios values($1,$2,$3) on conflict(clave) do update set datos=excluded.datos,orden=excluded.orden',[uid,info,order])
    const old=prior.get(uid)?.runs||[]
    check(runs.length>=old.length)
    for(const [pos,r] of runs.entries()){
      check(uuid.test(r.key))
      if(old[pos]?.key===r.key)continue
      const chunks=uploads[r.key]
      check(Array.isArray(chunks)&&chunks.length>0)
      // Las listas existentes solo admiten altas por append-ids o bajas individuales.
      check(!old.length,409)
      await c.query('insert into desafios_ppay.lanzamientos values($1,$2,$3,$4,$5)',[r.key,uid,r.day||null,r.count,pos])
      await blocks.save(c,r.key,chunks,r.count)
    }
  }
  if(uploading)await space.guard(c,0)
  return delta?ver.rows[0]:catalog(c)
}
async function removeId(c,{uid,id,revision,password},role){
  access.verify(password,role)
  check(uuid.test(uid)&&typeof id==='string'&&id.trim()&&Number.isInteger(revision))
  const ver=await c.query('update desafios_ppay.control set revision=revision+1 where id=1 and revision=$1 returning revision',[revision])
  check(ver.rowCount===1,409)
  const keys=await blocks.remove(c,uid,id.trim())
  check(keys.length,404)
  await c.query('delete from desafios_ppay.lanzamientos where clave=any($1::uuid[]) and cantidad=1',[keys])
  await c.query('update desafios_ppay.lanzamientos set cantidad=cantidad-1 where clave=any($1::uuid[])',[keys])
  await c.query("update desafios_ppay.desafios set datos=datos || jsonb_build_object('hadList',true) where clave=$1",[uid])
  return catalog(c)
}
async function removeMonth(c,{period,revision,password,expected},role){
 access.verify(password,role)
 check(typeof period==='string'&&/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(period))
 check(Number.isInteger(revision)&&Number.isInteger(expected)&&expected>0)
 const lock=await c.query('update desafios_ppay.control set revision=revision+1 where id=1 and revision=$1',[revision])
 check(lock.rowCount===1,409)
 const removed=await c.query("delete from desafios_ppay.desafios where coalesce(nullif(datos->>'period',''),left(datos->>'start',7))=$1",[period])
 check(removed.rowCount===expected,409)
 return catalog(c)
}
async function execute(path,body,role){
 if(path==='/book-source')return {url:await require('./importar').source(body.period)}

 if(path==='/workbook')return require('./importar').processBook(body,role)
 if(path==='/verify'){access.verify(body.password,role);return {ok:true}}
 const c=await pool.connect()
 try{
  if(path==='/revision')return (await c.query('select revision from desafios_ppay.control where id=1')).rows[0]
  await c.query((['/save','/remove-id','/remove-month'].includes(path)?'begin':'begin isolation level repeatable read read only')+"; set local statement_timeout='45s'; set local lock_timeout='5s'")
  let result
  if(path==='/catalog')result=await catalog(c)
  else if(path==='/save')result=await persist(c,body,role)
  else if(path==='/remove-id')result=await removeId(c,body,role)
  else if(path==='/remove-month')result=await removeMonth(c,body,role)
  else if(path==='/lookup'){
   check(typeof body.id==='string')
   result=await blocks.lookup(c,body.id.trim())
  }else if(path==='/list'){
   check(uuid.test(body.key))
   const paged=Number.isSafeInteger(body.offset)&&body.offset>=0
   check(!process.env.VERCEL||paged)
   const ids=await blocks.list(c,body.key,paged?body.offset:0,paged?50000:2147483647)
   result=[]
   for(let i=0;i<ids.length;i+=1000)result.push(ids.slice(i,i+1000).join('\n'))
  }else check(false,404)
  if(path==='/save'){
   const action=body.newOnly?'Importación':body.removed?.length?'Desafío eliminado':Object.keys(body.uploads||{}).length?'Lista actualizada':'Desafío guardado'
   await panel.audit(c,role,action,body.records.map(d=>d.code).join(', ')||body.removed.join(', '))
  }
  if(path==='/remove-month')await panel.audit(c,role,'Mes eliminado',body.period)
  if(path==='/remove-id')await panel.audit(c,role,'ID eliminado','Desafío '+body.uid)
  await c.query('commit')
  return result
 }catch(e){await c.query('rollback').catch(()=>{});throw e}finally{c.release()}
}
// Las revisiones programadas usan execute internamente. Las peticiones HTTP pasan por request.
async function request(path,body){
 check(body&&typeof body==='object'&&!Array.isArray(body))
 const management=path.startsWith('/manage-')
 if(path==='/suggest'||path==='/manage-suggest'){
  const cfg=await panel.config()
  check(management||!cfg.maintenance,403)
  const user=management?await panel.session(body.adminToken):cfg.login_required?await panel.session(body.viewToken,true):null
  return panel.suggest(user,body.message)
 }
 if(path==='/account'||path==='/manage-account'){
  const user=await panel.session(management?body.adminToken:body.viewToken,!management)
  const cfg=await panel.config()
  if(!cfg.login_required)return {login_required:false}
  check(management||!cfg.maintenance,403)
  if(body.next!==undefined)return panel.personalPassword(user,body)
  return {login_required:true,actor:user.actor,profile:body.detail?await panel.profile(user.actor):undefined}
 }
 let role
 if(management){
  path='/'+path.slice('/manage-'.length)
  if(path==='/admin-login')return panel.login(body)
  role=await panel.session(body.adminToken)
  panel.permit(role,path,body)
  if(path==='/upload-part'||path==='/append-ids')return require('./cargas')(pool,role,path,body)
  if(path==='/logout'){
   await pool.query('delete from ppay_panel.sessions where id=$1',[role.id])
   return {ok:true}
  }
  if(path==='/suggestions')return panel.suggestions(role,body)
  if(path==='/update-change')return panel.changeUpdate(role,body)
  if(path==='/dashboard')return panel.dashboard(role)
  if(path==='/panel-change')return panel.change(role,body)
 }else{
  check(['/updates','/catalog','/revision','/lookup','/query-count','/site','/site-login','/site-logout'].includes(path),403)
  if(path==='/site-logout'){
   const viewer=await panel.session(body.viewToken,true)
   await pool.query('delete from ppay_panel.sessions where viewer and id=$1',[viewer.id])
   return {ok:true}
  }
  const {notice,maintenance,accent,login_required}=await panel.config()
  if(path==='/site-login'){
   check(login_required&&!maintenance,403)
   return panel.login(body)
  }
  let viewer
  if(login_required){
   try{viewer=await panel.session(body.viewToken,true)}
   catch(e){
    if(path==='/site'&&e.status===403)return {locked:true,maintenance}
    throw e
   }
  }
  if(path==='/site')return {notice,maintenance,accent,login_required,actor:viewer?.actor}
  check(!maintenance,503)
 }
 if(path==='/updates')return panel.updates()
 if(path==='/query-count'){
  return (await pool.query("select case when is_called then last_value else 0 end as total from desafios_ppay.consultas")).rows[0]
 }

 if(path==='/stats')return require('./estadisticas').summary(pool)
 if(path==='/storage')return space.summary(pool)
 if(path==='/backup-status')return require('./respaldo').status()
 if(path==='/backup'){
  access.verify(body.password,role)
  const result=await require('./respaldo').create(pool)
  await panel.audit(pool,role,'Respaldo creado',result.id)
  return result
 }
 if(path==='/lookup')check(typeof body.id==='string'&&body.id.trim().length>0&&body.id.length<=512)
 const result=await execute(path,body,role)
 if(path==='/lookup'&&body.refresh!==true){
  await panel.metric(result).catch(e=>console.warn('Métricas',e.code))
  let total
  try{total=(await pool.query("select nextval('desafios_ppay.consultas') as total")).rows[0].total}
  catch(e){console.warn('Contador no disponible',e.code)}
  if(body.withTotal)return {keys:result,total}
 }
 if(!management&&path==='/catalog')for(const d of result.records)delete d.sourceUrl
 return result
}
function start(){
 const api=http.createServer(async(req,res)=>{
  const origin=req.headers.origin
  if(req.headers.host!=='127.0.0.1:3011'||!localOrigins.has(origin))return res.writeHead(403).end()
  res.setHeader('Vary','Origin')
  res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Desafios')
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Type','application/json')
  if(req.method==='OPTIONS')return res.writeHead(204).end()
  try{
   check(req.method==='POST'&&req.headers['x-desafios']==='1',403)
   let size=0,parts=[]
   for await(const part of req){size+=part.length;check(size<=96*1024*1024,413);parts.push(part)}
   const result=await request(req.url,JSON.parse(Buffer.concat(parts).toString()))
   res.end(JSON.stringify(result))
  }catch(e){console.error('Operación cancelada',e.code||e.status||500);res.writeHead(e.status||500).end(JSON.stringify({message:e.publicMessage}))}
 })
 api.on('error',err=>{if(err.code!=='EADDRINUSE')throw err;console.log('Puerto 3011 ocupado. Verificá el servicio local.')})
 api.listen(3011,'127.0.0.1',()=>{
  console.log('Servicio de desafíos activo en esta PC.')
  require('./importar').startMonitor()
 })
 return api
}
module.exports={start,persist,catalog,removeId,execute,request}
if(require.main===module)start()
