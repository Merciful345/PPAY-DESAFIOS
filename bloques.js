const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
// Los UUID se agrupan por el primer byte. El bloque 256 queda para los demás formatos.
function prefix(id){return uuid.test(id)?parseInt(id.slice(0,2),16):256}
function bytes(id){return Buffer.from(id.replaceAll('-',''),'hex')}
function encode(k,ids){
 return k===256?Buffer.from(ids.join('\n')):Buffer.from(ids.join('').replaceAll('-',''),'hex')
}
function unpack(k,b){
 if(k===256)return b.toString().split('\n')
 const ids=[]
 for(let i=0;i<b.length;i+=16){
  const h=b.toString('hex',i,i+16)
  ids.push(h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20))
 }
 return ids
}
function locate(b,id){
 if(!uuid.test(id))return unpack(256,b).indexOf(id)
 const key=bytes(id)
 let lo=0,hi=b.length/16
 while(lo<hi){
  const mid=(lo+hi)>>>1
  const cmp=b.compare(key,0,16,mid*16,mid*16+16)
  if(cmp===0)return mid
  if(cmp<0)lo=mid+1
  else hi=mid
 }
 return -1
}
async function save(c,key,chunks,expected){
 const groups=Array.from({length:257},()=>[])
 const invalid=()=>Object.assign(Error('Lista inválida'),{status:400})
 for(const chunk of chunks)for(const id of chunk.split('\n')){
  if(!/^[-a-zA-Z0-9_.:@]{1,512}$/.test(id))throw invalid()
  const k=prefix(id)
  groups[k].push(k===256?id:id.toLowerCase())
 }
 const rows=[]
 let total=0
 for(const [k,ids] of groups.entries()){
  if(!ids.length)continue
  // La búsqueda binaria de locate depende de este orden.
  ids.sort()
  if(ids.some((v,i)=>i&&ids[i-1]===v))throw invalid()
  total+=ids.length
  rows.push({k,n:ids.length,b:encode(k,ids).toString('base64')})
 }
 if(!total||total!==expected)throw invalid()
 await c.query("insert into desafios_ppay.bloques select $1,k,decode(b,'base64'),n from jsonb_to_recordset($2::jsonb) as t(k smallint,n int,b text)",[key,JSON.stringify(rows)])
}
async function lookup(c,id){
 const {rows}=await c.query('select lanzamiento,contenido from desafios_ppay.bloques where prefijo=$1',[prefix(id)])
 return rows.filter(r=>locate(r.contenido,id)>=0).map(r=>r.lanzamiento)
}
async function list(c,key,offset,limit){
 const {rows}=await c.query('select prefijo,contenido,inicio::int from (select *,sum(cantidad) over(order by prefijo)-cantidad inicio from desafios_ppay.bloques where lanzamiento=$1) b where inicio<$2 and inicio+cantidad>$3 order by prefijo',[key,offset+limit,offset])
 return rows.flatMap(r=>unpack(r.prefijo,r.contenido).slice(Math.max(0,offset-r.inicio),offset+limit-r.inicio))
}
async function remove(c,uid,id){
 const k=prefix(id)
 const {rows:[r]}=await c.query('select b.* from desafios_ppay.bloques b join desafios_ppay.lanzamientos l on l.clave=b.lanzamiento where l.desafio=$1 and b.prefijo=$2 for update',[uid,k])
 const i=r?locate(r.contenido,id):-1
 if(i<0)return []
 const params=[r.lanzamiento,k]
 if(r.cantidad===1)await c.query('delete from desafios_ppay.bloques where lanzamiento=$1 and prefijo=$2',params)
 else{
  const b=r.contenido
  const next=k===256?encode(k,unpack(k,b).filter(v=>v!==id)):Buffer.concat([b.subarray(0,i*16),b.subarray((i+1)*16)])
  await c.query('update desafios_ppay.bloques set contenido=$3,cantidad=cantidad-1 where lanzamiento=$1 and prefijo=$2',[...params,next])
 }
 return [r.lanzamiento]
}
async function append(c,key,chunks){
 const groups=new Map()
 for(const chunk of chunks)for(const id of chunk.split('\n')){
  if(!/^[-a-zA-Z0-9_.:@]{1,512}$/.test(id))throw Object.assign(Error('ID inválido'),{status:400})
  const k=prefix(id)
  if(!groups.has(k))groups.set(k,new Set())
  groups.get(k).add(k===256?id:id.toLowerCase())
 }
 const before=await c.query('select prefijo,contenido from desafios_ppay.bloques where lanzamiento=$1 and prefijo=any($2::smallint[])',[key,[...groups.keys()]])
 const old=new Map(before.rows.map(b=>[b.prefijo,b.contenido]))
 const rows=[]
 let added=0
 for(const [k,ids] of groups){
  const existing=old.has(k)?unpack(k,Buffer.from(old.get(k))):[]
  for(const id of existing)ids.add(id)
  if(ids.size===existing.length)continue
  added+=ids.size-existing.length
  rows.push({k,n:ids.size,b:encode(k,[...ids].sort()).toString('base64')})
  ids.clear()
 }
 if(added)await c.query(`insert into desafios_ppay.bloques(lanzamiento,prefijo,contenido,cantidad)
  select $1,k,decode(b,'base64'),n from jsonb_to_recordset($2::jsonb) as t(k smallint,n int,b text)
  on conflict(prefijo,lanzamiento) do update set contenido=excluded.contenido,cantidad=excluded.cantidad`,[key,JSON.stringify(rows)])
 return added
}
module.exports={save,lookup,list,remove,append}
