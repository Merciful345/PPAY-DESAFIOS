const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path')
const file=path.join(process.env.LOCALAPPDATA||'.','DesafiosPPay','access.json')
const derive=(password,salt)=>crypto.scryptSync(password,salt,32)
function encode(password){
 const salt=crypto.randomBytes(24).toString('hex')
 return JSON.stringify({salt,hash:derive(password,salt).toString('hex')})
}
function verify(password){
 const {salt,hash}=JSON.parse(process.env.PPAY_ACCESS_HASH||fs.readFileSync(file,'utf8'))
 if(typeof password!=='string'||!password||password.length>256||!crypto.timingSafeEqual(derive(password,salt),Buffer.from(hash,'hex')))throw Object.assign(Error('Clave incorrecta'),{status:401})
}
if(require.main===module){
 process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');console.log('READY')
 let s=''
 process.stdin.on('data',chunk=>{s+=chunk;if(/[\r\n]/.test(s)){
 const value=s.trim()
 if(value.length<10)process.exit(1)
 if(!fs.existsSync(file))fs.writeFileSync(file,encode(value),{flag:'wx',mode:0o600})
 verify(value);console.log('OK');process.exit(0)
 }})
}
function sign(payload){
 const secret=process.env.PPAY_ACCESS_HASH||fs.readFileSync(file,'utf8')
 return crypto.createHmac('sha256',secret).update('admin:'+payload).digest('hex')
}
function login(password){
 verify(password)
 const expires=Date.now()+30*60*1000
 const payload=expires+'.'+crypto.randomBytes(16).toString('hex')
 return {token:payload+'.'+sign(payload)}
}
function authorized(token){
 if(typeof token!=='string'||!/^[0-9]{13}[.][a-f0-9]{32}[.][a-f0-9]{64}$/.test(token))return false
 const [exp,nonce,mac]=token.split('.')
 return Number(exp)>Date.now()&&crypto.timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(sign(exp+'.'+nonce),'hex'))
}
module.exports={verify,login,authorized}
