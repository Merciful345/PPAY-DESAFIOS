const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path')
const file=path.join(process.env.LOCALAPPDATA||'.','DesafiosPPay','access.json')
const derive=(password,salt)=>crypto.scryptSync(password,salt,32)
function encode(password){
 const salt=crypto.randomBytes(24).toString('hex')
 return JSON.stringify({salt,hash:derive(password,salt).toString('hex')})
}
function secret(role){
 if(role!=='admin'&&role!=='plus')throw Object.assign(Error('Rol inválido'),{status:403})
 const env=role==='plus'?process.env.PPAY_PLUS_HASH:process.env.PPAY_ACCESS_HASH
 const source=role==='plus'?path.join(path.dirname(file),'plus.json'):file
 if(env)return env
 if(process.env.VERCEL||!fs.existsSync(source))throw Object.assign(Error('Acceso sin configurar'),{status:503})
 return fs.readFileSync(source,'utf8')
}
function verify(password,role='admin'){
 const {salt,hash}=JSON.parse(typeof role==='object'?(role.pass||secret(role.level)):secret(role))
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
module.exports={verify,encode}
