const DEFAULT_URL='https://basedeconocimientos.custhelp.com/euf/assets/Telecom/Personal%20Pay%202/DesafiosDociembre2026.htm'
const root=new URL('.',DEFAULT_URL)
// Excel puede mostrar el código Data 08NOV como fecha «8-nov».
const codeOf=s=>s.toUpperCase().replace(/\s+/g,'').replace(/^(\d{1,2})-?([A-Z]{3})$/,(_,day,month)=>day.padStart(2,'0')+month)
function ensure(ok,message){if(!ok)throw Object.assign(Error(message),{status:400,publicMessage:message})}
function safeUrl(input){
 let u
 try{u=new URL(input)}catch{}
 ensure(u&&u.origin===root.origin&&!u.username&&!u.password&&u.pathname.startsWith(root.pathname)&&/^[a-z0-9_%.-]+\.html?$/i.test(u.pathname.slice(root.pathname.length))&&!/%(?:2f|5c|25)/i.test(u.pathname),'Usá la URL del libro HTML de Personal Pay.')
 u.search='';u.hash='';return u
}
async function* content(url,limit,label='Hoja'){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(120000)})
 ensure(response.ok,'No se pudo abrir una hoja del libro.')
 let bytes=0
 for await(const chunk of response.body){
  bytes+=chunk.length
  ensure(bytes<=limit,label+' supera los '+limit/1000000+' MB admitidos.')
  yield Buffer.from(chunk).toString('latin1')
 }
}
async function sheets(input){
 const url=safeUrl(input)
 let text=''
 for await(const part of content(url,2000000,'Libro mensual'))text+=part
 const result=new Map()
 for(const [,block] of text.matchAll(/<x:ExcelWorksheet>([\s\S]*?)<\/x:ExcelWorksheet>/gi)){
  const code=codeOf(block.match(/<x:Name>([^<]+)<\/x:Name>/i)?.[1]||'')
  const main=/^DESAF.{1,2}OS?$/.test(code)
  if(!main&&!/^\d{2}[A-Z]{3}$/.test(code))continue
  const ref=block.match(/<x:WorksheetSource\s+HRef=["']([^"']+)["']/i)?.[1]
  ensure(ref&&/^[\w%. -]+\/sheet\d+\.htm[l]?$/i.test(ref)&&!ref.includes('..')&&!/%(?!20)/.test(ref),'Referencia de hoja inválida.')
  if(main){result.catalogUrl=new URL(ref,url);continue}
  ensure(!result.has(code),'Pestaña repetida: '+code)
  result.set(code,new URL(ref,url))
 }
 ensure(result.size&&result.size<=40,'No se encontraron pestañas con códigos Data válidos.')
 return result
}
async function readIds(url,code){
 let buffer='',header=false,finished=false,duplicates=0,invalid=0
 const ids=new Set()
 for await(const part of content(url,180000000,code)){
  buffer+=part
  let start=0,end
  while((end=buffer.indexOf('</tr>',start))!==-1){
   const row=buffer.slice(start,end);start=end+5
   const cells=Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),m=>m[1].replace(/<[^>]+>|&nbsp;/gi,'').trim())
   if(!cells.some(Boolean))continue
   if(!header){ensure(cells[0]?.toLowerCase()==='client_id',code+': falta la columna client_id.');header=true;continue}
   const id=cells[0].toLowerCase()
   if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||cells.slice(1).some(Boolean)){invalid++;continue}
   if(ids.has(id))duplicates++
   ids.add(id)
  }
  buffer=buffer.slice(start)
  if(buffer.includes('</table>'))finished=true
  ensure(buffer.length<2000000,'Formato de tabla no reconocido en '+code)
 }
 ensure(finished&&header&&ids.size,code+': hoja incompleta o vacía.')
 ensure(!invalid,code+': hay '+invalid+' filas inválidas. No se importó la hoja.')
 return {ids,duplicates}
}
async function load(url=DEFAULT_URL){
 const tabs=await sheets(url),groups=[]
 for(const [code,href] of tabs)groups.push({code,...await readIds(href,code)})
 return groups
}
function periodOf(d){return d.period||d.start.slice(0,7)}
const dataKey=d=>periodOf(d)+'/'+codeOf(d.code)
module.exports={load,codeOf,safeUrl,DEFAULT_URL,sheets,readIds,content,ensure,periodOf,dataKey}
if(require.main===module)(async()=>{
 const groups=await load(),seen=new Set()
 for(const {code,ids,duplicates} of groups){
 let overlap=0;for(const id of ids){if(seen.has(id))overlap++;seen.add(id)}
 console.log(code,ids.size,{duplicates,overlap})
 }
})().catch(e=>console.error(e.message))
