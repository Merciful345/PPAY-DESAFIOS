const crypto=require('node:crypto')
const access=require('./access')
const db=require('./db')
const rights=['edit','ids','import','delete','stats']
const hash=(value,viewer)=>crypto.createHash('sha256').update(viewer?'viewer:'+value:value).digest('hex')
function requireValue(ok,status=400){
 if(!ok)throw Object.assign(Error('Solicitud inválida'),{status})
}
async function transaction(action){
 const c=await db.connect()
 try{
  await c.query('begin')
  const result=await action(c)
  await c.query('commit')
  return result
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
}
function audit(c,user,action,detail=''){
 return c.query('insert into ppay_panel.events(actor,action,detail) values($1,$2,$3)',[user?.actor||'Sistema',action,String(detail).slice(0,180)])
}
async function login({username='',password}){
 requireValue(typeof username==='string')
 const name=username.trim().toLowerCase()
 requireValue(!name||/^[a-z0-9_.-]{3,40}$/.test(name),401)
 const token=crypto.randomBytes(32).toString('hex')
 return transaction(async c=>{
  let role='admin',account
  if(name){
   account=(await c.query('select pass,permissions from ppay_panel.accounts where name=$1 and enabled for share',[name])).rows[0]
   if(!account){access.encode('invalid');requireValue(false,401)}
   access.verify(password,account)
  }else{
   try{access.verify(password,'admin')}
   catch(e){if(e.status!==401)throw e;role='plus'}
  }
  if(role==='plus'){
   // Evitamos que alguien entre con la clave inicial mientras se guarda la nueva.
   await c.query('select pg_advisory_xact_lock_shared(81745219)')
   const {rows:[saved]}=await c.query("select pass from ppay_panel.accounts where name='/plus'")
   try{access.verify(password,saved||role)}catch(e){if(e.status===503)requireValue(false,401);throw e}
  }
  const viewer=account?.permissions.length===0
  await c.query('delete from ppay_panel.sessions where expires<=now()')
  await c.query('insert into ppay_panel.sessions(id,digest,level,account,viewer) values($1,$2,$3,$4,$5)',[crypto.randomUUID(),hash(token,viewer),role,name||null,viewer])
  await audit(c,{actor:name||('/'+role)},viewer?'Ingreso de consulta':'Inicio de sesión')
  if(viewer)return {token,role:'viewer'}
  return {token,role,permissions:account?.permissions||rights}
 })
}
async function session(token,viewer=false){
 requireValue(typeof token==='string'&&/^[0-9a-f]{64}$/.test(token),403)
 const {rows:[user]}=await db.query(`select s.id,s.level,coalesce(s.account,'/'||s.level) actor,a.pass,a.permissions
  from ppay_panel.sessions s left join ppay_panel.accounts a on a.name=case when s.level='plus' then '/plus' else s.account end
  where digest=$1 and s.viewer=$2 and expires>now() and (account is null or a.enabled)`,[hash(token,viewer),viewer])
 requireValue(user,403)
 user.permissions??=rights
 return user
}
function permit(user,path,body){
 if(user.level==='plus')return
 const can=k=>user.permissions.includes(k)
 if(path==='/upload-part'||path==='/append-ids')return requireValue(can('edit')&&can('ids'),403)
 if(['/updates','/catalog','/revision','/lookup','/query-count','/verify','/logout'].includes(path))return
 if(path==='/save'){
  requireValue(body.delta===true&&Array.isArray(body.records)&&body.records.length<=1&&Array.isArray(body.removed),403)
  if(body.removed.length)requireValue(can('delete')&&!body.records.length,403)
  else requireValue(can('edit')&&(!Object.keys(body.uploads||{}).length||can('ids')),403)
  return
 }
 const right={'/book-source':'import','/workbook':'import','/stats':'stats','/list':'ids','/remove-id':'ids'}[path]
 requireValue(right&&can(right),403)
}
async function profile(actor){
 return (await db.query('select * from ppay_panel.profiles where actor=$1',[actor])).rows[0]||{}
}
async function saveProfile(c,actor,data){
 requireValue(data&&typeof data==='object')
 const values=['full_name','employee_code','team','position_name','supervisor'].map(key=>{
  const v=data[key]??''
  requireValue(typeof v==='string'&&v.length<=100)
  return v.trim()
 })
 values[1]=values[1].toUpperCase()||null
 requireValue(!values[1]||/^U[0-9]{5,99}$/.test(values[1]))
 try{
  await c.query(`insert into ppay_panel.profiles(actor,full_name,employee_code,team,position_name,supervisor)
   values($1,$2,$3,$4,$5,$6) on conflict(actor) do update set full_name=$2,employee_code=$3,team=$4,position_name=$5,supervisor=$6`,[actor,...values])
 }catch(e){if(e.code==='23505')throw Object.assign(Error('Código duplicado'),{status:409,publicMessage:'Ese usuario U ya está asignado a otra cuenta.'});throw e}
}
async function personalPassword(user,{current,next}){
 if(user.level==='plus')return change(user,{kind:'plus-password',current,next})
 requireValue(!user.actor.startsWith('/'),403)
 requireValue(typeof next==='string'&&next.trim().length>=12&&next.length<=256&&next!==current)
 access.verify(current,user)
 return transaction(async c=>{
  const updated=await c.query(`update ppay_panel.accounts set pass=$1,updated=now()
   where name=$2 and enabled and pass=$3 and exists
   (select 1 from ppay_panel.sessions where id=$4 and expires>now())`,
   [access.encode(next),user.actor,user.pass,user.id])
  requireValue(updated.rowCount,403)
  await c.query('delete from ppay_panel.sessions where account=$1 and id<>$2',[user.actor,user.id])
  await audit(c,user,'Contraseña personal actualizada')
  return {ok:true}
 })
}
async function change(user,body){
 requireValue(user.level==='plus',403)
 return transaction(async c=>{
  if(body.kind==='plus-password'){
   const {current,next}=body
   requireValue(typeof next==='string'&&next.trim().length>=12&&next.length<=256&&next!==current)
   await c.query('select pg_advisory_xact_lock(81745219)')
   const {rows:[saved]}=await c.query("select pass from ppay_panel.accounts where name='/plus'")
   access.verify(current,saved||'plus')
   requireValue((await c.query("select id from ppay_panel.sessions where id=$1 and level='plus' and expires>now()",[user.id])).rowCount,403)
   await c.query("insert into ppay_panel.accounts(name,pass,permissions) values('/plus',$1,$2) on conflict(name) do update set pass=excluded.pass,updated=now()",[access.encode(next),rights])
   await c.query("delete from ppay_panel.sessions where level='plus' and id<>$1",[user.id])
   await audit(c,user,'Contraseña de Admin+ actualizada')
  }else if(body.kind==='profile'){
   requireValue(['/admin','/plus'].includes(body.name))
   await saveProfile(c,body.name,body.profile)
   await audit(c,user,'Perfil actualizado',body.name)
  }else if(body.kind==='account'){
   const {name,enabled,permissions,password,create}=body
   requireValue(typeof name==='string'&&/^[a-z0-9_.-]{3,40}$/.test(name)&&!['admin','plus'].includes(name))
   requireValue(typeof enabled==='boolean'&&Array.isArray(permissions)&&permissions.every(x=>rights.includes(x)))
   requireValue(!permissions.includes('ids')||permissions.includes('edit'))
   requireValue(typeof password==='string'&&((!create&&!password)||password.length>=12&&password.length<=256))
   const args=[name,password?access.encode(password):null,enabled,permissions]
   const result=await c.query(create?
    'insert into ppay_panel.accounts(name,pass,enabled,permissions) values($1,$2,$3,$4) on conflict do nothing':
    'update ppay_panel.accounts set pass=coalesce($2,pass),enabled=$3,permissions=$4,updated=now() where name=$1',args)
   requireValue(result.rowCount,409)
   if(body.profile!==undefined)await saveProfile(c,name,body.profile)
   await c.query('delete from ppay_panel.sessions where account=$1',[name])
   await audit(c,user,create?'Alta de administrador':enabled?'Edición de administrador':'Administrador deshabilitado',name)
  }else if(body.kind==='revoke'){
   requireValue(body.id!==user.id)
   const {rows:[s]}=await c.query("delete from ppay_panel.sessions where id=$1 returning coalesce(account,'/'||level) actor",[body.id])
   if(s)await audit(c,user,'Sesión cerrada a distancia',s.actor)
  }else if(body.kind==='notice'){
   requireValue(typeof body.notice==='string'&&body.notice.length<=400)
   await c.query('update ppay_panel.config set notice=$1 where id=1',[body.notice.trim()])
   await audit(c,user,body.notice.trim()?'Comunicado publicado':'Comunicado retirado')
  }else if(body.kind==='schedule'){
   requireValue([0,1,7,30].includes(body.backup_days))
   await c.query('update ppay_panel.config set backup_days=$1 where id=1',[body.backup_days])
   await audit(c,user,'Frecuencia de respaldo',body.backup_days?body.backup_days+' días':'Desactivada')
  }else if(body.kind==='site-access'){
   requireValue(typeof body.required==='boolean')
   const changed=await c.query('update ppay_panel.config set login_required=$1 where id=1 and login_required<>$1',[body.required])
   if(changed.rowCount){
    await c.query('delete from ppay_panel.sessions where viewer')
    await audit(c,user,'Acceso al sitio',body.required?'Inicio de sesión obligatorio':'Acceso público')
   }
  }else if(body.kind==='config'){
   requireValue(typeof body.maintenance==='boolean'&&typeof body.accent==='string'&&/^#[a-f0-9]{6}$/i.test(body.accent))
   await c.query('update ppay_panel.config set maintenance=$1,accent=$2 where id=1',[body.maintenance,body.accent])
   await audit(c,user,'Configuración modificada',body.maintenance?'Mantenimiento activo':'Servicio disponible')
  }else requireValue(false)
  return {ok:true}
 })
}
async function config(){
 return (await db.query('select notice,maintenance,accent,backup_days,login_required from ppay_panel.config where id=1')).rows[0]
}
async function updates(){
 return (await db.query(`select id,revision,to_char(published,'YYYY-MM-DD') as day,kind,title,description
  from ppay_panel.updates order by published desc,id desc`)).rows
}
async function changeUpdate(user,{action,id,revision,day,kind,title,description}){
 requireValue(user.level==='plus',403)
 requireValue(['create','edit','delete'].includes(action))
 if(action!=='create')requireValue(Number.isInteger(id)&&Number.isInteger(revision))
 if(action!=='delete'){
  requireValue(typeof day==='string'&&/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day)
  requireValue(['fix','update'].includes(kind))
  requireValue(typeof title==='string'&&title.trim()&&title.length<=120)
  requireValue(typeof description==='string'&&description.trim()&&description.length<=2000)
 }
 return transaction(async c=>{
  let result
  if(action==='delete'){
   result=await c.query('delete from ppay_panel.updates where id=$1 and revision=$2 returning title',[id,revision])
  }else{
   const values=[day,kind,title.trim(),description.trim()]
   result=action==='create'
    ?await c.query('insert into ppay_panel.updates(published,kind,title,description) values($1,$2,$3,$4) returning title',values)
    :await c.query('update ppay_panel.updates set published=$1,kind=$2,title=$3,description=$4,revision=revision+1 where id=$5 and revision=$6 returning title',[...values,id,revision])
  }
  requireValue(result.rowCount,409)
  await audit(c,user,{create:'Publicación creada',edit:'Publicación editada',delete:'Publicación eliminada'}[action],result.rows[0].title)
  return {ok:true}
 })
}
async function suggest(user,message){
 requireValue(typeof message==='string'&&message.trim()&&message.length<=1000)
 const actor=user?.actor||'Visitante'
 return transaction(async c=>{
  await c.query('select pg_advisory_xact_lock(81745220)')
  const {rows:[recent]}=await c.query("select count(*) n, bool_or(actor=$1 and message=$2) duplicate from ppay_panel.suggestions where created>now()-interval '1 minute'",[actor,message.trim()])
  if(recent.duplicate)return {ok:true}
  requireValue(Number(recent.n)<30,429)
  await c.query('insert into ppay_panel.suggestions(id,actor,message) values($1,$2,$3)',[crypto.randomUUID(),actor,message.trim()])
  return {ok:true}
 })
}
async function suggestions(user,{id,reviewed,page=0}){
 requireValue(user.level==='plus',403)
 requireValue(Number.isSafeInteger(page)&&page>=0&&page<1000000)
 if(id!==undefined){
  requireValue(typeof reviewed==='boolean'&&typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id))
  requireValue((await db.query('update ppay_panel.suggestions set reviewed=$2 where id=$1',[id,reviewed])).rowCount,404)
 }
 const {rows}=await db.query('select * from ppay_panel.suggestions order by reviewed,created desc,id limit 21 offset $1',[page*20])
 return {items:rows.slice(0,20),more:rows.length>20}
}
async function dashboard(user){
 const rows=async sql=>(await db.query(sql)).rows
 const start=Date.now()
 const settings=await config()
 const latency=Date.now()-start
 const [accounts,sessions,events,hours,hits,profiles]=await Promise.all([
  rows("select name,enabled,permissions,updated from ppay_panel.accounts where name<>'/plus' order by name"),
  rows("select id,coalesce(account,'/'||level) || case when viewer then ' · Consulta' else '' end actor,created,expires from ppay_panel.sessions where expires>now() order by created desc"),
  rows('select * from ppay_panel.events order by stamp desc limit 150'),
  rows("select to_char(hour,'YYYY-MM-DD HH24') as hour,total,misses from ppay_panel.metrics where hour>=date_trunc('day',now() at time zone 'America/Argentina/Buenos_Aires')-interval '29 days' order by hour"),
  rows("select code,sum(total)::int total from ppay_panel.hits where day>=(now() at time zone 'America/Argentina/Buenos_Aires')::date-29 group by code order by total desc limit 10"),
  rows('select * from ppay_panel.profiles')
 ])
 return {settings,latency,profiles,accounts,sessions,events,hours,hits,current:user.id}
}
async function metric(keys){
 await db.query(`with t as (select now() at time zone 'America/Argentina/Buenos_Aires' as dt),
 hourly as (insert into ppay_panel.metrics select date_trunc('hour',dt),1,$2 from t
 on conflict(hour) do update set total=metrics.total+1,misses=metrics.misses+excluded.misses)
 insert into ppay_panel.hits select distinct dt::date,concat(d.datos->>'period',' · ',d.datos->>'code'),1 from t,desafios_ppay.desafios d join desafios_ppay.lanzamientos l on d.clave=l.desafio
 where l.clave=any($1::uuid[]) on conflict(day,code) do update set total=hits.total+1`,[keys,keys.length?0:1])
}
module.exports={audit,login,session,permit,change,config,dashboard,metric,personalPassword,suggest,suggestions,profile,updates,changeUpdate}
