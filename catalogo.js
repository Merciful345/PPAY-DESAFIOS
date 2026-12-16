const {decodeHTML}=require('entities')
const {codeOf,ensure,content}=require('./libro')
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const clean=s=>/^n\/?a$|^[-–]$/i.test(s)?'':s
function amount(raw){
 const value=clean(raw).replace(/[$%\s]/g,'').replace(/\.(?=\d{3}(?:\.|,|$))/g,'').replace(',','.')
 ensure(!value||/^\d+(?:\.\d+)?$/.test(value),'Importe o porcentaje inválido.')
 return value
}
function dates(raw,year,optional=false){
 if(optional&&!clean(raw))return ['','']
 const m=raw.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*(?:-|–|—|al|a)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/i)
 ensure(m,'Vigencia no reconocida.')
 function date(y,month,day){
  ensure(y&&+y>=2000&&+y<2200&&+month>=1&&+month<=12&&+day>=1&&+day<=new Date(Date.UTC(+y,+month,0)).getUTCDate(),'Fecha inválida o sin año.')
  return [y,month.padStart(2,'0'),day.padStart(2,'0')].join('-')
 }
 const startYear=Number(m[3]||year)
 const start=date(startYear,m[2],m[1]),end=date(m[6]||startYear+(+m[5]<+m[2]?1:0),m[5],m[4])
 ensure(end>=start,'Vigencia invertida.')
 return [start,end]
}
function parseCatalog(html,source,period){
 const rows=new Map(),problems=new Map()
 const year=new URL(source).pathname.split('/').pop().match(/20\d{2}/)?.[0]||period?.slice(0,4)
 let header=false
 for(const [,row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
  const cells=Array.from(row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),m=>decodeHTML(m[1].replace(/\s+/g,' ').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'')).replace(/[^\S\n]+/g,' ').replace(/ *\n */g,'\n').trim())
  if(!cells.some(Boolean))continue
  if(!header){ensure(cells.length>=9&&normalize(cells[1]).includes('data')&&normalize(cells[8]).includes('legal'),'No se reconocen las columnas de Desafío.');header=true;continue}
  const code=codeOf(cells[1]||'')
  if(!/^\d{2}[A-Z]{3}$/.test(code))continue
  try{
   ensure(!rows.has(code)&&!problems.has(code),'Código repetido en Desafío.')
   const [id,,name,prize,cap,pct,challenge,reward,legal]=cells
   ensure(name&&prize&&challenge&&legal,'Faltan datos del desafío.')
   const [start,end]=dates(challenge,year)
   const [from,until]=dates(reward,Number(start.slice(0,4))+(Number(reward.split('/')[1]?.match(/^\d+/)?.[0])<Number(start.slice(5,7))?1:0),true)
   const percent=amount(pct)
   ensure(+percent<=100,'Porcentaje inválido.')
   rows.set(code,{id:clean(id),code,name,prize,cap:amount(cap),pct:percent,start,end,from,until,legal,demo:false,sourceUrl:source,period:period||start.slice(0,7)})
  }catch(e){rows.delete(code);problems.set(code,e.publicMessage||'Datos incompletos.')}
 }
 ensure(header&&html.includes('</table>'),'Hoja de desafíos incompleta.')
 return {rows,problems}
}
async function catalogFromBook(tabs,source,period){
 ensure(tabs.catalogUrl,'No se encontró la pestaña Desafío.')
 let text=''
 for await(const part of content(tabs.catalogUrl,8000000))text+=part
 const bytes=Buffer.from(text,'latin1')
 return parseCatalog(new TextDecoder(/charset=windows-1252/i.test(text)?'windows-1252':'utf-8',{fatal:true}).decode(bytes),source,period)
}
module.exports={catalogFromBook,parseCatalog,dates}
