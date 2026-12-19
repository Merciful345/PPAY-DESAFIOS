function presentation(stats){
 const number=n=>Number(n).toLocaleString('es-AR')
 const size=n=>(n/1048576).toLocaleString('es-AR',{maximumFractionDigits:1})+' MiB'
 const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const stamp=new Date(stats.corte).toLocaleString('es-AR',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'})
 const groups=new Map()
 let total=0
 for(const r of stats.rows){
  const group=groups.get(r.mes)||{count:0,n:0}
  group.count++
  group.n+=r.cantidad
  total+=r.cantidad
  groups.set(r.mes,group)
 }
 const top=stats.rows.filter(r=>r.cantidad>0).sort((a,b)=>b.cantidad-a.cantidad).slice(0,5)
 const month=k=>new Date(k+'-01T12:00:00Z').toLocaleDateString('es-AR',{month:'long',year:'numeric',timeZone:'UTC'})
 const pct=(n,den)=>den?(100*n/den).toLocaleString('es-AR',{maximumFractionDigits:1})+' %':'—'
 const metric=(label,n,detail)=>`<div class="metric"><span>${label}</span><strong>${number(n)}</strong><small>${detail}</small></div>`
 const meter=(n,den)=>`<div class="track"><i style="width:${den?100*n/den:0}%"></i></div>`
 return `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Personal Pay · Estadísticas de desafíos</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6fc;color:#171b39;font:16px/1.4 "Segoe UI",Arial,sans-serif}
main{max-width:1200px;margin:auto;padding:32px}header,.line,.storage,footer{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
header{margin-bottom:22px}h1,h2,p{margin:0}h1{font-size:clamp(24px,3vw,36px);letter-spacing:-1px}h2{font-size:20px;letter-spacing:-.5px}small,p,footer{color:#606582;font-size:14px}p{margin-top:5px}
.brand{color:#5146df;font-weight:700;letter-spacing:.12em;font-size:12px;text-transform:uppercase}
.cards,.columns{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:16px}
.columns{grid-template-columns:1fr 1fr}
section,.metric,.storage{background:white;border:1px solid #e2e4f2;border-radius:18px;padding:24px;break-inside:avoid}
.metric strong{display:block;font-size:clamp(26px,3.5vw,46px);letter-spacing:-1.4px;line-height:1.25;margin:5px 0;font-variant-numeric:tabular-nums}
.metric span{font-weight:600}.metric:first-child{background:#574bf3;color:white}.metric:first-child small{color:#eeecff}
.line{margin-top:19px;font-variant-numeric:tabular-nums}.line span:first-letter{text-transform:uppercase}
.track{background:#eeeff8;height:10px;border-radius:8px;overflow:hidden;margin:9px 0 6px}
.track i{display:block;background:#6357fa;height:100%;border-radius:inherit}
.rank .line{margin-top:13px;font-size:15px}.rank .track{height:6px;margin:5px 0}.rank i{background:#239a88}
.storage{padding:18px 24px}.storage b{color:#473bcc}.storage span{font-size:15px}
footer{margin-top:16px;font-size:13px}
@media(max-width:730px){main{padding:16px}.cards,.columns{grid-template-columns:1fr}.metric,section{padding:18px}}
@page{size:A4 landscape;margin:9mm}
@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact;background:white}main{padding:0}header{margin-bottom:12px}.cards,.columns{gap:12px;margin-bottom:12px}.metric,section{padding:16px}.metric strong{font-size:32px}h1{font-size:27px}.rank .line{margin-top:9px}footer{margin-top:10px}}
</style></head>
<body><main>
<header><div><div class="brand">Personal Pay · Atención al cliente</div><h1>Desafíos en cifras</h1></div><small>Corte del ${stamp} · Argentina</small></header>
<div class="cards">
${metric('Participaciones registradas',total,'Un mismo ID puede figurar en varios desafíos.')}
${metric('Desafíos cargados',stats.rows.length,groups.size===1?'En un mes del catálogo':'En '+groups.size+' meses del catálogo')}
${metric('Consultas de ID',stats.consultas,'Acumuladas, con y sin coincidencias.')}
</div>
<div class="columns">
<section><h2>Participaciones por mes</h2><p>Distribución según el mes del catálogo.</p>
${[...groups].map(([k,g])=>`<div class="line"><span>${month(k)}</span><b>${number(g.n)}</b></div>${meter(g.n,total)}<small>${number(g.count)} ${g.count===1?'desafío':'desafíos'} · ${pct(g.n,total)} del total</small>`).join('')||'<p>Sin desafíos cargados.</p>'}
</section>
<section class="rank"><h2>Listas con más participantes</h2><p>Hasta cinco desafíos, ordenados por cantidad de IDs.</p>
${top.map(r=>`<div class="line"><span>${escape(r.codigo)} · ${escape(r.mes.slice(0,4))}</span><b>${number(r.cantidad)}</b></div>${meter(r.cantidad,top[0].cantidad)}`).join('')||'<p>Sin listas cargadas.</p>'}
</section></div>
<div class="storage"><b>Almacenamiento</b><span>IDs e índices <b>${size(stats.bytes)}</b></span><span>Base completa <b>${size(stats.base)}</b></span></div>
<footer><span>Las listas indican quiénes pueden participar. El sistema no mide premios obtenidos.</span><span>Emanuel Aguirre · 2026</span></footer>
</main></body></html>`
}
if(typeof module!=='undefined')module.exports=presentation
