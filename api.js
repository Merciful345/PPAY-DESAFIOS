const http=require('node:http')
const pool=require('./db')
const access=require('./access')
const origin='http://localhost:3000'
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const check=(ok,code=400)=>{if(!ok)throw Object.assign(Error('Solicitud inválida'),{status:code})}
const canonical=id=>uuid.test(id)?id.toLowerCase():id
async function catalog(c){
  const {rows:[{revision}]}=await c.query('select revision from desafios_ppay.control where id=1')
  const {rows}=await c.query("select d.clave,d.datos,coalesce(jsonb_agg(jsonb_build_object('key',l.clave,'count',l.cantidad,'day',coalesce(to_char(l.dia,'YYYY-MM-DD'),'')) order by l.orden) filter(where l.clave is not null),'[]') runs from desafios_ppay.desafios d left join desafios_ppay.lanzamientos l on l.desafio=d.clave group by d.clave order by d.orden")
  for(const row of rows)if(row.runs.length>1){
    const result=await c.query('select count(distinct p.normalizado)::int n from desafios_ppay.participantes p join desafios_ppay.lanzamientos l on l.clave=p.lanzamiento where l.desafio=$1',[row.clave])
    row.runs=[{...row.runs[0],count:result.rows[0].n,combined:true}]
  }
  return {revision,records:rows.map(({clave,datos,runs})=>({...datos,uid:clave,runs}))}
}
async function persist(c,{revision,records,uploads={},removed=[],delta=false,password,newOnly=false}){
  check(Array.isArray(records)&&Number.isInteger(revision)&&Array.isArray(removed))
  if(newOnly)check(delta&&!removed.length&&Object.keys(uploads).length>0)
  check(delta||revision===0,409)
  if(removed.length)access.verify(password)
  check(records.every(d=>Array.isArray(d.runs)&&d.runs.length<=1),423)
  const ver=await c.query('update desafios_ppay.control set revision=revision+1 where id=1 and revision=$1 returning revision',[revision])
  check(ver.rowCount===1,409)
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
      if(old.length||prior.get(uid)?.hadList)access.verify(password)
      if(old.length)await c.query('delete from desafios_ppay.lanzamientos where desafio=$1',[uid])
      await c.query('insert into desafios_ppay.lanzamientos values($1,$2,$3,$4,$5)',[r.key,uid,r.day||null,r.count,pos])
      let count=0
      for(let first=0;first<chunks.length;first+=50){
        const ids=chunks.slice(first,first+50).flatMap(s=>s.split('\n'))
        check(ids.every(id=>/^[-a-zA-Z0-9_.:@]{1,512}$/.test(id)))
        count+=ids.length
        await c.query("insert into desafios_ppay.participantes select $1,v,case when v ~* '^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$' then lower(v) else v end from unnest($2::text[]) as t(v)",[r.key,ids])
      }
      check(count===r.count)

    }
  }
  return delta?ver.rows[0]:catalog(c)
}
async function removeId(c,{uid,id,revision,password}){
  access.verify(password)
  check(uuid.test(uid)&&typeof id==='string'&&id.trim()&&Number.isInteger(revision))
  const ver=await c.query('update desafios_ppay.control set revision=revision+1 where id=1 and revision=$1 returning revision',[revision])
  check(ver.rowCount===1,409)
  const deleted=await c.query('delete from desafios_ppay.participantes p using desafios_ppay.lanzamientos l where p.lanzamiento=l.clave and l.desafio=$1 and p.normalizado=$2 returning p.lanzamiento',[uid,canonical(id.trim())])
  check(deleted.rowCount>0,404)
  const keys=deleted.rows.map(x=>x.lanzamiento)
  await c.query('delete from desafios_ppay.lanzamientos where clave=any($1::uuid[]) and cantidad=1',[keys])
  await c.query('update desafios_ppay.lanzamientos set cantidad=cantidad-1 where clave=any($1::uuid[])',[keys])
  await c.query("update desafios_ppay.desafios set datos=datos || jsonb_build_object('hadList',true) where clave=$1",[uid])
  return catalog(c)
}
async function execute(path,body){
 if(path==='/book-source')return {url:require('./importar').source(body.period)}

 if(path==='/workbook')return require('./importar').processBook(body)
 if(path==='/verify'){access.verify(body.password);return {ok:true}}
 const c=await pool.connect()
 try{
  if(path==='/revision')return (await c.query('select revision from desafios_ppay.control where id=1')).rows[0]
  await c.query((path==='/save'||path==='/remove-id'?'begin':'begin isolation level repeatable read read only')+"; set local statement_timeout='45s'; set local lock_timeout='5s'")
  let result
  if(path==='/catalog')result=await catalog(c)
  else if(path==='/save')result=await persist(c,body)
  else if(path==='/remove-id')result=await removeId(c,body)
  else if(path==='/lookup'){
   check(typeof body.id==='string')
   result=(await c.query('select distinct on (l.desafio) l.clave from desafios_ppay.lanzamientos l where l.desafio in (select x.desafio from desafios_ppay.participantes p join desafios_ppay.lanzamientos x on x.clave=p.lanzamiento where p.normalizado=$1) order by l.desafio,l.orden',[canonical(body.id)])).rows.map(x=>x.clave)
  }else if(path==='/list'){
   check(uuid.test(body.key))
   const ids=(await c.query('select min(client_id) client_id from desafios_ppay.participantes p join desafios_ppay.lanzamientos l on l.clave=p.lanzamiento where l.desafio=(select desafio from desafios_ppay.lanzamientos where clave=$1) group by normalizado collate "C" order by normalizado collate "C"',[body.key])).rows
   result=[]
   for(let i=0;i<ids.length;i+=1000)result.push(ids.slice(i,i+1000).map(x=>x.client_id).join('\n'))
  }else check(false,404)
  await c.query('commit')
  return result
 }catch(e){await c.query('rollback').catch(()=>{});throw e}finally{c.release()}
}
function start(){
 const api=http.createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:3011'||req.headers.origin!==origin)return res.writeHead(403).end()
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
   const result=await execute(req.url,JSON.parse(Buffer.concat(parts).toString()))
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
module.exports={start,persist,catalog,removeId,execute}
if(require.main===module)start()
