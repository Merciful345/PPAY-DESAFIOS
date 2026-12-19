(()=>{
 const page=location.hash.slice(2)
 const routes={beneficios:'Resumen',calculadora:'Calculadora de reintegros'}
 const money=n=>'$'+n.toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:2})
 const format=(n)=>money(n/100)
 const root=document.createElement('main')
 root.id='guide'
 $('appMain').hidden=true
 $('appMain').after(root)
 $('benefits').classList.add('on')
 $('home').onclick=()=>{location.hash=''}
 $('catalog').onclick=()=>{location.hash='/catalogo'}
 $('launch').onclick=()=>{location.hash='/lanzamientos'}
 $('help').onclick=()=>show('Cómo usar Beneficios','<p>Usá el importe elegible y el tope restante del período.</p><p>Los valores de ejemplo se pueden editar. Verificá las condiciones vigentes antes de responder. Los cálculos se hacen en esta pestaña y no consultan datos de clientes.</p>')
 document.title='Beneficios · Personal Pay'
 const overview=`
 <div class="guideIntro">
  <div><h2>¿Qué tipo de beneficio es?</h2><p>La diferencia está en cuándo y cómo se aplica el ahorro.</p></div>
 </div>
 <div class="kinds">
 ${[
  ['card','Reintegro','Paga el importe completo. Después recibe una acreditación en su cuenta de Personal Pay.','En la cuenta'],
  ['bolt','Descuento','El comercio aplica la rebaja al cobrar. El importe debitado ya incluye el descuento.','Al pagar'],
  ['bag','Cupón','Genera el cupón en la app y lo canjea en un comercio adherido o en línea, según las condiciones.','Al canjear']
 ].map(([key,title,body,when])=>`<section><div class="row between"><span class="icon">${icon(key)}</span><small>${when}</small></div><h3>${title}</h3><p>${body}</p></section>`).join('')}
 </div>
 <h2 class="toolsTitle">Herramientas de consulta</h2>
 <div class="guideTools">
  <a href="#/calculadora"><span class="icon">${icon('card')}</span><div><b>Calcular reintegro</b><small>Aplicá el porcentaje y el tope disponible.</small></div><span aria-hidden="true">→</span></a>
 </div>`
 const field=(id,label,placeholder,kind='')=>`<label>${label}<input id="${id}" type="text" inputmode="decimal" placeholder="${placeholder}" autocomplete="off" ${kind}></label>`
 const refund=`
 <div class="guideColumns">
 <section><h2>Calcular reintegro</h2>
 ${field('purchase','Importe elegible de la compra ($)','Ej. 50.000')}
 ${field('rate','Porcentaje de reintegro (%)','Ej. 20')}
 ${field('limit','Tope del período ($)','Ingresá un importe o elegí sin tope')}
 <label class="row"><input type="checkbox" id="unlimited">Sin tope</label>
 ${field('used','Reintegros ya consumidos del mismo tope ($)','0')}
 <button class="plain link" id="example">Probar con un ejemplo</button>
 </section>
 <section class="estimate" id="result" aria-live="polite"></section>
 </div>`
 root.innerHTML=`<div class="row between"><h1>Beneficios</h1><span class="count">Vista de prueba</span></div>
 <div class="guideTabs">${Object.entries(routes).map(([route,label])=>`<a href="#/${route}" ${route===page?'aria-current="page"':''}>${label}</a>`).join('')}</div>
 ${page==='beneficios'?overview:refund}`
 if(page==='beneficios')return
 const result=$('result')
 function read(id,optional=false){
  const value=$(id).value.trim().replace(/^\$\s*/,'')
  if(!value&&optional)return 0
  if(!value)return null
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value))return NaN
  const [whole,part='']=value.replaceAll('.','').split(',')
  const cents=Number(whole)*100+Number(part.padEnd(2,'0'))
  return cents<=900000000000?cents:NaN
 }
 function hint(message){
  result.innerHTML='<span class="icon">'+icon('card')+'</span><h3>'+message+'</h3><p>Usá punto para los miles y coma para los decimales.</p>'
 }
 function drawRefund(){
  const free=$('unlimited').checked
  $('limit').disabled=$('used').disabled=free
  const purchase=read('purchase'),rate=read('rate'),cap=free?Infinity:read('limit'),used=free?0:read('used',true)
  if([purchase,rate,cap,used].some(Number.isNaN))return hint('Revisá los importes ingresados.')
  if(rate>10000)return hint('El porcentaje no puede superar el 100%.')
  if([purchase,rate,cap].includes(null))return hint('Completá los datos para ver el reintegro estimado.')
  if(used>cap)return hint('El monto consumido supera el tope indicado.')
  const raw=Math.round(purchase*rate/10000),available=cap-used,total=Math.min(raw,available)
  const note=total<raw?'Se aplicó el límite disponible de '+format(available)+'.':''
  const message='Para una compra de '+format(purchase)+' con un reintegro del '+(rate/100).toLocaleString('es-AR')+'%, el reintegro estimado es de '+format(total)+'. '+note+' El importe está sujeto a las condiciones del beneficio.'
  result.innerHTML=`<small>Reintegro estimado</small><strong>${format(total)}</strong>
   <div class="breakdown"><div>Sin aplicar el tope <b>${format(raw)}</b></div><div>Disponible antes de la compra <b>${free?'Sin tope':format(available)}</b></div>
   ${free?'':'<div>Saldo del tope después <b>'+format(available-total)+'</b></div>'}</div>
   <p>${message}</p><button class="primary" id="copyEstimate">Copiar respuesta</button>`
  $('copyEstimate').onclick=async e=>{
   const button=e.currentTarget
   try{await navigator.clipboard.writeText(message);button.textContent='Respuesta copiada'}
   catch{const range=document.createRange();range.selectNodeContents(result.querySelector('p'));window.getSelection().removeAllRanges();window.getSelection().addRange(range);button.textContent='Texto seleccionado · Ctrl + C'}
  }
 }
 $('example').onclick=()=>{
  $('unlimited').checked=false;$('purchase').value='50.000';$('rate').value='20';$('limit').value='7.500';$('used').value='2.000'
  drawRefund()
 }
 root.addEventListener('input',drawRefund)
 drawRefund()
})()
