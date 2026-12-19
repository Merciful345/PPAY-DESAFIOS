const {Client}=require('pg')
const {randomUUID,randomBytes,createCipheriv,createDecipheriv}=require('node:crypto')
const assert=require('node:assert/strict')
const {gzipSync,gunzipSync}=require('node:zlib')
const table='ppay_backup.copias'
// Credenciales locales protegidas por la cuenta de Windows. En Vercel se usan secretos del entorno.
if(!process.env.VERCEL&&process.platform==='win32'&&!process.env.PPAY_BACKUP_URL&&!process.env.PPAY_BACKUP_KEY){
 const file=require('path').join(process.env.LOCALAPPDATA,'DesafiosPPay','backup.dpapi')
 if(require('fs').existsSync(file)){
  const raw=require('child_process').execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
   '$secret=Get-Content -LiteralPath $env:PPAY_FILE -Raw; [System.Net.NetworkCredential]::new("",(ConvertTo-SecureString $secret.Trim())).Password'
  ],{env:{...process.env,PPAY_FILE:file},windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','ignore']})
  const config=JSON.parse(raw)
  process.env.PPAY_BACKUP_URL=config.url
  process.env.PPAY_BACKUP_KEY=config.key
 }
}
function connection(raw){
 const u=new URL(raw)
 assert(['postgres:','postgresql:'].includes(u.protocol)&&u.password&&!u.search&&!u.hash)
 const user=decodeURIComponent(u.username)
 const primary=require('./conexion')('app','').user.split('.').pop()
 for(const ref of [primary,'vqdwqfbntfqhvqxqucbx'])
  assert(![u.hostname,user].some(x=>x.toLowerCase().split('.').includes(ref)))
 const ssl={rejectUnauthorized:true}
 if(u.hostname.endsWith('.supabase.co')||u.hostname.endsWith('.pooler.supabase.com'))ssl.ca=require('fs').readFileSync(__dirname+'/prod-ca-2021.crt')
 return new Client({host:u.hostname,port:Number(u.port||5432),database:decodeURIComponent(u.pathname.slice(1)),user,password:decodeURIComponent(u.password),ssl,connectionTimeoutMillis:10000})
}
async function withBackup(fn){
 const key=Buffer.from(process.env.PPAY_BACKUP_KEY||'','base64')
 assert.equal(key.length,32)
 const db=connection(process.env.PPAY_BACKUP_URL)
 try{await db.connect();return await fn(db,key)}finally{await db.end()}
}
function seal(key,label,value){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
 cipher.setAAD(Buffer.from(label))
 const bytes=Buffer.concat([cipher.update(gzipSync(JSON.stringify(value),{level:1})),cipher.final()])
 return Buffer.concat([iv,cipher.getAuthTag(),bytes])
}
function open(key,label,bytes){
 const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
 decipher.setAAD(Buffer.from(label))
 decipher.setAuthTag(bytes.subarray(12,28))
 return JSON.parse(gunzipSync(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()])).toString())
}
async function status(){
 if(!process.env.PPAY_BACKUP_URL||!process.env.PPAY_BACKUP_KEY)return {configured:false}
 return withBackup(async(db,key)=>{
  const {rows:[last]}=await db.query('select id,fecha,contenido from '+table+' where parte=0 order by fecha desc limit 1')
  if(last)open(key,last.id+':0',last.contenido)
  const {rows:copies}=await db.query('select id,min(fecha) fecha,sum(octet_length(contenido)) bytes from '+table+' group by id order by fecha desc limit 30')
  const {rows:[size]}=await db.query('select pg_database_size(current_database()) bytes')
  return {configured:true,last:last?.fecha,copies,bytes:size.bytes}
 })
}
async function read(db,key,id,n){
 const {rows:[row]}=await db.query('select contenido from '+table+' where id=$1 and parte=$2',[id,n])
 return open(key,id+':'+n,row.contenido)
}
async function write(db,key,id,n,data){
 const bytes=seal(key,id+':'+n,data)
 const {rows:[row]}=await db.query('insert into '+table+' (id,parte,contenido) values($1,$2,$3) returning contenido',[id,n,bytes])
 assert.deepEqual(open(key,id+':'+n,row.contenido),data)
}
async function snapshot(src,dst,key,days=0){
 const id=randomUUID()
 await dst.query('begin')
 try{
  assert((await dst.query('select pg_try_advisory_xact_lock(721398121) as ok')).rows[0].ok)
  if(days){
   const recent=await dst.query("select 1 from "+table+" where parte=0 and fecha>now()-$1::int*interval '1 day' limit 1",[days])
   if(recent.rows.length){await dst.query('rollback');return null}
   const {rows:[size]}=await dst.query('select pg_database_size(current_database()) bytes')
   const {rows:[source]}=await src.query('select pg_database_size(current_database()) bytes')
   assert(Number(size.bytes)+1.2*Number(source.bytes)<400000000)
  }
  await src.query('begin isolation level repeatable read read only')
  const {rows:[{revision}]}=await src.query('select revision from desafios_ppay.control where id=1')
  const {rows:items}=await src.query('select clave,datos,orden from desafios_ppay.desafios')
  const {rows:runs}=await src.query('select clave,desafio,dia::text,cantidad,orden from desafios_ppay.lanzamientos order by clave')
  for(const [i,r] of runs.entries()){
   const {rows}=await src.query("select prefijo,cantidad,encode(contenido,'base64') as datos from desafios_ppay.bloques where lanzamiento=$1 order by prefijo",[r.clave])
   assert.equal(rows.reduce((n,b)=>n+b.cantidad,0),r.cantidad)
   await write(dst,key,id,i+1,rows)
  }
  await src.query('commit')
  await write(dst,key,id,0,{version:1,revision,items,runs})
  await dst.query('commit')
  return {id,items:items.length,runs:runs.length}
 }catch(e){
  await Promise.allSettled([src.query('rollback'),dst.query('rollback')])
  throw e
 }
}
async function create(pool,days=0){
 return withBackup(async(db,key)=>{
  const src=await pool.connect()
  try{return await snapshot(src,db,key,days)}finally{src.release()}
 })
}
// Solo admite un destino de recuperación vacío, nunca la conexión principal.
async function restore(db,key,id,target){
 const {version,items,runs,revision}=await read(db,key,id,0)
 assert.equal(version,1)
 await target.query('begin')
 try{
  await target.query('lock table desafios_ppay.control,desafios_ppay.desafios in access exclusive mode nowait')
  assert.equal((await target.query('select 1 from desafios_ppay.desafios limit 1')).rows.length,0)
  for(const d of items)await target.query('insert into desafios_ppay.desafios(clave,datos,orden) values($1,$2,$3)',[d.clave,d.datos,d.orden])
  for(const [i,r] of runs.entries()){
   const rows=await read(db,key,id,i+1)
   assert.equal(rows.reduce((n,b)=>n+b.cantidad,0),r.cantidad)
   await target.query('insert into desafios_ppay.lanzamientos(clave,desafio,dia,cantidad,orden) values($1,$2,$3,$4,$5)',[r.clave,r.desafio,r.dia,r.cantidad,r.orden])
   await target.query("insert into desafios_ppay.bloques(lanzamiento,prefijo,contenido,cantidad) select $1,prefijo,decode(datos,'base64'),cantidad from jsonb_to_recordset($2::jsonb) as t(prefijo smallint,datos text,cantidad int)",[r.clave,JSON.stringify(rows)])
  }
  assert.equal((await target.query('update desafios_ppay.control set revision=$1 where id=1 returning revision',[revision])).rows.length,1)
  await target.query('commit')
 }catch(e){await target.query('rollback');throw e}
}
if(require.main===module)withBackup(async(db,key)=>{
 if(process.argv[2]==='listar')return console.table((await db.query('select id,fecha from '+table+' where parte=0 order by fecha desc')).rows)
 if(process.argv[2]==='verificar'){
  const id=process.argv[3]
  const {version,items,runs,revision}=await read(db,key,id,0)
  assert.equal(version,1)
  let entries=0
  for(const [i,r] of runs.entries()){
   assert(items.some(d=>d.clave===r.desafio))
   const rows=await read(db,key,id,i+1)
   let count=0
   for(const row of rows){
    const bytes=Buffer.from(row.datos,'base64')
    assert.equal(row.prefijo===256?bytes.toString().split('\n').length:bytes.length/16,row.cantidad)
    count+=row.cantidad
   }
   assert.equal(count,r.cantidad)
   entries+=count
  }
  return console.log({revision,desafios:items.length,listas:runs.length,participaciones:entries})
 }
 assert.equal(process.argv[2],'restaurar')
 const target=connection(process.env.PPAY_RECOVERY_URL)
 try{await target.connect();await restore(db,key,process.argv[3],target);console.log('Recuperación completa.')}finally{await target.end()}
}).catch(()=>{console.error('No se pudo completar la operación. Revisá las conexiones, la clave y el destino.');process.exitCode=1})
async function scheduled(){
 const panel=require('./panel'),pool=require('./db')
 const {backup_days}=await panel.config()
 if(!backup_days)return
 try{
  const result=await create(pool,backup_days)
  if(result)await panel.audit(pool,null,'Respaldo automático',result.id)
 }catch{
  await panel.audit(pool,null,'Respaldo pendiente','Revisá la conexión, la clave y el espacio disponible.')
 }
}
module.exports={status,create,snapshot,restore,scheduled}
