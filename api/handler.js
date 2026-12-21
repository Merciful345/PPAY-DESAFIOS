const operations=new Set(['updates','update-change','suggest','suggestions','account','catalog','save','revision','lookup','list','book-source','workbook','remove-id','remove-month','verify','admin-login','query-count'])
module.exports=async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  try{
    if(req.method==='GET'){
      if(!process.env.CRON_SECRET||req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)return res.status(403).json({})
      await require('../respaldo').scheduled()
      return res.json(await require('../importar').scheduled())
    }
    const origin=req.headers.origin
    if(req.method!=='POST'||!origin||origin!=='https://'+req.headers.host||req.headers['x-desafios']!=='1')return res.status(403).json({})
    const op=req.query.action
    if(typeof op!=='string')return res.status(400).json({})
    const action=op.replace(/^manage-/,'')
    if(!['upload-part','append-ids','site','site-login','site-logout','dashboard','panel-change','logout','stats','storage','backup','backup-status'].includes(action)&&!operations.has(action))return res.status(404).json({})
    if(!process.env.PPAY_COMPACT_KEY||!process.env.PPAY_ACCESS_HASH)return res.status(503).json({})
    const body=req.body
    if(!body||typeof body!=='object')return res.status(400).json({})
    const result=await require('../api.js').request('/'+op,body)
    return res.status(200).json(result)
  }catch(err){
    console.error('PPAY',err.code||err.status||'internal',err.name)
    return res.status(err.status||503).json({message:err.publicMessage})
  }
}
