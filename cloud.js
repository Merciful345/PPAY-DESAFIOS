let remote=false, revision=0, pendingCloud=false
async function api(path,body={}){
 const res=await fetch('http://127.0.0.1:3011/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Desafios':'1'},signal:AbortSignal.timeout(path==='catalog'?20000:path==='workbook'?900000:180000),body:JSON.stringify(body)})
 if(path==='workbook'&&!res.ok&&res.status!==401){const error=await res.json();throw Error(error.message||'No se pudo completar la importación. Volvé a revisar la URL.')}
 if(res.status===401)throw Error('Contraseña incorrecta.')
 if(res.status===423)throw Error('Solo se admite una lista por desafío.')
 if(res.status===404)throw Error('El ID no figura en este desafío.')
 if(!res.ok)throw Error(res.status===409?'Los datos cambiaron en otra sesión. Actualizá la página antes de continuar.':res.status===413?'La carga supera los 96 MB.':'No se pudo completar la operación. Volvé a intentar.')
 return res.json()
}
function cloudMessage(e){
 return e instanceof TypeError?'No se pudo conectar. Volvé a intentar.':e.message
}
function setRemote(snapshot){
 remote=true;revision=snapshot.revision;data=snapshot.records
 $('appMain').inert=false
 $('modal').close();view(mode)
 if($('matches').textContent)lookupClient()
}
let retryTimer
function storageBar(){
 const offer=revision===0&&!data.length&&localRecords.length
 $('storage').innerHTML=offer?'<button class="plain link" onclick="reviewImport()">Importar copia local ('+localRecords.length+')</button>':''
}
async function connectCloud(){
 if(pendingCloud)return
 clearTimeout(retryTimer)
 pendingCloud=true
 $('appMain').inert=true
 $('storage').textContent=''
 if(!remote)$('heading').textContent='Cargando catálogo…'
 try{
  setRemote(await api('catalog'))
 }catch(e){
  $('storage').textContent='No se pudieron cargar los datos. Reintentando…'
  if(!remote)$('heading').textContent='Cargando catálogo…'
  retryTimer=setTimeout(connectCloud,5000)
 }finally{pendingCloud=false}
}
function reviewImport(){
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
 const records=next.map(d=>({...d,uid:d.uid||crypto.randomUUID(),runs:d.runs.map(({key,day,count})=>({key,day,count}))}))
 setRemote(await api('save',{records,revision:ver,uploads,removed}))
}
async function saveCloud(next,update,keepOpen=false){
 if(pendingCloud)return false
 pendingCloud=true
 const msg=$('err')
 msg.textContent='Guardando…'
 msg.classList.add('saving')
 try{
  const records=next.filter(d=>!data.includes(d)).map(d=>({...d,uid:d.uid||crypto.randomUUID(),runs:d.runs.map(({key,day,count})=>({key,day,count}))}))
  const removed=data.filter(d=>!next.some(x=>x.uid===d.uid)).map(d=>d.uid)
  const payload={delta:true,records,revision,uploads:update?{[update.key]:update.chunks}:{},removed}
  const original=update&&data.find(d=>d.uid===records[0]?.uid)
  const needsKey=removed.length||original?.runs.length||original?.hadList
  const result=needsKey?await authorize(removed.length?'Eliminar desafío':'Modificar lista de IDs',removed.length?'Confirmá con tu contraseña para eliminar el desafío y sus participantes.':'Se actualizará la única lista de '+original.code+' con '+records[0].runs[0].count.toLocaleString('es-AR')+' IDs únicos. Se conservarán solo los IDs de la lista resultante.',async password=>{
    await api('verify',{password})
    return password
  }):null
  if(needsKey&&!result)throw Error('Operación cancelada. No se guardaron cambios.')
  const response=await api('save',{...payload,password:result||undefined})
  revision=response.revision;data=next
  render();storageBar()
  if($('matches').textContent)lookupClient()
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
 if(pendingCloud||$('form')?.unsaved?.()){e.preventDefault();e.returnValue=''}
})
let checking=false
async function syncChanges(){
  if(document.querySelector(".accessBox")||checking||!remote||pendingCloud||document.hidden||$('modal').open)return
  checking=true
  const initial=revision
  try{
    const status=await api('revision')
    if(status.revision<=initial)return
    const snap=await api('catalog')
    if(pendingCloud||$('modal').open||revision!==initial)return
    revision=snap.revision;data=snap.records
    render();storageBar()
    if($('matches').textContent)lookupClient()
  }catch{}finally{checking=false}
}
setInterval(syncChanges,30000)
window.addEventListener('focus',syncChanges)
$('modal').addEventListener('close',syncChanges)
connectCloud()

function openBook(){
 const last=localStorage.getItem('ppay-book')||data.find(d=>d.sourceUrl)?.sourceUrl||'https://basedeconocimientos.custhelp.com/euf/assets/Telecom/Personal%20Pay%202/DesafiosDociembre2026.htm'
 show('Importar IDs por URL',`<p>Cada pestaña se vincula con el desafío del mismo código Data. Los IDs repetidos se cuentan una vez por desafío.</p>
 <form id="bookForm"><label class="wide">URL del libro mensual<input type="url" name="url" required value="${esc(last)}"></label>
 <button class="primary wide">Revisar pestañas</button></form><div id="bookPreview" aria-live="polite"></div>`)
 const form=$('bookForm'),out=$('bookPreview'),input=form.elements.url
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
   lockBook(true);$('err').textContent='';out.textContent='Leyendo las pestañas y comparando los IDs…'
   try{
    const result=await api('workbook',{url})
    localStorage.setItem('ppay-book',url)
    const num=n=>n.toLocaleString('es-AR')
    out.innerHTML='<div class="bookTable"><table><thead><tr><th>Data</th><th>Actuales</th><th>Origen</th><th>Acción</th></tr></thead><tbody>'+
      result.rows.map(r=>'<tr><td><b>'+esc(r.code)+'</b></td><td>'+num(r.previous)+'</td><td>'+num(r.count)+'</td><td>'+esc(r.action)+'</td></tr>').join('')+
      '</tbody></table></div><p>'+num(result.unique)+' clientes únicos · '+num(result.shared)+' en más de un desafío.</p>'+
      (result.changes?(result.protected?'<p>Las listas marcadas para reemplazo quedarán exactamente como en el origen. Los IDs que ya no figuren se quitarán de esos desafíos.</p>':'')+'<button id="applyBook" class="primary">Importar listas</button>':'<b>Las listas ya coinciden con el origen.</b>')
    if(result.changes)$('applyBook').onclick=async()=>{
     const button=$('applyBook')
     lockBook(true);$('err').textContent=''
     try{
       const password=result.protected?await authorize('Reemplazar listas','Confirmá el reemplazo de las listas indicadas.',async pass=>{await api('verify',{password:pass});return pass}):null
       if(result.protected&&!password)return
       button.textContent='Guardando…'
       const applied=await api('workbook',{url,apply:true,signature:result.signature,password})
       setRemote(applied.snapshot||await api('catalog'))
       show('Listas importadas','<p>'+num(applied.unique)+' clientes únicos en '+applied.rows.length+' desafíos. Cada cliente aparece en todos los desafíos que le corresponden.</p>')
     }catch(e){$('err').textContent=cloudMessage(e)}
     finally{lockBook(false);button.textContent='Importar listas'}
    }
   }catch(e){out.textContent='';$('err').textContent=cloudMessage(e)}
   finally{lockBook(false)}
 }
}
$('importBook').onclick=openBook
