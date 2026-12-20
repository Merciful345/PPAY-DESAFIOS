async function loadSite(){
 let maintenance=false
 async function refresh(){
  try{
   const s=await api('site')
   if(maintenance!==s.maintenance&&$('noticeBar'))return location.reload()
   maintenance=s.maintenance
   document.documentElement.style.setProperty('--siteAccent',s.accent)
   const banner=$('noticeBar')||document.createElement('div')
   banner.id='noticeBar'
   banner.textContent=s.notice
   banner.hidden=!s.notice
   if(!banner.isConnected)document.querySelector('header').after(banner)
   if(maintenance)$('appMain').innerHTML='<section class="bar"><h1>Estamos en mantenimiento</h1><p>Volvé a intentar en unos minutos.</p></section>'
  }catch{}
 }
 await refresh()
 setInterval(refresh,60000)
 return !maintenance
}
function mountPanel(){
 const names=['Resumen','Usuarios','Estadísticas','Auditoría','Bases de datos','Respaldos','Comunicados','Configuración','Seguridad']
 const icons=['grid','card','bolt','edit','bag','cal','flag','grid','card']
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
   if($('modal').open)$('modal').close()
   await open(page,'Cambios guardados')
  }catch(e){
   if(msg)msg.textContent=e.message
   else $('err').textContent=e.message
  }finally{submit.disabled=false}
 }
 function account(a){
  const enabled=a?.enabled??true
  show(a?'Editar administrador':'Nuevo administrador','<form id="accountEditor">'+
   '<label class="wide">Usuario<input required name="username" maxlength="40" pattern="[a-z0-9_.\\-]{3,40}" autocomplete="off" placeholder="nombre.apellido" '+(a?'readonly value="'+esc(a.name)+'"':'')+'></label>'+
   '<label class="wide">'+(a?'Nueva contraseña (opcional)':'Contraseña')+'<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" placeholder="Mínimo 12 caracteres" '+(a?'':'required')+'></label>'+
   Object.entries(rights).map(([k,v])=>'<label class="wide plusCheck"><input type="checkbox" name="'+k+'" '+(a?.permissions.includes(k)?'checked':'')+'>'+v+'</label>').join('')+
   '<label class="wide plusCheck"><input name="enabled" type="checkbox" '+(enabled?'checked':'')+'>Cuenta habilitada</label><small class="wide">El acceso es por /admin. Al editar se cierran las sesiones de esta cuenta.</small><button class="primary wide">Guardar cuenta</button></form>')
  const f=$('accountEditor')
  f.elements.ids.onchange=()=>{if(f.elements.ids.checked)f.elements.edit.checked=true}
  f.elements.edit.onchange=()=>{if(!f.elements.edit.checked)f.elements.ids.checked=false}
  f.onsubmit=e=>{
   e.preventDefault()
   save({kind:'account',create:!a,name:f.elements.username.value,password:f.elements.password.value,enabled:f.elements.enabled.checked,permissions:Object.keys(rights).filter(k=>f.elements[k].checked)},f)
  }
 }
 async function open(index,message=''){
  if(!isPlus())return
  const key=++nonce
  page=index
  main.hidden=true;box.hidden=false;entry.classList.add('on')
  $('panelTitle').textContent=names[page]
  box.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('selected',+b.dataset.page===page))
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
    area.innerHTML+=card('Cuentas de administración','<p>Asigná permisos individuales a cada administrador. Las cuentas principales se conservan por separado.</p>'+button('newAccount','Nuevo administrador')+table(['Usuario','Estado','Permisos',''],s.accounts.map((a,i)=>[esc(a.name),a.enabled?'Habilitado':'Deshabilitado',a.permissions.map(k=>rights[k]).join(' · ')||'Solo lectura','<button data-user="'+i+'">Editar</button>'])))
    $('newAccount').onclick=()=>account()
    area.querySelectorAll('[data-user]').forEach(b=>b.onclick=()=>account(s.accounts[+b.dataset.user]))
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
