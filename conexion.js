const host='aws-2-us-east-1.pooler.supabase.com', ref='ymnsvkpplljumactkjsb'
const config=(user,password)=>({host,port:5432,user:user+'.'+ref,password,database:'postgres',ssl:{rejectUnauthorized:true,ca:require('fs').readFileSync(__dirname+'/prod-ca-2021.crt')},connectionTimeoutMillis:10000})
module.exports=config