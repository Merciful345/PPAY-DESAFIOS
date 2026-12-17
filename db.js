const {Pool}=require('pg')
const secret=process.env.PPAY_COMPACT_KEY||(!process.env.VERCEL&&require('fs').readFileSync(process.env.LOCALAPPDATA+'/DesafiosPPay/ymnsvkpplljumactkjsb.key','utf8').trim())
if(!secret)throw Error('Falta configurar PPAY_COMPACT_KEY')
// Una importación mantiene una transacción abierta mientras se consulta el catálogo.
const pool=new Pool({...require('./conexion')('ppay_desafios_app',secret),max:2,idleTimeoutMillis:process.env.VERCEL?1000:15000,keepAlive:true,maxUses:process.env.VERCEL?1:100})
pool.on('connect',client=>{
  // Durante una transacción pg-pool retira su manejador de errores de reposo.
  client.on('error',err=>console.warn('Conexión interrumpida',err.code||'desconexión'))
})
pool.on('error',e=>console.warn('Conexión inactiva cerrada',e.code))
module.exports=pool
if(require.main===module)pool.query("select current_user,revision,(select count(*) from pg_tables where schemaname='public') public_tables,(select count(*) from pg_tables where schemaname='desafios_ppay' and rowsecurity) protected_tables from desafios_ppay.control").then(r=>console.log(r.rows)).catch(e=>console.error(e.code,e.message)).finally(()=>pool.end())
