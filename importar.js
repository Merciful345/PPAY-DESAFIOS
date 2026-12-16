const fs=require('node:fs')
const path=require('node:path')
const {randomUUID,createHash}=require('node:crypto')
const {safeUrl,DEFAULT_URL,codeOf,sheets,readIds,ensure,periodOf}=require('./libro')
const {catalogFromBook}=require('./catalogo')
const config=path.join(process.env.LOCALAPPDATA,'DesafiosPPay','libro-mensual.json')
const basePeriod='2026-12'
function sources(){
 const saved=fs.existsSync(config)?JSON.parse(fs.readFileSync(config,'utf8')):{}
 return {[basePeriod]:saved.url||DEFAULT_URL,...saved.months}
}
function source(period=basePeriod){
 ensure(/^20\d\d-(0[1-9]|1[0-2])$/.test(period),'Mes inválido.')
 const url=sources()[period]
 return url?safeUrl(url).href:''
}
function remember(url,period){
 if(url===source(period))return
 const file=config+'.'+randomUUID()
 fs.writeFileSync(file,JSON.stringify({months:{...sources(),[period]:url}}),{flag:'wx'})
 fs.renameSync(file,config)
}
async function plan(url,snap,tabs,details,reader=readIds,period=basePeriod){
 const rows=[],records=[],uploads={}
 const existing=new Set(snap.records.filter(d=>periodOf(d)===period).map(d=>codeOf(d.code)))
 const digest=createHash('sha256').update(JSON.stringify([url,period,snap.revision]))
 const codes=new Set([...tabs.keys(),...details.rows.keys(),...details.problems.keys()])
 for(const code of [...codes].sort()){
  const row={code,count:null,action:'Ya existe'}
  rows.push(row)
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
  for(let offset=0;offset<ids.length;offset+=1000)chunks.push(ids.slice(offset,offset+1000).join('\n'))
  digest.update(JSON.stringify(info)).update(ids.join('\n'))
  records.push({...info,uid:randomUUID(),runs:[{key,count:ids.length,day:''}]})
  uploads[key]=chunks
  row.count=ids.length;row.action='Crear'
 }
 digest.update(JSON.stringify(rows))
 return {rows,records,uploads,signature:digest.digest('hex')}
}
let active=false
async function scan(url,apply,signature,automatic,period){
 ensure(!active,'Hay una revisión en curso. Volvé a intentar en unos segundos.')
 active=true
 try{
  const link=safeUrl(url).href
  const tabs=await sheets(link)
  const year=link.split('/').pop().match(/20\d{2}/)?.[0]
  ensure(!year||year===period.slice(0,4),'El año del enlace no coincide con el seleccionado.')
  const month=['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'][Number(period.slice(5))-1]
  ensure([...tabs.keys()].every(k=>k.endsWith(month)),'Las pestañas no corresponden al mes elegido.')
  const details=await catalogFromBook(tabs,link,period)
  ensure([...details.rows.keys()].every(k=>k.endsWith(month)),'Hay códigos Data de otro mes.')
  const {execute}=require('./api')
  const snap=await execute('/catalog',{})
  const {records,rows,uploads,signature:current}=await plan(link,snap,tabs,details,readIds,period)
  const result={url:link,rows,changes:records.length,signature:current}
  if(!apply)return result
  ensure(automatic||current===signature,'La fuente o el catálogo cambió. Volvé a revisar el enlace.')
  if(records.length){
   await execute('/save',{delta:true,revision:snap.revision,records,uploads,removed:[],newOnly:true})
   result.snapshot=await execute('/catalog',{})
  }
  if(!automatic)remember(link,period)
  return result
 }catch(e){
  if(e.status)throw e
  throw Object.assign(Error('import'),{status:502,publicMessage:'No se pudo completar la revisión. Comprobá la conexión y la URL.'})
 }finally{active=false}
}
function processBook({url,apply,signature,period=basePeriod}){
 const saved=source(period)
 return scan(url||saved,apply===true,signature,false,period)
}
let running=false
function startMonitor(){
 if(running)return
 running=true
 async function tick(){
  try{
   for(const period of Object.keys(sources())){
    try{
     const result=await scan(source(period),true,null,true,period)
     console.log('Revisión mensual:',period,result.changes,'desafíos creados.',result.rows.map(x=>x.code+' '+x.action).join(' | '))
    }catch(e){console.warn(period,e.publicMessage||'Revisión pendiente.')}
   }
  }catch(e){console.warn('Revisión pendiente.',e.publicMessage||'Se reintentará en la próxima revisión.')}
  finally{setTimeout(tick,3600000).unref()}
 }
 tick()
}
module.exports={processBook,plan,startMonitor,source}
if(require.main===module)processBook({}).then(x=>console.log(x.rows)).catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>require('./db').end())
