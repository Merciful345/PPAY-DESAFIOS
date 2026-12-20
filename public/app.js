const $=id=>document.getElementById(id), esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const paths={flag:'M5 21V4Q9 1 13 4T21 4V15Q17 18 13 15T5 15',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',cal:'M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M8 15h2M14 15h2',plus:'M12 4v16M4 12h16',search:'M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',bag:'M4 7h16l1 14H3zM8 9V6a4 4 0 1 1 8 0v3',card:'M2 5h20v14H2zM2 10h20M6 15h4',phone:'M6 2h12v20H6zM11 18h2',bolt:'M14 2L4 14h7l-1 8 10-12h-7z'}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[k]+'"/></svg>'
$('catalog').innerHTML=icon('grid')+'Catálogo';$('launch').innerHTML=icon('cal')+'Lanzamientos';$('searchbox').insertAdjacentHTML('afterbegin',icon('search'))
let db,data,mode=false
const theme=document.createElement('button')
theme.id='theme'
$('help').after(theme)
function setTheme(dark){
 document.documentElement.classList.toggle('dark',dark)
 theme.title=dark?'Usar modo claro':'Usar modo oscuro'
 theme.setAttribute('aria-label',theme.title)
 theme.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">'+(dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>':'<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>')+'</svg>'
}
setTheme(false)
try{setTheme(localStorage.getItem('ppay.theme')==='dark')}catch{}
theme.onclick=()=>{
 const dark=!document.documentElement.classList.contains('dark')
 setTheme(dark)
 try{localStorage.setItem('ppay.theme',dark?'dark':'light')}catch{}
}
let adminToken='',viewToken=''
try{viewToken=sessionStorage.getItem('ppay.viewer')||''}catch{}
let sessionRole='',permissions=[]
const allowed=k=>canManage()&&(isPlus()||permissions.includes(k))
const adminRoute=()=>location.pathname!=='/'?'':location.hash==='#/admin/+'?'plus':location.hash==='#/admin'?'admin':''
const canManage=()=>Boolean(adminToken)&&sessionRole===adminRoute()
const isPlus=()=>canManage()&&sessionRole==='plus'
window.addEventListener('hashchange',()=>{adminToken='';location.reload()})
function leaveAdmin(){
 if(adminToken)api('logout').catch(()=>{})
 adminToken=''
 location.replace('/')
}
let queryTotal=-1
function displayCount(total){
 const n=Number(total)
 if(!Number.isSafeInteger(n)||n<0||n<queryTotal)return
 queryTotal=n
 $('queryCount').textContent=n.toLocaleString('es-AR')+(n===1?' consulta':' consultas')
 $('queries').hidden=false
}
async function openStats(){
 if(!allowed('stats'))return

 show('Estadísticas','<p>Consultando el catálogo…</p>')
 const dialog=$('modal')
 dialog.classList.add('reportDialog')
 dialog.addEventListener('close',()=>{
  dialog.classList.remove('reportDialog')
  if($('reportFrame'))$('body').replaceChildren()
 },{once:true})
 try{
  const stats=await api('stats')
  if(!dialog.open||!dialog.classList.contains('reportDialog'))return
  const html=presentation(stats)
  $('body').innerHTML='<div class="row between reportActions"><button class="link" id="saveReport">Descargar HTML</button><button class="primary" id="printReport">Imprimir o guardar PDF</button></div><iframe id="reportFrame" title="Desafíos en cifras"></iframe>'
  const frame=$('reportFrame')
  frame.srcdoc=html
  $('printReport').onclick=()=>frame.contentWindow.print()
  $('saveReport').onclick=()=>{
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
   a.download='Desafios-'+date()+'.html'
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
 }catch(e){if(dialog.classList.contains('reportDialog'))$('err').textContent=cloudMessage(e)}
}
function preference(key,options,fallback){
 try{
  const value=Number(localStorage.getItem('ppay.admin.'+key))
  if(options.includes(value))return value
 }catch{}
 return fallback
}
let warningAt=preference('warning',[70,80,90,95],80)
let idleMinutes=preference('idle',[2,5,10],10)
let resetAdminTimer,usage
const mb=n=>(n/1e6).toLocaleString('es-AR',{maximumFractionDigits:2})+' MB'
function refreshUsage(){
 if(isPlus())api('storage').then(displayUsage).catch(()=>{})
}
function displayUsage(s){
 usage=s
 const warn=s.used*100>=warningAt*s.limit
 $('settings').classList.toggle('danger',warn)
 $('settings').textContent=warn?'Configuración · '+mb(s.available)+' libres':'Configuración'
 if($('spaceWarning'))$('spaceWarning').hidden=!warn
}
async function backupPanel(panel,initial,after){
 if(!isPlus())return

 panel.innerHTML='<h3>Copias de seguridad</h3><p role="status">Consultando destino…</p>'
 const info=panel.querySelector('p')
 try{
  const state=initial||await api('backup-status')
  if(!state.configured){
   info.textContent='Falta configurar la segunda base de datos y la clave de cifrado en el servidor.'
   return
  }
  info.textContent=state.last?'Última copia verificada · '+new Date(state.last).toLocaleString('es-AR'):'Todavía no hay copias.'
  const button=document.createElement('button')
  button.className='primary'
  button.textContent='Crear respaldo'
  button.onclick=async()=>{
   button.disabled=true
   const result=await authorize('Crear respaldo','Se copiarán todos los desafíos y sus listas de IDs a la segunda base, con cifrado. Las copias anteriores se conservarán.',async password=>{
    const status=document.querySelector('.accessBox [role=alert]')
    if(status)status.textContent='Creando y verificando la copia…'
    return api('backup',{password})
   },'Crear respaldo')
   if(result)await (after?after():backupPanel(panel))
   button.disabled=false
  }
  panel.append(button)
 }catch{info.textContent='No se pudo verificar el destino. Revisá la configuración de respaldo.'}
}
async function openSettings(){
 if(!isPlus())return
 show('Configuración','<div id="adminSpace">Consultando almacenamiento…</div>')
 const area=$('adminSpace')
 try{
  const s=await api('storage')
  if(!area.isConnected||!$('modal').open)return
  const options=(list,current,unit)=>list.map(n=>`<option value="${n}" ${n===current?'selected':''}>${n}${unit}</option>`).join('')
  area.innerHTML=`<div class="row between"><strong>Almacenamiento</strong><button class="plain link" id="refreshSpace">Actualizar</button></div>
   <h2>${mb(s.available)} disponibles</h2>
   <progress aria-label="Espacio usado" max="${s.limit}" value="${s.used}" style="width:100%;accent-color:#5a4ff8"></progress>
   <div class="row between"><span>${mb(s.used)} usados</span><strong>${(100*s.used/s.limit).toLocaleString('es-AR',{maximumFractionDigits:1})}%</strong></div>
   <p id="spaceWarning" class="danger" role="alert" hidden>Se alcanzó el umbral de almacenamiento. Revisá el espacio antes de importar.</p>
   <h3>Datos por mes</h3>
   <div style="overflow:auto"><table style="min-width:420px;width:100%"><thead><tr><th>Mes</th><th>Desafíos</th><th>Participaciones</th><th>Listas</th></tr></thead>
   <tbody>${s.months.map(m=>`<tr><td>${esc(monthName(m.period))}</td><td>${m.challenges}</td><td>${Number(m.entries).toLocaleString('es-AR')}</td><td>${mb(m.bytes)}</td></tr>`).join('')}</tbody></table></div>
   <small>Las listas excluyen índices y otros datos de la base. Borrar un mes puede dejar espacio reutilizable sin reducir el tamaño total.</small>
   <div id="backupPanel"></div>
   <h3>Preferencias de este navegador</h3>
   <form id="adminPrefs">
    <label>Avisar al llegar al<select name="warning">${options([70,80,90,95],warningAt,'%')}</select></label>
    <label>Cerrar por inactividad<select name="idle">${options([2,5,10],idleMinutes,' min')}</select></label>
    <div class="wide row between"><span role="status" id="prefsStatus"></span><button class="primary">Guardar preferencias</button></div>
   </form>`
  displayUsage(s)
  backupPanel($('backupPanel'))
  $('refreshSpace').onclick=openSettings
  $('adminPrefs').onsubmit=e=>{
   e.preventDefault()
   const {warning,idle}=e.target.elements
   try{
    localStorage.setItem('ppay.admin.warning',warning.value)
    localStorage.setItem('ppay.admin.idle',idle.value)
    warningAt=Number(warning.value)
    idleMinutes=Number(idle.value)
    resetAdminTimer()
    displayUsage(usage)
    $('prefsStatus').textContent='Preferencias guardadas'
   }catch{$('prefsStatus').textContent='No se pudo guardar en este navegador.'}
  }
 }catch(e){if(area.isConnected)area.textContent=cloudMessage(e)}
}
async function boot(session){
 if(!session&&adminRoute()){
  session=await authorize('Iniciar sesión','Usá tu cuenta del sistema de desafíos.',
   (password,username)=>api('admin-login',{password,username}),'Ingresar')
  if(!session)return leaveAdmin()
 }
 if(session?.role==='viewer'){
  rememberViewer(session.token)
  if(adminRoute())history.replaceState(null,'','/')
 }
 if(session&&['admin','plus'].includes(session.role)){
  history.replaceState(null,'',session.role==='plus'?'/#/admin/+':'/#/admin')
  $('benefits')?.remove()
  $('loginLink').remove()
  permissions=session.permissions||[]
  document.body.classList.remove('sitePending')
  sessionRole=session.role
  adminToken=session.token
  if(isPlus()){
   const settings=document.createElement('button')
   settings.id='settings'
   settings.className='link'
   settings.textContent='Configuración'
   settings.onclick=openSettings
   $('title').parentElement.after(settings)
   refreshUsage()
   const remove=document.createElement('button')
   remove.id='removeMonth'
   remove.className='plain danger'
   remove.textContent='Eliminar mes'
   remove.hidden=true
   remove.onclick=deleteMonth
   $('titleActions').prepend(remove)
  }
  if(allowed('stats')){
   const stats=document.createElement('button')
   stats.className='link'
   stats.textContent='Estadísticas'
   stats.onclick=openStats
   $('title').parentElement.after(stats)
  }
  if(!allowed('import'))$('importBook').remove()
  if(isPlus())mountPanel()
  const exit=document.createElement('button')
  exit.id='adminExit'
  exit.textContent=isPlus()?'Salir de Admin+':'Salir de administración'
  exit.onclick=leaveAdmin
  $('launch').after(exit)
  watchAdminProfile()
  let timer
  const reset=resetAdminTimer=()=>{clearTimeout(timer);timer=setTimeout(leaveAdmin,idleMinutes*60000)}
  for(const type of ['pointerdown','keydown','input','scroll'])window.addEventListener(type,reset,{passive:true})
  reset()
  setTimeout(leaveAdmin,1799000)
  window.addEventListener('pageshow',e=>{if(e.persisted)leaveAdmin()})
 }else{
  if(!await loadSite())return
  $('titleActions')?.remove()
  const benefits=document.createElement('button')
  benefits.id='benefits'
  benefits.textContent='Beneficios'
  benefits.onclick=()=>{location.hash='/beneficios'}
  $('launch').after(benefits)
  if(['#/beneficios','#/calculadora'].includes(location.hash)){
   const script=document.createElement('script')
   script.src='beneficios.js'
   document.body.append(script)
   return
  }
 }
 connectCloud()
}
const date=(offset=0)=>{let d=new Date();d.setDate(d.getDate()+offset);return d.toLocaleDateString('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'})}
const fmt=s=>esc(s.split('-').reverse().join('/'))
const sample=()=>['Compras en supermercados','Pago de servicios','Recarga de celular','Compras con tarjeta'].map((name,i)=>({id:'DES-00'+(i+1),name,code:['SUPER','SERVICIOS','RECARGA','TARJETA'][i],prize:'Reintegro',pct:[25,20,30,15][i],cap:[5000,3000,2000,4000][i],start:date([-10,-5,4,-40][i]),end:date([20,25,34,-10][i]),from:date([21,26,35,-9][i]),until:date([30,35,45,-2][i]),legal:'Ejemplo de promoción con un reintegro por persona.',type:['bag','bolt','phone','card'][i],demo:true,runs:[]}))
function canonical(id){
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)?id.toLowerCase():id
}
function pack(ids){
  const unique=new Map()
  for(const id of ids){
    const key=canonical(id)
    if(!unique.has(key))unique.set(key,id)
  }
  const keys=[...unique.keys()].sort(), chunks=[], ends=[]
  for(let n=0;n<keys.length;n+=1000){
    const page=keys.slice(n,n+1000)
    ends.push(page.at(-1))
    chunks.push(page.map(k=>unique.get(k)).join('\n'))
  }
  return {chunks,ends,count:keys.length,duplicates:ids.length-keys.length}
}
function importer(){
  self.onmessage=async ({data})=>{
    try{
      const raw=typeof data.source==='string'?data.source:await data.source.text()
      const ids=[], old=data.chunks||[]
      let first=true, line=0
      for(let v of raw.split(/\r\n?|\n/)){
        line++
        v=v.trim().replace(/^"([^"]+)"$/,'$1')
        if(!v)continue
        if(first&&/^(id|user_id|id_usuario|participant_id|client[ _-]?id|id[ _-]?cliente)$/i.test(v)){first=false;continue}
        first=false
        if(!/^[-a-zA-Z0-9_.:@]{1,512}$/.test(v))throw Error('Revisá la fila '+line+'. Usá una columna con un ID por línea.')
        ids.push(v)
      }
      if(!ids.length)throw Error('No hay IDs para importar.')
      const all=old.flatMap(c=>c.split('\n'))
      const result=pack(all.concat(ids))
      if(!result.count)throw Error('El lanzamiento necesita al menos un ID.')
      const existing=new Set(all.map(canonical))
      result.additions=pack(ids.filter(id=>!existing.has(canonical(id)))).chunks
      self.postMessage(result)
    }catch(e){self.postMessage({error:e.message})}
  }
}
function requestValue(request){
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
function writeChunks(store,key,chunks){
  chunks.forEach((chunk,index)=>store.put(chunk,[key,index]))
}
let req=indexedDB.open('panelDesafios',2)
req.onupgradeneeded=()=>{
  const database=req.result
  const lists=database.createObjectStore('lists')
  if(!database.objectStoreNames.contains('catalog')){database.createObjectStore('catalog');return}
  const catalog=req.transaction.objectStore('catalog'), read=catalog.get(1)
  read.onsuccess=()=>{
    const records=read.result
    if(!records)return
    for(const d of records)for(const r of d.runs){
      const {chunks,ends,count}=pack(r.ids)
      r.key=crypto.randomUUID();r.ends=ends;r.count=count
      writeChunks(lists,r.key,chunks)
      delete r.ids
    }
    catalog.put(records,1)
  }
}
let localRecords=[]
req.onblocked=req.onerror=()=>console.warn('Copia local no disponible')
req.onsuccess=async ()=>{
  db=req.result
  db.onversionchange=()=>db.close()
  const stored=await requestValue(db.transaction('catalog').objectStore('catalog').get(1))
  localRecords=(stored||[]).filter(d=>!d.demo)
  if(remote)storageBar()
}
function readLocal(r){
  return requestValue(db.transaction('lists').objectStore('lists').getAll(IDBKeyRange.bound([r.key,0],[r.key,r.ends.length])))
}
async function readList(r){
 const chunks=[]
 for(let offset=0;offset<r.count;offset+=50000){
  const batch=await api('list',{key:r.key,offset})
  if(batch.reduce((n,s)=>n+s.split('\n').length,0)!==Math.min(50000,r.count-offset))throw Error('La lista cambió durante la lectura. Volvé a abrirla.')
  chunks.push(...batch)
 }
 return chunks
}
function save(next,update){if(remote)return saveCloud(next,update)}
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
let thisMonth=date().slice(0,7)
let daySeen=date()
const periodOf=d=>d.period||d.start.slice(0,7)
const monthName=p=>months[Number(p.slice(5))-1]+' '+p.slice(0,4)
const codeKey=v=>v.trim().toUpperCase().replace(/\s+/g,'').replace(/^(\d)([A-Z]{3})$/,'0$1$2')
let period=thisMonth,home=true,year=Number(thisMonth.slice(0,4))
function renderMonths(){
 $('year').textContent=year
 $('prevYear').disabled=year<=2000
 $('nextYear').disabled=year>=2099
 $('months').innerHTML=months.map((name,index)=>{
   const p=year+'-'+String(index+1).padStart(2,'0')
   const items=data.filter(d=>periodOf(d)===p)
   const active=items.filter(d=>status(d)==='Activo').length
   return `<button class="monthTile ${p===thisMonth?'currentMonth':''}" onclick="selectMonth('${p}')">
     <span class="row between"><b>${name}</b>${p===thisMonth?'<span class="count">Actual</span>':icon(items.length||!adminToken?'cal':'plus')}</span>
     <span class="monthDetails">${items.length?items.length+(items.length===1?' desafío':' desafíos')+(active?' · '+active+(active===1?' activo':' activos'):'') :allowed('edit')?'Crear desafíos':'Sin desafíos'}</span>
   </button>`
 }).join('')
}
function selectMonth(p,m=false){
 period=p;year=Number(p.slice(0,4));home=false;view(m)
}
function changeMonth(step){
 let n=Number(period.slice(0,4))*12+Number(period.slice(5))-1+step
 if(n<24000||n>=25200)return
 selectMonth(Math.floor(n/12)+'-'+String(n%12+1).padStart(2,'0'),mode)
}
$('home').onclick=()=>{home=true;view(false)}
$('prevYear').onclick=()=>{year--;renderMonths()}
$('nextYear').onclick=()=>{year++;renderMonths()}
$('today').onclick=()=>selectMonth(thisMonth)
$('prevMonth').onclick=()=>changeMonth(-1)
$('nextMonth').onclick=()=>changeMonth(1)
function view(m){
 mode=m;storageBar()
 $('home').classList.toggle('on',home)
 $('catalog').classList.toggle('on',!home&&!m)
 $('launch').classList.toggle('on',!home&&m)
 $('title').textContent=home?'Gestión de desafíos':monthName(period)
 if(adminToken)$('titleActions').hidden=home
 $('monthNav').hidden=home
 $('calendar').hidden=!home
 $('records').hidden=home
 $('heading').textContent=m?'Lanzamientos':'Catálogo de desafíos'
 if(adminToken)$('add').hidden=!allowed(m?'ids':'edit')
 if(adminToken)$('add').innerHTML=icon('plus')+(m?'Gestionar IDs':'Nuevo desafío')
 $('query').value=$('filter').value=''
 $('prevMonth').disabled=period==='2000-01'
 $('nextMonth').disabled=period==='2099-12'
 render()
}
function listLabel(d,r){return r.day?fmt(r.day):'Lista de IDs'}
const status=(d,r)=>(date()<d.start||date()<r?.day)?'Programado':date()>d.end?'Finalizado':'Activo'
function percent(d){return d.pct==null||d.pct===''?'N/A':esc(d.pct)+'%'}
function amount(d){return d.cap==null||d.cap===''?'N/A':'$'+Number(d.cap).toLocaleString('es-AR')}
let cardView=false
try{cardView=localStorage.getItem('ppay.catalogView')==='cards'}catch{}
const layoutSwitch=document.createElement('div')
layoutSwitch.className='catalogSwitch row'
layoutSwitch.setAttribute('role','group')
layoutSwitch.setAttribute('aria-label','Vista del catálogo')
paths.table='M3 4h18v16H3zM3 9h18M3 14h18M9 4v16'
for(const [cards,title,symbol] of [[false,'Ver como tabla','table'],[true,'Ver como tarjetas','grid']]){
 const b=document.createElement('button')
 b.className='plain'
 b.title=title
 b.setAttribute('aria-label',title)
 b.innerHTML=icon(symbol)
 b.onclick=()=>{
  cardView=cards
  try{localStorage.setItem('ppay.catalogView',cards?'cards':'table')}catch{}
  render()
 }
 layoutSwitch.append(b)
}
$('filter').after(layoutSwitch)
const tiles=document.createElement('div')
tiles.id='catalogTiles'
$('grid').parentElement.after(tiles)
function catalogTile({d,i,state}){
 const bonus=[percent(d)==='N/A'?'':percent(d),amount(d)==='N/A'?'':'Tope '+amount(d)].filter(Boolean).join(' · ')
 return `<article class="catalogTile">
  <div class="row between"><div class="row"><span class="icon">${icon('flag')}</span>
   <div><button class="openDetail" onclick="detail(${i})" aria-label="Ver detalle de ${esc(d.code)}">${esc(d.code)}</button>
   <small>CRM ${esc(d.id||'N/A')}${d.demo?' · Ejemplo':''}</small></div></div>
   <span class="badge ${state}">${state}</span></div>
  <h3>${esc(d.name)}</h3>
  <div class="tileReward"><span class="row">${icon('bag')} Premio</span><b>${esc(d.prize)}</b>${bonus?'<small>'+bonus+'</small>':''}</div>
  <div class="row tileDates">${icon('cal')}${fmt(d.start)} – ${fmt(d.end)}</div>
  <div class="row between tileControls">
   <button class="plain link" onclick="${allowed('ids')?'list':'detail'}(${i})">${d.runs.length} ${d.runs.length===1?'lanzamiento':'lanzamientos'}</button>
   <div class="row">
    ${allowed('edit')?`<button class="plain" title="Editar desafío" aria-label="Editar desafío" onclick="edit(${i})">${icon('edit')}</button>`:''}
    ${allowed('ids')?`<button class="plain link" title="Gestionar IDs" aria-label="Gestionar IDs" onclick="run(${i})">${icon('cal')}</button>`:''}
    ${allowed('delete')?`<button class="plain danger" title="Eliminar desafío" aria-label="Eliminar desafío" onclick="confirmDelete(${i})">${trashIcon()}</button>`:''}
   </div>
  </div>
 </article>`
}
function render(){
if(home){renderMonths();return}
if(isPlus())$('removeMonth').hidden=!remote||!data.some(d=>periodOf(d)===period)
let rows=data.flatMap((d,i)=>(mode?d.runs:[null]).map((r,j)=>({d,i,r,j,state:status(d,r)}))).filter(({d,state})=>periodOf(d)===period&&(!$('filter').value||state===$('filter').value)&&[d.name,d.id,d.code].join(' ').toLowerCase().includes($('query').value.trim().toLowerCase()))
if(mode)rows.sort((a,b)=>(b.r.day||'').localeCompare(a.r.day||''))
$('count').textContent=rows.length
layoutSwitch.hidden=mode
Array.from(layoutSwitch.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(cardView===Boolean(i))))
tiles.hidden=mode||!cardView||!rows.length
$('grid').parentElement.hidden=!tiles.hidden
$('foot').innerHTML=(isPlus()&&!mode&&data.some(d=>d.demo)?'<button class="plain link" onclick="clean()">Quitar ejemplos</button>':'')
if(!tiles.hidden){
 $('grid').replaceChildren()
 tiles.innerHTML=rows.map(catalogTile).join('')
 return
}
tiles.replaceChildren()
$('grid').innerHTML='<thead><tr>'+(mode?['Desafío','Lanzamiento','IDs habilitados','Estado','Acciones']:['Código (Data)','Premio','Vigencia','Estado','Lanzamientos','Acciones']).filter(x=>adminToken||x!=='Acciones').map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(({d,i,r,j,state})=>{
let k=d.type||'flag',color=({bolt:'#dc7812',phone:'#087e70',card:'#3777da'})[k]||'#5a4ff8'
return `<tr><td><div class="row"><span class="icon" style="color:${color};background:${color}15">${icon(k)}</span><div><button class="openDetail" title="Ver detalle del desafío" onclick="detail(${i})">${esc(d.code)}</button><small>CRM: ${esc(d.id||"N/A")}${d.demo?' · Ejemplo':''}</small></div></div></td>${r?'<td>'+listLabel(d,r)+'</td><td>'+r.count.toLocaleString('es-AR')+'</td>':'<td><b>'+esc(d.prize)+'</b><small>'+(percent(d)==='N/A'?'':percent(d)+' · ')+'Tope '+amount(d)+'</small></td><td>'+fmt(d.start)+' – '+fmt(d.end)+'</td>'}<td><span class="badge ${state}">${state}</span></td>${r?'':'<td><button class="plain link" onclick="'+(allowed('ids')?'list':'detail')+'('+i+')">'+icon('cal')+d.runs.length+'</button></td>'}${adminToken?`<td><div class="row"><button class="plain" title="Editar" onclick="${r?'run('+i+','+j+')':'edit('+i+')'}">${icon('edit')}</button>${r?'<button class="plain link" onclick="download('+i+','+j+')">Descargar IDs</button><button class="plain danger" title="Eliminar ID" onclick="removeFromList('+i+')">'+trashIcon()+'</button>':'<button class="plain link" title="Gestionar IDs" onclick="run('+i+')">'+icon(d.runs.length?'cal':'plus')+'</button><button class="plain danger" title="Eliminar desafío" aria-label="Eliminar desafío" onclick="confirmDelete('+i+')">'+trashIcon()+'</button>'}</div></td>`:''}</tr>`
}).join('')+'</tbody>'
if(adminToken){
 const needed={edit:'edit',run:'ids',download:'ids',removeFromList:'ids',confirmDelete:'delete'}
 for(const b of $('grid').querySelectorAll('button[onclick]')){
  const perm=needed[b.getAttribute('onclick').split('(')[0]]
  if(perm&&!allowed(perm))b.remove()
 }
}
if(!rows.length){
 const filtered=$('query').value.trim()||$('filter').value
 const title=filtered?'No encontramos coincidencias':mode?'Todavía no hay lanzamientos':'Este mes todavía no tiene desafíos'
 $('grid').innerHTML='<tr><td class="empty">'+emptyPanel(filtered?'busqueda':'calendario',title,filtered?'Probá con otro código, nombre o estado.':'',filtered?'Limpiar filtros':'Ver otros meses')+'</td></tr>'
 $('grid').querySelector('button').onclick=()=>{
  if(!filtered)return $('home').click()
  $('query').value=$('filter').value=''
  render()
 }
}
}
function emptyPanel(image,title,hint,action){
 return `<div class="emptyPanel"><img src="${image}.svg" alt=""><div><h3>${title}</h3>${hint?'<p>'+hint+'</p>':''}<button type="button" class="plain link">${action}</button></div></div>`
}
function detail(i){
  const d=data[i], state=status(d)
  const fields=[
    ['ID promo ganada (CRM)',esc(d.id||'N/A')],
    ['Código requerido (Data)',esc(d.code)],
    ['Premio',esc(d.prize)],
    ['Tope promo',amount(d)],
    ['% promo',percent(d)],
    ['Vigencia del desafío',fmt(d.start)+' al '+fmt(d.end)],
    ['Vigencia del premio',d.from && d.until ? fmt(d.from)+' al '+fmt(d.until) : 'N/A']
  ]
  show('Detalle del desafío',`
    <div class="row between detailTop"><span class="badge ${state}">${state}</span>
      ${allowed('edit')?`<button class="plain link" onclick="edit(${i})">${icon('edit')} Editar desafío</button>`:''}</div>
    <h3 class="fullText">${esc(d.name)}</h3>
    <dl class="info">${fields.map(([key,value])=>`<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <div class="row between"><h3>Lanzamientos (${d.runs.length})</h3>
      ${!allowed('ids')?'':d.runs.length?'<button class="plain danger" onclick="removeFromList('+i+')">Eliminar ID</button>':'<button class="plain link" onclick="run('+i+')">Cargar IDs</button>'}</div>
    ${d.runs.map((r,j)=>`<article class="row between">
      <div><b>${listLabel(d,r)}</b> · ${r.count.toLocaleString('es-AR')} IDs</div>
      ${allowed('ids')?`<div class="row"><button class="plain link" onclick="run(${i},${j})">Ver y editar IDs</button>
      <button class="plain link" onclick="download(${i},${j})">Descargar</button></div>`:''}
    </article>`).join('')||'<p>Sin lanzamientos registrados.</p>'}
    <h3>Legales y contexto</h3><div class="fullText">${esc(d.legal)}</div>
    <div class="row between detailBottom">${allowed('delete')?`<button class="plain danger" onclick="confirmDelete(${i})">${trashIcon()} Eliminar desafío</button>`:''}
    <button onclick="$('modal').close()">Cerrar</button></div>`)
}
function trashIcon(){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>'
}
function confirmDelete(i){
 if(!allowed('delete'))return

  const d=data[i], total=d.runs.reduce((n,r)=>n+r.count,0)
  show('¿Eliminar este desafío?',`
    <h3 class="fullText">${esc(d.name)}</h3>
    <div class="fullText">Código ${esc(d.code)} · CRM ${esc(d.id||'N/A')}</div>
    <p>También se eliminarán los lanzamientos de este desafío (${d.runs.length}) y sus listas de participantes (${total.toLocaleString('es-AR')} registros). Las listas de otros desafíos se conservarán.</p>
    <p><b>Esta acción no se puede deshacer.</b></p>
    <div class="row between"><button id="cancelDelete">Cancelar</button>
    <button class="destructive" id="deleteNow">Eliminar desafío</button></div>`)
  $('cancelDelete').onclick=()=>detail(i)
  $('cancelDelete').focus()
  $('deleteNow').onclick=()=>{
    if(data[i]!==d)return
    $('deleteNow').disabled=true
    save(data.filter((_,index)=>index!==i))
  }
}
function clean(){
 if(!canManage())return
if(confirm('¿Quitar los desafíos de ejemplo?'))save(data.filter(d=>!d.demo))}
function show(title,html){$('caption').textContent=title;$('body').innerHTML=html;$('err').textContent='';$('modal').showModal();$('modal').scrollTop=0}
// Agregar las nuevas publicaciones al principio, con la fecha del despliegue.
const updates=[
 ['2026-12-20',[['Ingreso según la cuenta','Al iniciar sesión, el sistema abre la vista correspondiente a tus permisos.']]],
 ['2026-12-19',[
  ['Acceso al sitio','Admin+ puede exigir el inicio de sesión para consultar desafíos y beneficios. Si usás una computadora compartida, cerrá la sesión al terminar.'],
  ['Historial de actualizaciones','Desde el pie de página podés consultar qué cambió y cuándo.'],
  ['Catálogo en tarjetas','Alterná entre tabla y tarjetas junto a los filtros. El navegador recuerda tu elección.'],
  ['Beneficios por mes','Al buscar un cliente, primero aparecen los beneficios del mes actual. Abrí el histórico para consultar los anteriores.'],
  ['Calculadora de reintegros','En Beneficios podés calcular el reintegro según el importe, el porcentaje y el tope disponible.'],
  ['Carga de participantes','Las listas grandes se envían por partes. Se conservan los IDs anteriores y se omiten los duplicados.'],
  ['Administración','Admin+ incorpora gestión de usuarios, estadísticas, auditoría, comunicados, respaldos y cambio de contraseña. Las cargas usan la sesión activa.']
 ]],
 ['2026-12-18',[
  ['Resultados más claros','Las tarjetas muestran el premio, el tope y las fechas de vigencia en el mismo orden para facilitar la comparación.'],
  ['Consultas y acceso','El pie de página muestra el total de consultas y el acceso a administración.']
 ]],
 ['2026-12-17',[
  ['Búsqueda automática','Al pegar el ID completo se inicia la búsqueda. El botón Ayuda explica cómo consultar las condiciones.'],
  ['Gestión de desafíos','La edición y la carga de participantes requieren acceso de administración. Se amplió la compatibilidad con libros mensuales.']
 ]],
 ['2026-12-16',[
  ['Primera versión','Se publicó el catálogo de desafíos de Personal Pay con la consulta por ID de cliente.']
 ]]
]
const suggestButton=document.createElement('button')
suggestButton.className='plain'
suggestButton.id='suggestButton'
suggestButton.setAttribute('aria-haspopup','dialog')
suggestButton.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 3h14q3 0 3 3v9q0 3-3 3H9l-6 4V6q0-3 2-3Z"/><path d="M7 9h10M7 13h6"/></svg>Sugerencias'
$('updatesLink').before(suggestButton)
suggestButton.onclick=()=>{
 show('Dejar una sugerencia',`<form id="feedbackForm">
 <label class="wide">¿Qué te gustaría mejorar?<textarea name="message" rows="5" required maxlength="1000" placeholder="Contanos qué te ayudaría en tu trabajo diario." autofocus></textarea></label>
 <small class="wide">Evitá incluir IDs de clientes, contraseñas o datos personales.</small>
 <div class="wide row between"><small>0 / 1000</small><button class="primary">Enviar sugerencia</button></div>
 <div class="wide danger" role="alert"></div></form>`)
 const form=$('feedbackForm'),input=form.elements.message,submit=form.querySelector('button'),error=form.querySelector('[role=alert]')
 input.oninput=()=>{form.querySelector('.row small').textContent=input.value.length+' / 1000';error.textContent=''}
 input.focus()
 form.onsubmit=async e=>{
  e.preventDefault()
  if(!input.value.trim()){error.textContent='Escribí tu sugerencia antes de enviarla.';return}
  submit.disabled=input.readOnly=true
  submit.textContent='Enviando…'
  try{
   await api('suggest',{message:input.value.trim()})
   if(form.isConnected){
    form.innerHTML='<p class="wide" role="status">¡Gracias! Recibimos tu sugerencia.</p><button type="button" class="primary wide">Cerrar</button>'
    form.querySelector('button').onclick=()=>$('modal').close()
   }
  }catch(err){error.textContent=err.message;submit.disabled=input.readOnly=false;submit.textContent='Enviar sugerencia'}
 }
}
$('updatesLink').onclick=()=>{
 const dateLabel=new Intl.DateTimeFormat('es-AR',{dateStyle:'long',timeZone:'UTC'})
 const prompt='<span class="cmdPath" aria-hidden="true">C:&#92;PPay&gt;</span>'
 show('Actualizaciones','<div class="updatesList" tabindex="0" role="region" aria-label="Historial de actualizaciones">'+updates.map(([date,items])=>
  `<section><h3>${prompt} <span aria-hidden="true">actualizaciones</span> <time datetime="${date}">${dateLabel.format(new Date(date))}</time></h3>
   <ul>${items.map(([title,description])=>`<li><b>${esc(title)}</b><p>${esc(description)}</p></li>`).join('')}</ul></section>`
 ).join('')+'<div aria-hidden="true">'+prompt+' <span class="cmdCursor"></span></div></div>')
}
function actions(){return '<div class="row wide between"><small>Los cambios válidos se guardan automáticamente.</small><button type="button" class="primary" onclick="finishDialog()">Cerrar</button></div>'}
function edit(i=-1){
 if(!allowed('edit'))return

let d=data[i]||{runs:[],period}
show((i<0?'Nuevo desafío':'Editar desafío')+' · '+monthName(periodOf(d)),'<form id="form"><small class="wide">Si no aplican, dejá en blanco el ID de CRM, el tope, el porcentaje o ambas fechas del premio. Se mostrarán como N/A.</small>'+[['id','ID promo ganada (CRM)'],['code','Código requerido (Data)'],['name','Desafío'],['prize','Premio'],['cap','Tope promo ($)','number'],['pct','% promo','number'],['start','Desafío desde','date'],['end','Desafío hasta','date'],['from','Premio desde','date'],['until','Premio hasta','date']].map(([key,label,type='text'])=>`<label>${label}<input ${["code","name","prize","start","end"].includes(key)?"required":""} name="${key}" type="${type}" value="${esc(d[key]??'')}" ${type==='number'?'min="0" step="0.01"'+(key==='pct'?' max="100"':''):''}></label>`).join('')+'<label class="wide">Legales y contexto del desafío<textarea required rows="4" name="legal">'+esc(d.legal||'')+'</textarea></label>'+actions()+'</form>')
const form=$('form')
let dirty=false,timer,writing=false,closing=false
const uid=d.uid||crypto.randomUUID()
async function flush(){
  clearTimeout(timer)
  if(!form.isConnected||writing)return
  if(!dirty){if(closing)$('modal').close();return}
  if(!form.checkValidity()){
    if(closing&&confirm('Hay campos incompletos. ¿Descartar los cambios sin guardar?'))$('modal').close()
    closing=false;return
  }
  const x=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]))
  if(['n/a','na'].includes(x.id.toLowerCase()))x.id=''
  const duplicate=data.some(a=>a.uid!==uid&&periodOf(a)===periodOf(d)&&codeKey(a.code)===codeKey(x.code))
  const error=duplicate?'Ese código ya existe en el mes elegido.':['code','name','prize','start','end','legal'].some(k=>!x[k])?'Completá los campos obligatorios.':Boolean(x.from)!==Boolean(x.until)?'Completá ambas fechas del premio o dejá las dos vacías.':x.start>x.end||x.from>x.until?'Revisá las fechas de inicio y fin.':d.runs.some(r=>r.day>x.end)?'Hay lanzamientos posteriores al fin del desafío.':''
  if(error){
    $('err').textContent=error
    if(closing&&confirm(error+' ¿Descartar los cambios pendientes?'))$('modal').close()
    closing=false;return
  }
  const next=data.slice(),obj={...d,...x,uid,period:periodOf(d),demo:false}
  const pos=next.findIndex(a=>a.uid===uid)
  if(pos<0)next.unshift(obj);else next[pos]=obj
  writing=true;dirty=false
  const ok=await saveCloud(next,null,true)
  writing=false
  if(!ok){dirty=true;closing=false;return}
  d=obj
  if(dirty){timer=setTimeout(flush,closing?0:950);return}
  if(closing)$('modal').close()
}
form.oninput=()=>{
  dirty=true;clearTimeout(timer)
  if(!writing)$('err').textContent=''
  timer=setTimeout(flush,1100)
}
form.onsubmit=e=>{e.preventDefault();flush()}
form.finish=()=>{closing=true;flush()}
form.unsaved=()=>dirty||writing
}
function loginMarkup(title,description){
 const svg=path=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
 return `<div class="loginBanner">
  <span class="ppayLogo"><img src="ppay.svg" alt="Personal Pay"></span>
  <button type="button" class="plain loginClose" aria-label="Cancelar y volver al inicio">${svg('M6 6l12 12M18 6 6 18')}</button>
 </div>
 <div class="loginBody">
  <h2 id="loginTitle">${esc(title)}</h2><p id="loginIntro">${esc(description)}</p>
  <form>
   <div><label for="loginUser">Usuario <span>(opcional)</span></label>
    <div class="loginInput">${svg('M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1')}
    <input id="loginUser" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" placeholder="nombre.apellido" aria-describedby="userHint" autofocus></div>
    <small id="userHint">Para la cuenta principal, dejá este campo vacío.</small></div>
   <div><label for="loginPass">Contraseña</label>
    <div class="loginInput">${svg('M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2')}
     <input id="loginPass" name="current" autocomplete="current-password" type="password" placeholder="Ingresá tu contraseña" required maxlength="256">
     <button type="button" class="plain revealPass" aria-label="Mostrar contraseña" aria-controls="loginPass">
      ${svg('M2 12Q12-4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z')}
     </button>
    </div>
   </div>
   <div class="danger" role="alert"></div>
   <button class="primary loginSubmit" type="submit">Ingresar ${svg('M4 12h16m-7-7 7 7-7 7')}</button>
  </form>
 </div>`
}
function authorize(title,description,action,submitText='Confirmar'){
 const box=document.createElement('dialog')
 const login=submitText==='Ingresar'
 box.className=login?'accessBox loginBox':'accessBox'
 box.innerHTML=login?loginMarkup(title,description):`<h2>${esc(title)}</h2><p class="fullText">${esc(description)}</p>
 <form><label class="wide">Contraseña actual<input name="current" autocomplete="current-password" type="password" required maxlength="256"></label>

 <div class="wide danger" role="alert"></div><div class="row between wide"><button type="button">Cancelar</button><button class="primary" type="submit">${esc(submitText)}</button></div></form>`
 if(submitText==='Eliminar mes')box.querySelector('[type=submit]').className='destructive'
 document.body.append(box)
 const form=box.querySelector('form'),error=box.querySelector('[role=alert]')
 const submit=form.querySelector('[type=submit]')
 const original=submit.innerHTML
 if(login){
  box.setAttribute('aria-labelledby','loginTitle')
  box.setAttribute('aria-describedby','loginIntro')
  const toggle=box.querySelector('.revealPass')
  toggle.onclick=()=>{
   const input=form.elements.current,visible=input.type==='password'
   input.type=visible?'text':'password'
   toggle.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña')
   toggle.classList.toggle('visible',visible)
  }
  form.oninput=()=>{error.textContent=''}
 }
 let busy=false
 return new Promise(resolve=>{
  box.oncancel=e=>{if(busy)e.preventDefault()}
  box.onclose=()=>{form.reset();box.remove();resolve(false)}
  box.querySelector(login?'.loginClose':'[type=button]').onclick=()=>box.close()
  form.onsubmit=async e=>{
   e.preventDefault()
   if(busy)return
   const {current}=form.elements
   busy=true
   if(login){
    error.textContent=''
    submit.textContent='Ingresando…'
    if(current.type==='text')box.querySelector('.revealPass').click()
   }else error.textContent='Verificando…'
   for(const b of box.querySelectorAll('button'))b.disabled=true
   try{
    const result=await action(current.value,form.elements.username?.value.trim()||'')
    resolve(result);box.close()
   }catch(e){
    error.textContent=cloudMessage(e);current.value='';current.focus()
   }finally{busy=false;if(login)submit.innerHTML=original;for(const b of box.querySelectorAll('button'))b.disabled=false}
  }
  box.showModal()
 })
}
async function deleteMonth(){
 const target=period,ver=revision,items=data.filter(d=>periodOf(d)===target)
 if(!isPlus()||!remote||pendingCloud||!items.length)return
 const count=items.flatMap(d=>d.runs).reduce((sum,r)=>sum+r.count,0)
 const snap=await authorize('Eliminar '+monthName(target),
  'Se borrará todo el mes, incluso lo que oculten los filtros. Desafíos: '+items.length+'. Participaciones: '+count.toLocaleString('es-AR')+'. Se detendrá la importación automática del mes. Esta acción no se puede deshacer.',
  password=>api('remove-month',{period:target,revision:ver,expected:items.length,password}),'Eliminar mes')
 if(snap)setRemote(snap)
}
async function removeClient(i,id){
 if(!allowed('ids'))return

 const d=data[i],ver=revision
 if(!d||!id||pendingCloud)return
 pendingCloud=true
 try{
  const snap=await authorize('Eliminar ID','Se quitará el ID '+id+' de '+d.code+' y de todas sus cargas anteriores. Los demás participantes se conservarán.',password=>api('remove-id',{password,id,uid:d.uid,revision:ver}),'Eliminar ID')
  if(snap)setRemote(snap)
 }finally{pendingCloud=false}
}
function removeFromList(i){
 if(!allowed('ids'))return

 const d=data[i]
 show('Eliminar ID · '+d.code,'<form id="removeForm"><label class="wide">ID de cliente<input type="text" required autocomplete="off" name="client" placeholder="Ingresá el ID completo"></label><button class="destructive wide">Eliminar ID</button></form>')
 $('removeForm').onsubmit=e=>{e.preventDefault();removeClient(i,e.target.elements.client.value.trim())}
}
function list(i){
 if(!allowed('ids'))return
let d=data[i];show('Lanzamientos · '+d.code,`<p>${esc(d.name)}</p>`+d.runs.map((r,j)=>`<article class="row between">${listLabel(d,r)} · ${r.count} IDs<button onclick="run(${i},${j})">Editar</button></article>`).join('')+`<p>${d.runs.length?'':'Sin lanzamientos registrados.'}</p>${d.runs.length?'<button class="plain danger" onclick="removeFromList('+i+')">Eliminar ID</button>':'<button class="primary" onclick="run('+i+')">Cargar IDs</button>'}`)}
function run(i=-1,j=-1){
 if(!allowed('ids'))return

if(i<0&&!data.some(x=>periodOf(x)===period))return show('Nuevo lanzamiento','<p>Primero necesitás un desafío.</p><button class="primary" onclick="edit()">Nuevo desafío</button>')
if(i>=0&&data[i].runs.length)j=0
let r=data[i]?.runs[j]
show(r?'Modificar lista de IDs':'Cargar IDs',`<form id="form"><label class="wide">Desafío<select id="pick" required ${r?'disabled':''}><option value="" disabled ${i<0?"selected":""}>Seleccioná un desafío</option>${data.map((d,n)=>periodOf(d)!==(i<0?period:periodOf(data[i]))?'':'<option value="'+n+'" '+(i===n?'selected':'')+'>'+esc(d.code)+' · '+esc(d.name)+'</option>').join('')}</select></label><small class="wide" id="range"></small>
<label class="wide">Archivo CSV o TXT<input type="file" id="file" accept=".csv,.txt"></label>
<label class="wide">O pegá la columna client_id<textarea rows="3" id="ids" spellcheck="false" placeholder="Pegá acá los IDs, uno por línea"></textarea></label>
<div class="wide"><button type="button" id="applyIds">Procesar IDs escritos</button><small>Al pegar o elegir un archivo, la carga empieza automáticamente. Los IDs válidos se guardan automáticamente.</small></div>
<div class="wide"><b id="summary" role="status"></b><button type="button" id="retryList" hidden>Reintentar carga</button><div id="preview" hidden>
<div class="row between"><button type="button" id="prevPage">Anterior</button><span id="pageNum"></span><button type="button" id="nextPage">Siguiente</button></div>
<textarea readonly id="pageIds" aria-label="IDs de esta página" rows="5" spellcheck="false" wrap="off"></textarea>
</div></div>${actions()}</form>`)
let range=()=>{const d=data[$('pick').value];$('range').textContent=d?d.code+' · Vigencia del '+fmt(d.start)+' al '+fmt(d.end):'Elegí el desafío antes de cargar los IDs.';for(const id of ['file','ids','applyIds'])$(id).disabled=!d}
$('pick').onchange=()=>{
 const n=Number($('pick').value)
 if(data[n]?.runs.length){run(n,0);return}
 range()
};range()
const form=$('form'), area=$('ids'), summary=$('summary'), preview=$('preview'), pageIds=$('pageIds')
const submit=form.querySelector('.primary')
let lastDuplicates, chunks=[], ends=r?.ends||[], count=r?.count||0, page=0, changed=false, busy=false, worker, additions=[]
function lock(value){
  busy=value
  for(const el of form.querySelectorAll('input,textarea,button,select'))el.disabled=value
  $('pick').disabled=value||!!r||changed
  if(!value)range()
  if(count&&r)$('range').textContent=data[Number($('pick').value)].code+' · Solo se agregan IDs nuevos. Se conservan los anteriores.'
  submit.disabled=value
  $('prevPage').disabled=value||page===0
  $('nextPage').disabled=value||(page+1)*100>=count
}
function display(duplicates){
  preview.hidden=!count
  summary.textContent=count.toLocaleString('es-AR')+' IDs únicos'+(duplicates===undefined?'':' · '+duplicates.toLocaleString('es-AR')+' duplicados omitidos')
  page=Math.min(page,Math.max(0,Math.ceil(count/100)-1))
  const offset=(page%10)*100
  pageIds.value=count?chunks[Math.floor(page/10)].split('\n').slice(offset,offset+100).join('\n'):''
  $('pageNum').textContent=(page*100+1)+'–'+Math.min(count,(page+1)*100)+' de '+count.toLocaleString('es-AR')
  lock(false)
}
function fail(message){
  closing=false
  if(worker)worker.terminate()
  lock(false)
  summary.textContent=count.toLocaleString('es-AR')+' IDs en la lista'
  $('err').textContent=message
}
function processList(source){
  clearTimeout(inputTimer)
  if(busy)return
  if(!$('pick').value){$('err').textContent='Seleccioná un desafío.';return}
  if(changed){$('err').textContent='Reintentá la carga pendiente antes de agregar otra lista.';return}
  lock(true);$('err').textContent='';summary.textContent='Procesando IDs y eliminando duplicados…'
  try{
    const url=URL.createObjectURL(new Blob([canonical.toString(), '\n',pack.toString(),'\n(',importer.toString(),')()'],{type:'text/javascript'}))
    worker=new Worker(url)
    URL.revokeObjectURL(url)
    worker.onerror=()=>fail('No se pudo procesar la lista. Probá de nuevo.')
    worker.onmessage=({data:result})=>{
      worker.terminate()
      if(result.error)return fail(result.error)
      chunks=result.chunks;count=result.count;ends=result.ends
      page=0
      area.value='';$('file').value=''
      additions=result.additions;changed=additions.length>0
      lastDuplicates=result.duplicates
      display(lastDuplicates)
      persistList()
    }
    worker.postMessage({source,chunks})
  }catch(e){fail('No se pudo iniciar el procesamiento de IDs.')}
}
$('modal').addEventListener('close',()=>worker?.terminate(),{once:true})
area.onpaste=e=>{
  e.preventDefault()
  const text=e.clipboardData.getData('text/plain')
  if(text)processList(text)
}
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)processList(file)}
$('applyIds').onclick=()=>processList(area.value)
function navigate(delta){
  page+=delta;display()
}
$('prevPage').onclick=()=>navigate(-1)
$('nextPage').onclick=()=>navigate(1)
if(r){
  lock(true);summary.textContent='Abriendo lista…'
  readList(r).then(values=>{if(form.isConnected&&$('modal').open){chunks=values;display();if(closing)form.finish()}}).catch(()=>{if(form.isConnected)$('err').textContent='No se pudo abrir la lista. Cerrá y volvé a intentar.'})
}else display()
let inputTimer,closing=false
function queueInput(){
  clearTimeout(inputTimer)
  inputTimer=setTimeout(()=>{
    if(!form.isConnected||busy)return
    if(area.value.trim())processList(area.value)
  },1600)
}
area.oninput=queueInput
$('retryList').onclick=persistList
async function persistList(){
  if(busy||!count||!changed||!$('pick').value)return
  const n=Number($('pick').value),day=r?.day||'',d=data[n]
  const next=data.slice(),runs=d.runs.slice(),key=crypto.randomUUID()
  const pos=r?j:runs.length
  runs[pos]={day,key,count,ends}
  next[n]={...d,runs,demo:false}
  lock(true);summary.textContent=''
  $('retryList').hidden=true
  const ok=await saveCloud(next,{key,chunks:additions,uid:d.uid,count,run:runs[pos]},true)
  if(!form.isConnected)return
  if(ok){
    r=runs[pos];j=pos;changed=false;additions=[]
    $('caption').textContent='Modificar lista de IDs'
    display(lastDuplicates)
    if(closing)$('modal').close()
  }else{
    closing=false;lock(false)
    summary.textContent='Carga pendiente. Se conserva la lista anterior.';$('retryList').hidden=false;$('pick').disabled=true
    if($('err').textContent.startsWith('Operación cancelada'))$('modal').close()
  }
}
form.unsaved=()=>busy||changed||!!area.value.trim()
form.finish=()=>{
  clearTimeout(inputTimer)
  if(busy){if(!worker&&!pendingCloud){$('modal').close();return}closing=true;return}
  if($('err').textContent&&form.unsaved()){
    if(confirm('¿Cerrar sin guardar los cambios pendientes?'))$('modal').close()
    return
  }
  closing=true
  if(area.value.trim())processList(area.value)
  else if(changed)persistList()
  else $('modal').close()
}
form.onsubmit=e=>{e.preventDefault();form.finish()}
}
async function download(i,j){
 if(!allowed('ids'))return
let d=data[i],r=d.runs[j],chunks=await readList(r),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([chunks.join('\n').replaceAll('\n','\r\n')],{type:'text/plain'}));a.download='ids-'+(d.id||d.code)+'-'+(r.day||'lista-'+(j+1))+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
$('catalog').onclick=()=>selectMonth(period);$('launch').onclick=()=>selectMonth(period,true);$('query').oninput=$('filter').onchange=render;$('add').onclick=()=>mode?run():edit();$('closeBtn').onclick=()=>$('modal').close()

async function clientMatches(records,id,refresh){
  if(!id)return []
  const response=await api('lookup',{id,refresh,withTotal:true})
  if(response.total!==undefined)displayCount(response.total)
  const found=new Set(Array.isArray(response)?response:response.keys)
  return records.flatMap(d=>d.runs.filter(r=>found.has(r.key)).map(r=>({d,r})))
}
function matchMoney(text){
 return String(text).replace(/\$\s*(\d{4,})(?![\d,kK]|\.\d)/g,(_,digits)=>'$'+Number(digits).toLocaleString('es-AR'))
}
function matchReward(d){
 const prize=matchMoney(d.prize)
 const suffix=prize.match(/\s*\(tope\s*:?\s*\$\s*([\d.]+)\)\s*$/i)
 return suffix&&Number(suffix[1].replaceAll('.',''))===Number(d.cap)&&d.cap!==''?prize.slice(0,suffix.index):prize
}
function matchPeriod(start,end){
 if(!start||!end)return 'N/A'
 const short=s=>s.slice(8,10)+' '+months[Number(s.slice(5,7))-1].slice(0,3).toLowerCase()
 const first=start.slice(0,7)===end.slice(0,7)?start.slice(8,10):short(start)
 return first+(start.slice(0,4)===end.slice(0,4)?'':' '+start.slice(0,4))+' al '+short(end)+' '+end.slice(0,4)
}
function deadline(start,end){
 if(!start||!end)return ''
 const today=date()
 if(today<start)return '<span>Próximamente</span>'
 if(today>end)return ''
 const left=(Date.parse(end)-Date.parse(today))/86400000
 return '<span class="'+(left<=3?'soon':'')+'">'+(left===0?'Vence hoy':left===1?'Vence mañana':'Quedan '+left+' días')+'</span>'
}
function reply(d){
 const today=date()
 const opening=today<d.start?'El desafío comienza el '+fmt(d.start)+'.':today>d.end?'El desafío finalizó el '+fmt(d.end)+'.':'Podés participar hasta el '+fmt(d.end)+' inclusive.'
 const lines=['¡Hola! '+opening,'Desafío: '+matchMoney(d.name),'Premio por cumplirlo: '+matchReward(d)]
 if(amount(d)!=='N/A')lines.push('Tope: '+amount(d))
 if(d.from&&d.until)lines.push('Vigencia del premio: '+matchPeriod(d.from,d.until)+'.')
 return lines.join('\n')
}
let sequence=0
async function lookupClient(refresh=false) {
  // Si el agente pega otro ID, descartamos la respuesta de la búsqueda anterior.
  const token=++sequence
  const id = $('clientId').value.trim()
  const results = $('matches')
  if (!id) {
    results.textContent = 'Ingresá el ID completo.'
    return
  }
  let matches;results.textContent='Buscando…';try{matches=await clientMatches(data,id,refresh)}catch{if(token===sequence)results.textContent='No se pudo consultar la lista.';return}if(token!==sequence)return
  if (!matches.length) {
    const loaded=data.some(d=>d.runs.length)
    results.innerHTML=emptyPanel(loaded?'busqueda':'calendario',loaded?'Sin desafíos para este ID':'Todavía no hay listas cargadas',loaded?'Verificá el ID. No figura en las listas disponibles.':'La consulta estará disponible cuando se carguen los participantes.','Volver al buscador')
    results.querySelector('button').onclick=()=>{
      results.replaceChildren()
      $('clientId').focus()
      $('clientId').select()
    }
    return
  }
  const current=date().slice(0,7)
  const groups=new Map()
  for(const match of matches){
   const month=periodOf(match.d)
   if(!groups.has(month))groups.set(month,[])
   groups.get(month).push(match)
  }
  const periods=[...groups.keys()].sort()
  const past=periods.filter(p=>p<current).reverse()
  const future=periods.filter(p=>p>current)
  const cards=month=>'<div class="matchCards">'+groups.get(month)
   .sort((a,b)=>a.d.code.localeCompare(b.d.code,'es',{numeric:true}))
   .map(({d,r})=>{
    const state=status(d,r),index=data.indexOf(d)
    return `<article data-record="${index}">
     <div class="matchTop">
      <span class="matchFlag" aria-hidden="true">${icon('flag')}</span>
      <div><button class="openDetail" onclick="detail(${index})">${esc(d.code)}</button>
       <small>${monthName(periodOf(d))}${d.id?' · CRM '+esc(d.id):''}</small></div>
      <span class="badge ${state}">${state}</span>
     </div>
     <h3>${esc(matchMoney(d.name))}</h3>
     <div class="matchPrize">
      <div class="rewardLabel"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 8h18v4H3zM5 12v9h14v-9M12 21V8C1 8 7-3 12 8c5-11 11 0 0 0"/></svg>Premio</div>
      <strong>${esc(matchReward(d))}</strong>
      <div class="rewardStats">${amount(d)==='N/A'?'':'<span>Tope <b>'+amount(d)+'</b></span>'}${percent(d)==='N/A'?'':'<span>Promo <b>'+percent(d)+'</b></span>'}</div>
     </div>
     <dl class="matchDates">
      <div><dt>${icon('cal')}Desafío</dt><dd>${matchPeriod(d.start,d.end)}${deadline(d.start,d.end)}</dd></div>
      <div><dt>${icon('cal')}Premio</dt><dd>${matchPeriod(d.from,d.until)}${deadline(d.from,d.until)}</dd></div>
     </dl>
     <details><summary>Legales y contexto</summary><div class="fullText">${esc(d.legal)}</div></details>
     <button class="copyReply" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/></svg>Copiar respuesta</button>
    </article>`
   }).join('')+'</div>'
  const monthBlock=p=>'<h3 class="resultMonth">'+esc(monthName(p))+' <span class="count">'+groups.get(p).length+'</span></h3>'+cards(p)
  const historicalCount=past.reduce((n,p)=>n+groups.get(p).length,0)
  results.innerHTML='<div class="matchHeading"><h2>Beneficios de este mes</h2><small>Cliente <code>'+esc(id)+'</code></small></div>'+
   (groups.has(current)?monthBlock(current):'<p>No hay beneficios para '+esc(monthName(current))+'.</p>')+
   (future.length?'<h2 class="resultMonth">Próximos beneficios</h2>'+future.map(monthBlock).join(''):'')+
   (past.length?'<details class="resultHistory" '+(!groups.has(current)&&!future.length?'open':'')+'><summary>Histórico de beneficios <span class="count">'+historicalCount+'</span></summary>'+past.map(monthBlock).join('')+'</details>':'')
  results.querySelectorAll('.copyReply').forEach(button=>{
   const record=data[Number(button.closest('article').dataset.record)]
   const original=button.innerHTML
   button.onclick=async()=>{
    const message=reply(record)
    try{
     await navigator.clipboard.writeText(message)
     button.textContent='Respuesta copiada'
     setTimeout(()=>{button.innerHTML=original},1800)
    }catch{
     show('Copiar respuesta','<p>Seleccioná el texto y copialo manualmente.</p><textarea id="replyText" readonly rows="8"></textarea>')
     $('replyText').value=message
     $('replyText').select()
    }
   }
  })
}
$('help').onclick=()=>{
 show('¿Cómo consultar un cliente?',`<ol class="helpSteps">
 <li><div><b>Pegá el ID completo del cliente</b>Usá el campo «Consultar por ID de cliente». La búsqueda empieza automáticamente al completar el ID. También podés presionar Buscar o Enter.</div></li>
 <li><div><b>Revisá los desafíos</b>Primero aparecen los beneficios del mes actual. Abrí «Histórico de beneficios» para consultar los meses anteriores, del más reciente al más antiguo.</div></li>
 <li><div><b>Consultá las condiciones</b>Tocá el código para ver la ficha o desplegá «Legales y contexto». Si no hay coincidencias, verificá que el ID esté completo.</div></li>
 </ol><button class="primary" id="goSearch">Ir al buscador</button>`)
 $('goSearch').onclick=()=>{finishDialog();$('clientId').focus();$('clientId').select()}
}
let lookupTimer
$('lookup').onsubmit = event => { event.preventDefault(); clearTimeout(lookupTimer);lookupClient() }
$('clientId').oninput = () => {
 sequence++; clearTimeout(lookupTimer); $('matches').textContent = ''
 if(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test($('clientId').value.trim()))lookupTimer=setTimeout(lookupClient,300)
}

﻿let remote=false, revision=0, pendingCloud=false
async function api(path,body={}){
 const publicRead=['suggest','account','site','site-login','site-logout','catalog','lookup','revision','query-count'].includes(path)
 if(!publicRead&&!canManage()&&!(path==='admin-login'&&adminRoute()))throw Error('Acceso restringido.')
 const operation=publicRead&&!canManage()?path:'manage-'+path
 const res=await fetch(location.protocol==='https:'?'/api/handler?action='+encodeURIComponent(operation):'http://127.0.0.1:3011/'+operation,{method:'POST',headers:{'Content-Type':'application/json','X-Desafios':'1'},signal:AbortSignal.timeout(path==='catalog'?20000:path==='workbook'?900000:path==='backup'?310000:180000),keepalive:path==='logout'||path==='site-logout',body:JSON.stringify({...body,viewToken:publicRead&&!canManage()?viewToken:undefined,adminToken:canManage()?adminToken:''})})
 if(res.status===503&&path==='admin-login')throw Error('Este acceso todavía no está configurado en el servidor.')
 if(res.status===403&&!adminRoute()&&['catalog','lookup','revision','query-count'].includes(path))lockSite()
 if(res.status===403&&adminToken&&path==='revision')leaveAdmin()
 if(res.status===403)throw Error('Acceso restringido. Volvé a ingresar a administración.')
 if(res.status===507)throw Error((await res.json()).message||'Espacio insuficiente para guardar la lista.')
 if(path==='workbook'&&!res.ok&&res.status!==401){const error=await res.json();throw Error(error.message||'No se pudo completar la importación. Volvé a revisar la URL.')}
 if(res.status===413)throw Error('El archivo supera el límite de carga del servidor. Usá Importar por URL o cargalo en la versión local.')
 if(res.status===401)throw Error('Contraseña incorrecta.')
 if(res.status===409&&path==='panel-change')throw Error((await res.json()).message||'La cuenta ya existe o cambió. Actualizá la página e intentá de nuevo.')
 if(res.status===429)throw Error('Hay muchos envíos. Volvé a intentar en un minuto.')
 if(res.status===423)throw Error('Solo se admite una lista por desafío.')
 if(res.status===404)throw Error('El ID no figura en este desafío.')
 if(!res.ok)throw Error(res.status===409?'Los datos cambiaron en otra sesión. Actualizá la página antes de continuar.':res.status===413?'La carga supera los 96 MB.':'No se pudo completar la operación. Volvé a intentar.')
 return res.json()
}
function cloudMessage(e){
 return e instanceof TypeError?'No se pudo conectar. Volvé a intentar.':e.message
}
function setRemote(snapshot){
 if(remote&&revision!==snapshot.revision)refreshUsage()
 remote=true;revision=snapshot.revision;data=snapshot.records
 $('appMain').inert=false
 $('modal').close();view(mode)
 if($('matches').textContent)lookupClient(true)
}
let retryTimer
function storageBar(){
 const offer=isPlus()&&revision===0&&!data.length&&localRecords.length
 $('storage').innerHTML=offer?'<button class="plain link" onclick="reviewImport()">Importar copia local ('+localRecords.length+')</button>':''
}
async function connectCloud(){
 if(pendingCloud)return
 clearTimeout(retryTimer)
 pendingCloud=true
 $('appMain').inert=true
 $('storage').textContent=''
 if(!remote){
  $('year').textContent=year
  $('months').setAttribute('role','status')
  $('months').textContent='Cargando desafíos…'
 }
 try{
  setRemote(await api('catalog'))
  api('query-count').then(r=>displayCount(r.total)).catch(()=>{})
 }catch(e){
  $('storage').textContent='No se pudieron cargar los datos. Reintentando…'
  if(!remote)$('months').textContent='No se pudo cargar el catálogo. Reintentando…'
  retryTimer=setTimeout(connectCloud,5000)
 }finally{pendingCloud=false}
}
function reviewImport(){
 if(!isPlus())return

 if(!remote||revision!==0||data.length||!localRecords.length)return
 const total=localRecords.reduce((n,d)=>n+d.runs.reduce((m,r)=>m+r.count,0),0)
 show('Importar copia local','<p>Se subirán '+localRecords.length+' desafíos y '+total.toLocaleString('es-AR')+' registros de participantes. La copia en este navegador se conserva.</p><button id="migrate" class="primary">Importar datos</button>')
 $('migrate').onclick=async()=>{
  pendingCloud=true;$('closeBtn').disabled=true
  $('body').textContent='Importando…'
  try{
   const uploads={}
   for(const d of localRecords)for(const r of d.runs)uploads[r.key]=await readLocal(r)
   await pushCloud(localRecords,uploads,revision,[])
  }catch(e){$('body').textContent=cloudMessage(e)}
  finally{pendingCloud=false;$('closeBtn').disabled=false}
 }
}
async function pushCloud(next,uploads,ver,removed){
 if(!isPlus())return

 const records=next.map(d=>({...d,uid:d.uid||crypto.randomUUID(),runs:d.runs.map(({key,day,count})=>({key,day,count}))}))
 setRemote(await api('save',{records,revision:ver,uploads,removed}))
}
async function appendIDs(update,msg){
 const parts=[]
 let lines=''
 for(const chunk of update.chunks){
  if(lines&&lines.length+chunk.length+1>2400000){parts.push(lines);lines=''}
  lines+=(lines?'\n':'')+chunk
 }
 if(lines)parts.push(lines)
 if(parts.length>64)throw Error('Dividí el archivo en cargas más pequeñas. Se conservarán los IDs existentes.')
 const meta={uid:update.uid,key:update.key,parts:parts.length,revision,count:update.count}
 for(const [part,lines] of parts.entries()){
  msg.textContent='Subiendo parte '+(part+1)+' de '+parts.length+'…'
  await api('upload-part',{...meta,part,lines})
 }
 msg.textContent='Verificando y agregando IDs…'
 const saved=await api('append-ids',meta)
 update.run.key=saved.key
 return saved
}
async function saveCloud(next,update,keepOpen=false){
 if(!canManage())return

 if(pendingCloud)return false
 pendingCloud=true
 const msg=$('err')
 msg.textContent='Guardando…'
 msg.classList.add('saving')
 try{
  const records=next.filter(d=>!data.includes(d)).map(d=>({...d,uid:d.uid||crypto.randomUUID(),runs:d.runs.map(({key,day,count})=>({key,day,count}))}))
  const removed=data.filter(d=>!next.some(x=>x.uid===d.uid)).map(d=>d.uid)
  const payload={delta:true,records,revision,uploads:{},removed}
  const response=update?await appendIDs(update,msg):removed.length?await authorize('Eliminar desafío','Confirmá con tu contraseña para eliminar el desafío y sus participantes.',
   password=>api('save',{...payload,password}),'Eliminar desafío'):await api('save',payload)
  if(!response)throw Error('Operación cancelada. No se guardaron cambios.')
  revision=response.revision;data=next
  refreshUsage()
  render();storageBar()
  if($('matches').textContent)lookupClient(true)
  msg.textContent=''
  if(!keepOpen)$('modal').close()
  return true
 }catch(e){
  msg.textContent=cloudMessage(e)
  $('body').querySelectorAll('button').forEach(b=>b.disabled=false)
  return false
 }finally{pendingCloud=false;msg.classList.remove('saving')}
}
function finishDialog(){
  const form=$('form')
  if(form?.finish)return form.finish()
  if(!pendingCloud)$('modal').close()
}
$('closeBtn').onclick=finishDialog
$('modal').addEventListener('cancel',e=>{e.preventDefault();finishDialog()})
window.addEventListener('beforeunload',e=>{
 if((remote&&pendingCloud)||$('form')?.unsaved?.()){e.preventDefault();e.returnValue=''}
})
let checking=false
async function syncChanges(){
  if(document.querySelector(".accessBox")||checking||!remote||pendingCloud||document.hidden||$('modal').open)return
  checking=true
  if(daySeen!==date()){
    daySeen=date();thisMonth=daySeen.slice(0,7)
    render()
    if($('matches').textContent)lookupClient(true)
  }
  const initial=revision
  try{
    const status=await api('revision')
    if(status.revision<=initial)return
    const snap=await api('catalog')
    if(pendingCloud||$('modal').open||revision!==initial)return
    revision=snap.revision;data=snap.records
    refreshUsage()
    render();storageBar()
    if($('matches').textContent)lookupClient(true)
  }catch{}finally{checking=false}
}
setInterval(syncChanges,30000)
window.addEventListener('focus',syncChanges)
$('modal').addEventListener('close',syncChanges)

function spacePreview(space){
 if(!space)return ''
 const mb=n=>(n/1e6).toLocaleString('es-AR',{maximumFractionDigits:2})+' MB'
 return '<div style="margin:16px 0;padding:14px;border-radius:12px;background:'+(space.blocked?'#fff1f1':'#f3f2ff')+'">'+
   '<b>Carga estimada con margen · '+mb(space.needed)+'</b>'+
   '<small>Base actual · '+mb(space.used)+' de '+mb(space.limit)+'</small>'+
   '<small>'+(space.blocked?'Exceso estimado · '+mb(space.used+space.needed-space.limit):'Margen después de importar · '+mb(space.available-space.needed))+'</small>'+
   (space.blocked?'<p role="alert" class="danger">'+esc(space.message)+'</p>':'')+'</div>'
}
async function openBook(){
 if(!allowed('import'))return

 show('Importar · '+monthName(period),`<p>${location.protocol==='https:'?'Cada día':'Al iniciar el servicio y cada hora'} se revisan los enlaces mensuales para crear los desafíos nuevos con sus IDs. Los códigos existentes se omiten, aunque cambien sus listas.</p>
 <form id="bookForm"><label class="wide">URL del libro mensual<input type="url" name="url" required disabled></label>
 <button class="primary wide" disabled>Revisar pestañas</button></form><div id="bookPreview" aria-live="polite"></div>`)
 const form=$('bookForm'),out=$('bookPreview'),input=form.elements.url
 let current
 try{
   current=(await api('book-source',{period})).url
   if(!form.isConnected)return
   input.value=current
   lockBook(false)
 }catch(e){if(form.isConnected)$('err').textContent=cloudMessage(e);return}
 function lockBook(v){
   pendingCloud=v
   $('closeBtn').disabled=v
   for(const el of [input,form.querySelector('button'),$('applyBook')])if(el)el.disabled=v
 }
 input.oninput=()=>{out.textContent='';$('err').textContent=''}
 form.onsubmit=async e=>{
   e.preventDefault()
   if(pendingCloud)return
   const url=input.value.trim()
   lockBook(true);$('err').textContent='';out.textContent='Buscando códigos nuevos…'
   try{
    const result=await api('workbook',{url,period})
    const switchBook=result.url!==current&&(location.protocol!=='https:'||result.changes>0)
    out.innerHTML=spacePreview(result.space)+'<div class="bookTable"><table><thead><tr><th>Data</th><th>IDs nuevos</th><th>Estado</th></tr></thead><tbody>'+
      result.rows.map(r=>'<tr><td><b>'+esc(r.code)+'</b></td><td>'+(r.count==null?'—':r.count.toLocaleString('es-AR'))+'</td><td style="white-space:normal">'+esc(r.action)+'</td></tr>').join('')+
      '</tbody></table></div>'
    if(result.space?.blocked)return
    out.innerHTML+=
      (switchBook?'<p>El enlace se usará para las próximas revisiones de este mes.</p>':'')+
      (result.changes||switchBook?'<button id="applyBook" class="primary">'+(result.changes?'Crear desafíos nuevos':'Usar este enlace')+'</button>':'<p>No hay desafíos nuevos listos para importar.</p>')
    if($('applyBook'))$('applyBook').onclick=async()=>{
     const button=$('applyBook'),label=button.textContent
     lockBook(true);$('err').textContent=''
     try{
       button.textContent='Guardando…'
       const applied=await api('workbook',{url,period,apply:true,signature:result.signature})
       setRemote(applied.snapshot||await api('catalog'))
       show('Revisión completa','<p>Desafíos creados: '+applied.changes+'. Los anteriores conservan sus datos y sus listas.</p>')
     }catch(e){$('err').textContent=cloudMessage(e)}
     finally{lockBook(false);button.textContent=label}
    }
   }catch(e){out.textContent='';$('err').textContent=cloudMessage(e)}
   finally{lockBook(false)}
 }
}
$('importBook').onclick=openBook

if(['#/catalogo','#/lanzamientos'].includes(location.hash)){
 home=false;mode=location.hash==='#/lanzamientos'
 history.replaceState(null,'',location.pathname)
}
if(location.hash.startsWith('#/')&&!['#/','#/beneficios','#/calculadora'].includes(location.hash)&&!adminRoute()){
 location.replace('/404.html')
}else boot()
