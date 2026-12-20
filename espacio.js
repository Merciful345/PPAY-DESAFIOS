// Presupuesto preventivo de la aplicación, en MB decimales.
const limit=1_000_000_000
function estimate(records,uploads){
 let bytes=Buffer.byteLength(JSON.stringify(records))*2
 for(const d of records)for(const run of d.runs){
  const chunks=uploads?.[run.key]
  if(uploads&&!chunks)continue
  // UUID de 16 bytes más margen para índices, páginas y bloques por lista.
  bytes+=131072
  if(!uploads){bytes+=run.count*24;continue}
  for(const chunk of chunks)for(const id of chunk.split('\n')){
   bytes+=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)?24:Math.max(24,2*(Buffer.byteLength(id)+1))
  }
 }
 return bytes
}
function stop(message){
 throw Object.assign(Error(message),{status:507,publicMessage:message})
}
async function inspect(db,needed){
 let used
 try{
  const result=await db.query('select pg_database_size(current_database()) as bytes')
  used=Number(result.rows[0].bytes)
 }catch{stop('No se pudo comprobar el espacio. Volvé a intentar antes de importar.')}
 if(!Number.isSafeInteger(used)||used<=0||!Number.isSafeInteger(needed)||needed<0)stop('No se pudo calcular el espacio necesario.')
 const available=Math.max(0,limit-used)
 const blocked=used+needed>limit
 const message=blocked?'Carga bloqueada. Se superaría el límite preventivo de '+limit/1e6+' MB. No se guardaron cambios.':''
 return {used,needed,available,limit,blocked,message}
}
async function guard(db,needed){
 const space=await inspect(db,needed)
 if(space.blocked)stop(space.message)
}
async function summary(db){
 const space=await inspect(db,0)
 const {rows}=await db.query(`select coalesce(nullif(d.datos->>'period',''),left(d.datos->>'start',7)) as period,
   count(*)::int as challenges,coalesce(sum(l.cantidad),0)::bigint as entries,
   coalesce(sum(b.bytes),0)::bigint as bytes
   from desafios_ppay.desafios d
   left join desafios_ppay.lanzamientos l on l.desafio=d.clave
   left join (select lanzamiento,sum(pg_column_size(contenido)) as bytes
              from desafios_ppay.bloques group by lanzamiento) b on b.lanzamiento=l.clave
   group by 1 order by 1 desc`)
 return {...space,months:rows}
}
module.exports={estimate,inspect,guard,stop,summary}
