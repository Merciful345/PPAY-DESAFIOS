const {Pool}=require('pg')
const secret=require('fs').readFileSync(process.env.LOCALAPPDATA+'/DesafiosPPay/db.key','utf8').trim()
const pool=new Pool({...require('./conexion')('ppay_desafios_app',secret),max:2,idleTimeoutMillis:120000,keepAlive:true})
pool.on('error',e=>console.warn('Conexión inactiva cerrada',e.code))
module.exports=pool
if(require.main===module)pool.query("select current_user,revision,(select count(*) from pg_tables where schemaname='public') public_tables,(select count(*) from pg_tables where schemaname='desafios_ppay' and rowsecurity) protected_tables from desafios_ppay.control").then(r=>console.log(r.rows)).catch(e=>console.error(e.code,e.message)).finally(()=>pool.end())
