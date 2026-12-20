const fs=require('node:fs')
const path=require('node:path')
const space=require('./espacio')
const {randomUUID,createHash}=require('node:crypto')
const {safeUrl,DEFAULT_URL,codeOf,sheets,readIds,ensure,periodOf}=require('./libro')
const {catalogFromBook}=require('./catalogo')
const config=path.join(process.env.LOCALAPPDATA||'.','DesafiosPPay','libro-ymnsvkpplljumactkjsb.json')
const basePeriod='2026-12'
async function sources(){
 if(process.env.VERCEL){
  const links={}
  const {rows}=await require('./db').query("select distinct on (mes) coalesce(datos->>'period',left(datos->>'start',7)) mes,datos->>'sourceUrl' link from desafios_ppay.desafios where datos->>'sourceUrl' is not null order by mes,orden")
  for(const {mes,link} of rows)links[mes]=link
  return links
 }
 const saved=fs.existsSync(config)?JSON.parse(fs.readFileSync(config,'utf8')):{}
 return {[basePeriod]:saved.url||DEFAULT_URL,...saved.months}
}
async function source(period=basePeriod){
 ensure(/^20\d\d-(0[1-9]|1[0-2])$/.test(period),'Mes inválido.')
 const url=(await sources())[period]||(period===basePeriod?DEFAULT_URL:'')
 return url?safeUrl(url).href:''
}
async function remember(url,period){
 if(process.env.VERCEL||url===await source(period))return
 const file=config+'.'+randomUUID()
 fs.writeFileSync(file,JSON.stringify({months:{...await sources(),[period]:url}}),{flag:'wx'})
 fs.renameSync(file,config)
}
async function plan(url,snap,tabs,details,reader=readIds,period=basePeriod,keepUploads=true){
 const rows=[],records=[],uploads={}
 const existing=new Set(snap.records.filter(d=>periodOf(d)===period).map(d=>codeOf(d.code)))
 const digest=createHash('sha256').update(JSON.stringify([url,period,snap.revision]))
 const codes=new Set([...tabs.keys(),...details.rows.keys(),...details.problems.keys()])
 for(const code of [...codes].sort()){
  const row={code,count:null,action:'Ya existe'}
  rows.push(row)
  // Volver a importar el mes no debe pisar las listas que ya corrigió el equipo.
  if(existing.has(code))continue
  const info=details.rows.get(code)
  if(!info){row.action=details.problems.get(code)||'Falta la ficha';continue}
  if(!tabs.has(code)){row.action='Falta la pestaña de IDs';continue}
  let list
  try{list=await reader(tabs.get(code),code)}
  catch(e){row.action=e.publicMessage||'No se pudo leer la lista';continue}
  const ids=[...list.ids].sort()
  if(!ids.length){row.action='Lista vacía';continue}
  const key=randomUUID(),chunks=[]
  digest.update(JSON.stringify(info))
  for(let offset=0;offset<ids.length;offset+=1000){
   const chunk=ids.slice(offset,offset+1000).join('\n')
   if(keepUploads)chunks.push(chunk)
   if(offset)digest.update('\n')
   digest.update(chunk)
  }
  records.push({...info,uid:randomUUID(),runs:[{key,count:ids.length,day:''}]})
  if(keepUploads)uploads[key]=chunks
  row.count=ids.length;row.action='Crear'
 }
 digest.update(JSON.stringify(rows))
 return {rows,records,uploads,signature:digest.digest('hex')}
}
let active=false
async function scan(url,apply,signature,automatic,period,actor){
 ensure(!active,'Hay una revisión en curso. Volvé a intentar en unos segundos.')
 active=true
 try{
  // Un enlace guardado no debe recrear un mes eliminado.
  const {execute}=require('./api')
  const snap=await execute('/catalog',{})
  if(automatic&&!snap.records.some(d=>d.sourceUrl&&(d.period||d.start.slice(0,7))===period))return {changes:0,rows:[]}
  const link=safeUrl(url).href
  const tabs=await sheets(link)
  const year=link.split('/').pop().match(/20\d{2}/)?.[0]
  ensure(!year||year===period.slice(0,4),'El año del enlace no coincide con el seleccionado.')
  const month=['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'][Number(period.slice(5))-1]
  ensure([...tabs.keys()].every(k=>k.endsWith(month)),'Las pestañas no corresponden al mes elegido.')
  const details=await catalogFromBook(tabs,link,period)
  ensure([...details.rows.keys()].every(k=>k.endsWith(month)),'Hay códigos Data de otro mes.')
  const {records,rows,uploads,signature:current}=await plan(link,snap,tabs,details,readIds,period,apply)
  const result={url:link,rows,changes:records.length,signature:current}
  if(records.length){
   result.space=await space.inspect(require('./db'),space.estimate(records))
   if(result.space.blocked){
    if(apply)space.stop(result.space.message)
    for(const row of rows)if(row.action==='Crear')row.action='Sin espacio suficiente'
   }
  }
  if(!apply)return result
  ensure(automatic||current===signature,'La fuente o el catálogo cambió. Volvé a revisar el enlace.')
  if(records.length){
   await execute('/save',{delta:true,revision:snap.revision,records,uploads,removed:[],newOnly:true},actor)
   result.snapshot=await execute('/catalog',{})
  }
  if(!automatic)await remember(link,period)
  return result
 }catch(e){
  if(e.status)throw e
  throw Object.assign(Error('import'),{status:502,publicMessage:'No se pudo completar la revisión. Comprobá la conexión y la URL.'})
 }finally{active=false}
}
async function processBook({url,apply,signature,period=basePeriod},actor){
 const saved=await source(period)
 return scan(url||saved,apply===true,signature,false,period,actor)
}
let running=false
function startMonitor(){
 if(running)return
 running=true
 async function tick(){
  try{
   await require('./respaldo').scheduled().catch(()=>console.warn('Respaldo pendiente'))
   for(const period of Object.keys(await sources())){
    try{
     const result=await scan(await source(period),true,null,true,period)
     console.log('Revisión mensual:',period,result.changes,'desafíos creados.',result.rows.map(x=>x.code+' '+x.action).join(' | '))
    }catch(e){console.warn(period,e.publicMessage||'Revisión pendiente.')}
   }
  }catch(e){console.warn('Revisión pendiente.',e.publicMessage||'Se reintentará en la próxima revisión.')}
  finally{setTimeout(tick,3600000).unref()}
 }
 tick()
}
async function scheduled(){
 const results=[]
 for(const [period,url] of Object.entries(await sources())){
  const result=await scan(url,true,null,true,period)
  results.push({period,created:result.changes})
 }
 return results
}
module.exports={processBook,plan,startMonitor,source,scheduled}
if(require.main===module)processBook({}).then(x=>console.log(x.rows)).catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>require('./db').end())
