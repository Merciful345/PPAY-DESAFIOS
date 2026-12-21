const portrait=`<svg viewBox="0 0 48 48" aria-hidden="true">
 <rect width="48" height="48" fill="#dedcff"/>
 <path fill="#6555e8" d="M4 50q2-16 20-16t20 16"/>
 <path fill="#efaa85" d="M19 28h10v8q-5 6-10 0z"/>
 <rect x="13" y="9" width="22" height="24" rx="11" fill="#ffcea6"/>
 <path fill="#292450" d="M13 24Q6 6 21 6q15-6 16 7l-2 11-3-10q-6 5-16 3z"/>
 <g fill="#292450"><circle cx="20" cy="22" r="1.2"/><circle cx="28" cy="22" r="1.2"/></g>
 <path d="M21 27q3 3 6 0" stroke="#a34e48" stroke-width="1.4" stroke-linecap="round" fill="none"/>
</svg>`
function syncProfile(state){
 const enabled=Boolean(state.login_required&&state.actor&&(canManage()||viewToken))
 if($('adminExit'))$('adminExit').hidden=enabled
 if(!enabled){
  $('profileButton')?.remove()
  if($('myAccount')&&$('modal').open)$('modal').close()
  return
 }
 if($('profileButton'))return
 const button=document.createElement('button')
 button.id='profileButton'
 button.title='Mi cuenta'
 button.setAttribute('aria-label','Configuración de mi cuenta')
 button.setAttribute('aria-haspopup','dialog')
 button.innerHTML=portrait
 button.onclick=()=>openProfile(state.actor)
 theme.after(button)
}
let profileRequest=0
async function refreshAdminProfile(){
 const id=++profileRequest
 try{
  const state=await api('account')
  if(id===profileRequest)syncProfile(state)
 }catch{if(id===profileRequest)syncProfile({})}
}
function watchAdminProfile(){
 refreshAdminProfile()
 setInterval(refreshAdminProfile,30000)
 window.addEventListener('focus',refreshAdminProfile)
}
const profileFields={full_name:'Nombre y apellido',employee_code:'Usuario corporativo',position_name:'Puesto',team:'Equipo',supervisor:'Supervisor'}
async function openProfile(actor){
 show('Mi cuenta','<p id="profileLoading">Cargando perfil…</p>')
 const waiting=$('profileLoading')
 let profile
 try{
  const state=await api('account',{detail:true})
  if(!waiting.isConnected||!$('modal').open)return
  if(!state.login_required||state.actor!==actor){$('modal').close();syncProfile({});return}
  profile=state.profile
 }catch(e){waiting.textContent=e.message;return}
 const role=isPlus()?'Admin+':canManage()?'Administración':'Consulta'
 const login=actor.startsWith('/')?'Cuenta principal':actor
 const name=profile.full_name||login
 const info=[['Usuario corporativo',profile.employee_code],['Inicio de sesión',login],['Puesto',profile.position_name],['Equipo',profile.team],['Supervisor',profile.supervisor]]
 show('Mi cuenta',`<div id="myAccount">
 <div class="row profileHead">${portrait}<div><b>${esc(name)}</b><small>${role}</small></div></div>
 <dl class="profileData">${info.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value||'Sin asignar')}</dd></div>`).join('')}</dl>
 <div class="row between"><label for="myTheme">Tema en este navegador</label><select id="myTheme"><option value="light">Claro</option><option value="dark">Oscuro</option></select></div>
 ${actor==='/admin'?'':`<details><summary>Cambiar contraseña</summary>
 <form><label class="wide">Contraseña actual<input name="current" type="password" required maxlength="256" autocomplete="current-password"></label>
 <label class="wide">Nueva contraseña<input name="next" type="password" required minlength="12" maxlength="256" autocomplete="new-password" placeholder="Mínimo 12 caracteres"></label>
 <label class="wide">Repetí la nueva contraseña<input name="repeat" type="password" required maxlength="256" autocomplete="new-password"></label>
 <small class="wide">Al guardar se cerrarán tus otras sesiones.</small>
 <button class="primary wide">Guardar contraseña</button></form></details>`}
 <div role="status"></div><button class="plain danger" id="profileExit">Cerrar sesión</button></div>`)
 const box=$('myAccount'),form=box.querySelector('form'),msg=box.querySelector('[role=status]')
 $('modal').addEventListener('close',()=>box.remove(),{once:true})
 $('myTheme').value=document.documentElement.classList.contains('dark')?'dark':'light'
 $('myTheme').onchange=()=>theme.click()
 $('profileExit').onclick=canManage()?leaveAdmin:()=>$('viewerExit').click()
 if(form)form.onsubmit=async e=>{
  e.preventDefault()
  const {current,next,repeat}=Object.fromEntries(new FormData(form))
  if(next.trim().length<12||current===next){msg.textContent='Usá una contraseña distinta de al menos 12 caracteres.';return}
  if(next!==repeat){msg.textContent='Las contraseñas nuevas no coinciden.';return}
  const submit=form.querySelector('button')
  submit.disabled=true
  msg.textContent='Guardando…'
  try{
   const result=await api('account',{current,next})
   if(!result.ok){syncProfile({});return}
   form.reset()
   form.closest('details').open=false
   msg.textContent='Contraseña actualizada.'
  }catch(error){msg.textContent=error.message}
  finally{submit.disabled=false}
 }
}
function rememberViewer(token){
 viewToken=token
 try{
  if(token)sessionStorage.setItem('ppay.viewer',token)
  else sessionStorage.removeItem('ppay.viewer')
 }catch{}
}
function lockSite(){
 document.body.classList.add('sitePending')
 rememberViewer('')
 location.reload()
}
async function loadSite(){
 const gate=document.createElement('div')
 gate.id='siteGate'
 document.body.append(gate)
 async function refresh(){
  try{
   const state=await api('site')
   if(state.locked||state.maintenance||Boolean(state.login_required)!==Boolean(viewToken))return lockSite()
   $('noticeBar').textContent=state.notice
   $('noticeBar').hidden=!state.notice
   document.documentElement.style.setProperty('--siteAccent',state.accent)
  }catch{if(viewToken)lockSite()}
 }
 const showGate=(text,label,action)=>{
  gate.innerHTML='<h2>'+text+'</h2><button class="primary">'+label+'</button>'
  gate.querySelector('button').onclick=action
 }
 let s
 try{s=await api('site')}catch{
  showGate('No se pudo conectar al sitio','Reintentar',()=>location.reload())
  setTimeout(()=>{if(!document.querySelector('.accessBox'))location.reload()},15000)
  return false
 }
 if(s.maintenance){
  showGate('Estamos en mantenimiento','Volver a intentar',()=>location.reload())
  setTimeout(()=>location.reload(),60000)
  return false
 }
 if(s.locked){
  rememberViewer('')
  const enter=async()=>{
   const result=await authorize('Iniciar sesión','Ingresá para consultar desafíos y beneficios.',
    (password,username)=>api('site-login',{password,username}),'Ingresar')
   if(!result)return
   gate.remove()
   await boot(result)
  }
  showGate('Acceso con cuenta','Iniciar sesión',enter)
  const poll=setInterval(async()=>{
   if(!gate.isConnected){clearInterval(poll);return}
   try{if(!(await api('site')).locked&&gate.isConnected)location.reload()}catch{}
  },30000)
  await enter()
  return false
 }
 gate.remove()
 if(!s.login_required)rememberViewer('')
 else{
  const exit=document.createElement('button')
  exit.id='viewerExit'
  exit.className='plain'
  exit.textContent='Cerrar sesión'
  exit.onclick=()=>{api('site-logout').catch(()=>{});lockSite()}
  $('loginLink').replaceWith(exit)
 }
 syncProfile(s)
 const banner=document.createElement('div')
 banner.id='noticeBar'
 banner.textContent=s.notice
 banner.hidden=!s.notice
 document.querySelector('header').after(banner)
 document.documentElement.style.setProperty('--siteAccent',s.accent)
 document.body.classList.remove('sitePending')
 setInterval(refresh,30000)
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 window.addEventListener('focus',refresh)
 return true
}
function mountPanel(){
 const names=['Resumen','Usuarios','Estadísticas','Auditoría','Bases de datos','Respaldos','Comunicados','Configuración','Seguridad','Sugerencias','Actualizaciones']
 const icons=['grid','card','bolt','edit','bag','cal','flag','grid','card','edit','cal']
 const rights={edit:'Crear y editar desafíos',ids:'Gestionar y descargar IDs',import:'Importar por URL',delete:'Eliminar desafíos individuales',stats:'Ver estadísticas'}
 const dateTime=v=>new Date(v).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'})
 const num=n=>Number(n).toLocaleString('es-AR')
 const box=document.createElement('main')
 box.id='panelPlus'
 box.innerHTML='<aside><strong>Admin+</strong>'+names.map((n,i)=>'<button data-page="'+i+'">'+icon(icons[i])+n+'</button>').join('')+'<button id="backCatalog">'+icon('cal')+'Gestionar desafíos</button></aside><div class="panelBody"><div class="row between"><h1 id="panelTitle"></h1><button class="link" id="reloadPanel">Actualizar</button></div><div id="panelContent" aria-live="polite"></div></div>'
 const main=$('appMain')
 main.before(box)
 const entry=document.createElement('button')
 entry.textContent='Admin+'
 entry.id='panelEntry'
 entry.onclick=()=>open(0)
 $('home').before(entry)
 const close=()=>{main.hidden=false;box.hidden=true;entry.classList.remove('on')}
 for(const id of ['home','catalog','launch'])$(id).addEventListener('click',close,true)
 $('backCatalog').onclick=()=>{$('home').click()}
 const area=$('panelContent')
 let page=0,nonce=0
 $('reloadPanel').onclick=()=>open(page)
 for(const b of box.querySelectorAll('[data-page]'))b.onclick=()=>open(+b.dataset.page)
 const table=(cols,rows)=>'<div class="plusTable"><table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(!rows.length?'<p>Sin registros todavía.</p>':'')
 const card=(title,body)=>'<section class="plusCard"><h3>'+title+'</h3>'+body+'</section>'
 const metrics=entries=>'<div class="plusMetrics">'+entries.map(([label,value])=>'<section><small>'+label+'</small><strong>'+value+'</strong></section>').join('')+'</div>'
 const button=(id,text)=>'<button id="'+id+'" class="primary">'+text+'</button>'
 async function save(payload,form){
  const msg=form.querySelector('[role=status]')
  if(msg)msg.textContent='Guardando…'
  const submit=form.querySelector('button')
  submit.disabled=true
  try{
   await api('panel-change',payload)
   if(payload.kind==='site-access'||payload.kind==='profile')await refreshAdminProfile()
   if($('modal').open)$('modal').close()
   await open(page,'Cambios guardados')
  }catch(e){
   if(msg)msg.textContent=e.message
   else $('err').textContent=e.message
  }finally{submit.disabled=false}
 }
 function profileInputs(profile={}){
  return Object.entries(profileFields).map(([key,label])=>`<label ${key==='full_name'?'class="wide"':''}>${label}<input name="${key}" autocomplete="off" value="${esc(profile[key]||'')}" ${key==='employee_code'?'placeholder="U12345678" pattern="[uU][0-9]{5,99}" maxlength="100" title="U seguida de 5 a 99 dígitos"':'maxlength="100"'}></label>`).join('')
 }
 const readProfile=form=>Object.fromEntries(Object.keys(profileFields).map(key=>[key,form.elements[key].value.trim()]))
 function account(a,profile){
  const enabled=a?.enabled??true
  show(a?'Editar usuario':'Nuevo usuario','<form id="accountEditor">'+
   '<label class="wide">Usuario de inicio de sesión<input required name="username" maxlength="40" pattern="[a-z0-9_.\\-]{3,40}" autocomplete="off" placeholder="nombre.apellido" '+(a?'readonly value="'+esc(a.name)+'"':'')+'></label>'+
   '<label class="wide">'+(a?'Nueva contraseña (opcional)':'Contraseña')+'<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" placeholder="Mínimo 12 caracteres" '+(a?'':'required')+'></label>'+
   profileInputs(profile)+
   Object.entries(rights).map(([k,v])=>'<label class="wide plusCheck"><input type="checkbox" name="'+k+'" '+(a?.permissions.includes(k)?'checked':'')+'>'+v+'</label>').join('')+
   '<label class="wide plusCheck"><input name="enabled" type="checkbox" '+(enabled?'checked':'')+'>Cuenta habilitada</label><small class="wide">Sin permisos, la cuenta es de solo consulta. Al editarla se cierran sus sesiones.</small><button class="primary wide">Guardar cuenta</button></form>')
  const f=$('accountEditor')
  f.elements.ids.onchange=()=>{if(f.elements.ids.checked)f.elements.edit.checked=true}
  f.elements.edit.onchange=()=>{if(!f.elements.edit.checked)f.elements.ids.checked=false}
  f.onsubmit=e=>{
   e.preventDefault()
   save({kind:'account',profile:readProfile(f),create:!a,name:f.elements.username.value,password:f.elements.password.value,enabled:f.elements.enabled.checked,permissions:Object.keys(rights).filter(k=>f.elements[k].checked)},f)
  }
 }
 function releaseEditor(item,remove=false){
  const action=remove?'delete':item?'edit':'create'
  const heading=remove?'Eliminar publicación':item?'Editar publicación':'Nueva publicación'
  show(heading,`<form id="releaseEditor">
   ${remove?`<p class="wide">¿Querés eliminar «${esc(item.title)}» del historial? Esta acción no se puede deshacer.</p>`:`
    <label>Tipo<select name="kind"><option value="update">Actualización</option><option value="fix" ${item?.kind==='fix'?'selected':''}>Fix</option></select></label>
    <label>Fecha<input type="date" required name="day" min="1000-01-01" max="9999-12-31" value="${item?.day||date()}"></label>
    <label class="wide">Título<input name="title" maxlength="120" required value="${esc(item?.title||'')}"></label>
    <label class="wide">Descripción<textarea name="description" maxlength="2000" rows="5" required>${esc(item?.description||'')}</textarea></label>`}
   <div class="wide row between"><button type="button">Cancelar</button><button type="submit" class="${remove?'danger':'primary'}">${remove?'Eliminar':item?'Guardar cambios':'Publicar'}</button></div>
  </form>`)
  const form=$('releaseEditor')
  form.querySelector('[type=button]').onclick=()=>$('modal').close()
  form.onsubmit=async e=>{
   e.preventDefault()
   const fields=Object.fromEntries(new FormData(form))
   if(!remove&&(!fields.title.trim()||!fields.description.trim())){
    $('err').textContent='Completá el título y la descripción.'
    return
   }
   const submit=form.querySelector('[type=submit]')
   submit.disabled=true
   $('err').textContent=''
   try{
    await api('update-change',{action,id:item?.id,revision:item?.revision,...fields})
    if(form.isConnected)$('modal').close()
    if(page===10)await open(10,remove?'Publicación eliminada':item?'Cambios guardados':'Publicación agregada')
   }catch(error){if(form.isConnected)$('err').textContent=error.message}
   finally{submit.disabled=false}
  }
 }
 async function releases(key,message){
  try{
   const items=await api('updates')
   if(key!==nonce)return
   area.innerHTML='<div class="row between">'+button('addRelease','Nueva publicación')+'<small>'+esc(message)+'</small></div>'+
    (items.map(item=>`<section class="plusCard releaseEntry">
     <div class="row between"><span class="badge ${item.kind==='fix'?'Programado':'Activo'}">${releaseType(item.kind)}</span><small>${releaseDate.format(new Date(item.day))}</small></div>
     <h3>${esc(item.title)}</h3><p>${esc(item.description)}</p>
     <div class="row"><button data-edit>Editar</button><button class="plain danger" data-delete>Eliminar</button></div>
    </section>`).join('')||'<p>Todavía no hay publicaciones.</p>')
   $('addRelease').onclick=()=>releaseEditor()
   area.querySelectorAll('.releaseEntry').forEach((entry,i)=>{
    entry.querySelector('[data-edit]').onclick=()=>releaseEditor(items[i])
    entry.querySelector('[data-delete]').onclick=()=>releaseEditor(items[i],true)
   })
  }catch(e){if(key===nonce)area.textContent=cloudMessage(e)}
 }
 let inboxPage=0
 async function inbox(payload={}){
  const request=++nonce
  area.innerHTML='<p>Cargando sugerencias…</p>'
  try{
   const {items,more}=await api('suggestions',{page:inboxPage,...payload})
   if(request!==nonce)return
   area.innerHTML=items.map(s=>card(esc(s.actor)+' · '+dateTime(s.created),
    '<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(s.message)+'</p><div class="row between"><span class="badge '+(s.reviewed?'Finalizado':'Activo')+'">'+(s.reviewed?'Revisada':'Pendiente')+'</span><button data-review>'+ (s.reviewed?'Volver a pendiente':'Marcar como revisada')+'</button></div>')).join('')||'<p>Todavía no hay sugerencias.</p>'
   area.querySelectorAll('[data-review]').forEach((b,i)=>b.onclick=()=>inbox({id:items[i].id,reviewed:!items[i].reviewed}))
   if(inboxPage||more){
    area.insertAdjacentHTML('beforeend','<div class="row between"><button id="inboxPrev">Anterior</button><span>Página '+(inboxPage+1)+'</span><button id="inboxNext">Siguiente</button></div>')
    $('inboxPrev').disabled=!inboxPage
    $('inboxNext').disabled=!more
    $('inboxPrev').onclick=()=>{inboxPage--;inbox()}
    $('inboxNext').onclick=()=>{inboxPage++;inbox()}
   }
  }catch(e){if(request===nonce)area.textContent=cloudMessage(e)}
 }
 async function open(index,message=''){
  if(!isPlus())return
  const key=++nonce
  page=index
  main.hidden=true;box.hidden=false;entry.classList.add('on')
  $('panelTitle').textContent=names[page]
  box.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('selected',+b.dataset.page===page))
  if(page===10)return releases(key,message)
  if(page===9){inboxPage=0;return inbox()}
  area.innerHTML='<p>Cargando…</p>'
  try{
   const [s,space,backup]=await Promise.all([api('dashboard'),[0,4].includes(page)?api('storage'):null,[4,5].includes(page)?api('backup-status').catch(()=>null):null])
   if(key!==nonce)return
   const cfg=s.settings,events=s.events.map(x=>[dateTime(x.stamp),esc(x.actor),esc(x.action),esc(x.detail)])
   const logs=rows=>table(['Fecha','Usuario','Acción','Detalle'],rows)
   const summary=space?.months.reduce((a,m)=>[a[0]+m.challenges,a[1]+Number(m.entries)],[0,0])
   area.innerHTML=message?'<p class="badge Activo">'+message+'</p>':''
   if(page===0){
    area.innerHTML+='<section class="plusHero"><div><small>PERSONAL PAY · ADMIN+</small><h2>'+(cfg.maintenance?'Mantenimiento activo':'Centro de control')+'</h2><p>'+s.sessions.length+' sesiones administrativas · '+s.latency+' ms de respuesta de la base</p></div>'+button('manageNow','Gestionar desafíos')+'</section>'+
     metrics([['Desafíos',num(summary[0])],['Participaciones',num(summary[1])],['Espacio disponible',mb(space.available)]])+
     card('Almacenamiento',mb(space.used)+' de '+mb(space.limit)+'<progress max="'+space.limit+'" value="'+space.used+'"></progress>')+
     card('Actividad reciente',logs(events.slice(0,6)))
    $('manageNow').onclick=close
   }
   if(page===1){
    const byName=name=>s.profiles.find(p=>p.actor===name)
    area.innerHTML+=card('Usuarios','<p>Asigná permisos individuales a cada administrador. Las cuentas principales se conservan por separado.</p>'+button('newAccount','Nuevo usuario')+table(['Usuario','Estado','Permisos',''],s.accounts.map((a,i)=>[esc(a.name)+'<small>'+esc([byName(a.name)?.full_name,byName(a.name)?.employee_code].filter(Boolean).join(' · '))+'</small>',a.enabled?'Habilitado':'Deshabilitado',a.permissions.map(k=>rights[k]).join(' · ')||'Solo lectura','<button data-user="'+i+'">Editar</button>'])))
    $('newAccount').onclick=()=>account()
    area.querySelectorAll('[data-user]').forEach(b=>b.onclick=()=>{const a=s.accounts[+b.dataset.user];account(a,byName(a.name))})
    area.insertAdjacentHTML('beforeend',card('Cuentas principales',table(['Cuenta','Nombre','Usuario corporativo',''],['/admin','/plus'].map(key=>[key==='/plus'?'Admin+':'Administración',esc(byName(key)?.full_name||'—'),esc(byName(key)?.employee_code||'—'),'<button data-main="'+key+'">Editar perfil</button>']))))
    area.querySelectorAll('[data-main]').forEach(b=>b.onclick=()=>{
     const name=b.dataset.main
     show('Editar perfil · '+(name==='/plus'?'Admin+':'Administración'),'<form id="mainProfile">'+profileInputs(byName(name))+'<button class="primary wide">Guardar perfil</button></form>')
     $('mainProfile').onsubmit=e=>{e.preventDefault();save({kind:'profile',name,profile:readProfile(e.target)},e.target)}
    })
   }
   if(page===2){
    const daily={},hours=Array(24).fill(0)
    let total=0,misses=0
    for(const h of s.hours){
     const day=h.hour.slice(0,10)
     daily[day]=(daily[day]||0)+h.total
     hours[Number(h.hour.slice(-2))]+=h.total
     total+=h.total;misses+=h.misses
    }
    const peak=Math.max(...hours)
    area.innerHTML+=metrics([['Consultas · 30 días',num(total)],['Sin resultados',total?(100*misses/total).toFixed(1)+' %':'—'],['Hora pico',peak?hours.indexOf(peak)+':00':'—']])+
     card('Consultas por día','<p>Últimos 30 días desde la activación del registro · Hora argentina</p>'+Object.entries(daily).map(([d,n])=>'<div class="plusBar">'+fmt(d)+'<progress max="'+Math.max(...Object.values(daily))+'" value="'+n+'"></progress>'+num(n)+'</div>').join('')+
     '<div class="row between">'+button('fullStats','Informe y PDF')+'<button id="statsCSV">Descargar CSV</button></div>')+
     card('Desafíos más consultados',table(['Mes y código','Coincidencias'],s.hits.map(r=>[esc(r.code),num(r.total)])))
    $('fullStats').onclick=openStats
    $('statsCSV').onclick=()=>{
     const a=document.createElement('a')
     a.href=URL.createObjectURL(new Blob(['\ufeffFecha y hora;Consultas;Sin resultados\r\n'+s.hours.map(h=>[h.hour+':00',h.total,h.misses].join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
     a.download='consultas.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
    }
   }
   if(page===3){
    area.innerHTML+=card('Últimos 150 eventos','<input id="eventSearch" type="search" placeholder="Filtrar por usuario, fecha o acción"><div id="logs">'+logs(events)+'</div>')
    $('eventSearch').oninput=e=>{$('logs').innerHTML=logs(events.filter(r=>r.join(' ').toLowerCase().includes(e.target.value.toLowerCase())))}
   }
   if(page===4){
    const noIDs=(data||[]).filter(d=>!d.runs.length).map(d=>esc(d.code))
    area.innerHTML+=metrics([['Principal',mb(space.used)],['Disponible',mb(space.available)],['Respaldo',backup?.configured?mb(backup.bytes):'Sin conexión']])+
     card('Base principal','<p>'+s.latency+' ms · Capacidad estimada para '+num(Math.floor(space.available/24))+' UUID adicionales, antes de índices y otros gastos.</p>'+table(['Mes','Desafíos','Participaciones','Listas'],space.months.map(m=>[esc(monthName(m.period)),m.challenges,num(m.entries),mb(m.bytes)])))+
     card('Desafíos sin participantes',noIDs.join(', ')||'Todos los desafíos tienen participantes.')
   }
   if(page===5){
    area.innerHTML+=card('Respaldo cifrado','<div id="backupPanel"></div>')+card('Frecuencia automática','<form id="scheduleForm"><label class="wide">Crear una copia cada<select name="days">'+[0,1,7,30].map(n=>'<option value="'+n+'" '+(cfg.backup_days===n?'selected':'')+'>'+(['Desactivado','24 horas'][n]||n+' días')+'</option>').join('')+'</select></label><small class="wide">Se revisa con el servicio en ejecución. Las copias son completas y se conservan hasta que se retiren manualmente. Al acercarse a 400 MB se pausa la programación.</small><button class="primary">Guardar frecuencia</button><span role="status"></span></form>')+
     card('Últimas copias',table(['Fecha','Tamaño','Identificador'],(backup?.copies||[]).map(r=>[dateTime(r.fecha),mb(r.bytes),esc(r.id)])))
    backupPanel($('backupPanel'),backup,()=>open(5,'Respaldo creado'))
    $('scheduleForm').onsubmit=e=>{e.preventDefault();save({kind:'schedule',backup_days:+e.target.elements.days.value},e.target)}
   }
   if(page===6){
    area.innerHTML+=card('Aviso para los agentes','<form id="noticeForm"><label class="wide">Mensaje público<textarea name="message" rows="5" maxlength="400" placeholder="Escribí el aviso acá…">'+esc(cfg.notice)+'</textarea></label><small class="wide">El aviso aparece arriba del buscador. Los agentes conectados lo verán en hasta un minuto.</small><button class="primary">Publicar</button><button type="button" id="removeNotice">Retirar aviso</button><span role="status"></span></form>')
    const f=$('noticeForm')
    f.onsubmit=e=>{e.preventDefault();save({kind:'notice',notice:f.elements.message.value},f)}
    $('removeNotice').onclick=()=>save({kind:'notice',notice:''},f)
   }
   if(page===7){
    area.innerHTML+=card('Página pública','<form id="siteForm"><label class="wide">Color principal<input type="color" name="accent" value="'+esc(cfg.accent)+'"></label><label class="wide plusCheck"><input name="maintenance" type="checkbox" '+(cfg.maintenance?'checked':'')+'>Modo mantenimiento</label><small class="wide">Suspende las consultas públicas. Los administradores conservan el acceso.</small><button class="primary">Guardar cambios</button><span role="status"></span></form>')+card('Preferencias de esta PC',button('prefs','Almacenamiento y cierre de sesión'))
    area.insertAdjacentHTML('afterbegin',card('Acceso al sitio',
     '<form id="loginPolicy"><label class="plusCheck"><input type="checkbox" name="requiredLogin" '+(cfg.login_required?'checked':'')+'>Exigir inicio de sesión</label>'+
     '<button class="primary">Guardar acceso</button><span role="status"></span></form>'+
     '<p>Al activarlo, solo las personas con cuenta podrán ver el buscador, el catálogo y Beneficios. Al desactivarlo, cualquiera con el enlace podrá entrar.</p>'+
     '<small>Para dar acceso de consulta, creá una cuenta en Usuarios sin marcar permisos. Los accesos de administración siempre requieren contraseña.</small>'))
    $('loginPolicy').onsubmit=e=>{
     e.preventDefault()
     const required=e.target.elements.requiredLogin.checked
     if(required===cfg.login_required)return
     if(!required&&!confirm('¿Permitir que cualquier persona con el enlace consulte el sitio sin iniciar sesión?'))return
     save({kind:'site-access',required},e.target)
    }
    $('prefs').onclick=openSettings
    $('siteForm').onsubmit=e=>{
     e.preventDefault()
     const f=e.target,maintenance=f.elements.maintenance.checked
     if(maintenance&&!cfg.maintenance&&!confirm('¿Suspender las consultas públicas?'))return
     save({...cfg,kind:'config',maintenance,accent:f.elements.accent.value},f)
    }
   }
   if(page===8){
    area.innerHTML+=card('Contraseña de Admin+',`<form id="plusPassword">
     <label class="wide">Contraseña actual<input name="current" type="password" autocomplete="current-password" required maxlength="256"></label>
     <label>Nueva contraseña<input name="next" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label>
     <label>Repetí la nueva contraseña<input name="repeat" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label>
     <small class="wide">Usá una frase de al menos 12 caracteres. El cambio se aplica en local y en línea. Las demás sesiones de Admin+ se cerrarán.</small>
     <button class="primary">Cambiar contraseña</button><span class="wide" role="status"></span></form>`)
    area.innerHTML+=card('Sesiones vigentes',table(['Cuenta','Ingreso','Vencimiento',''],s.sessions.map(r=>[esc(r.actor),dateTime(r.created),dateTime(r.expires),r.id===s.current?'Esta sesión':'<button data-revoke="'+esc(r.id)+'">Cerrar sesión</button>'])))
    $('plusPassword').onsubmit=e=>{
     e.preventDefault()
     const form=e.target,fields=form.elements,msg=form.querySelector('[role=status]')
     const current=fields.current.value,next=fields.next.value
     if(next.trim().length<12)return msg.textContent='Usá al menos 12 caracteres.'
     if(next!==fields.repeat.value)return msg.textContent='Las contraseñas nuevas no coinciden.'
     if(current===next)return msg.textContent='Elegí una contraseña distinta de la actual.'
     return save({kind:'plus-password',current,next},form)
    }
    area.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=()=>{if(confirm('¿Cerrar esta sesión?'))save({kind:'revoke',id:b.dataset.revoke},b.parentElement)})
   }
  }catch(e){if(key===nonce)area.textContent=cloudMessage(e)}
 }
 open(0)
}
