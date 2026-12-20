const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {execFile} = require('node:child_process');
require('./api').start();
const url = 'http://localhost:3000/';
function openPage() {
  console.log(url);
  if (process.platform === 'win32') execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url]);
}
const server = http.createServer((req, res) => {
  const route = req.url.split('?')[0];
  const admin = route.replace(/\/$/, '').replace(/%2b/ig,'+');
  if (admin === '/admin' || admin === '/admin/+') {
    res.writeHead(302, {Location: '/#' + admin, 'Cache-Control':'no-store'});
    return res.end();
  }
  const illustration = ['/ruta.svg','/busqueda.svg','/calendario.svg','/404.html'].includes(route)
  const file = illustration ? route.slice(1) : route === '/' || route === '/index.html' ? 'index.html' : route === '/panel.css' ? 'panel.css' : route === '/panel.js' ? 'panel.js' : route === '/informe.js' ? 'informe.js' : route === '/beneficios.js' ? 'beneficios.js' : route === '/app.js' ? 'app.js' : route === '/favicon.svg' ? 'favicon.svg' : route === '/ppay.svg' ? 'ppay.svg' : route === '/TPlogo2025.svg' ? 'TPlogo2025.svg' : null;
  if (!file) {
    if (!req.headers.accept?.includes('text/html')) return res.writeHead(404).end()
    return fs.readFile(path.join(__dirname,'public','404.html'),(err,html)=>{
      res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'}).end(err?'Página no encontrada':html)
    })
  }
  fs.readFile(path.join(__dirname, 'public', file), (err, bytes) => {
    if (err) return res.writeHead(500).end();
    res.writeHead(200, {
      'Content-Type': (file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html') + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Desafios-Local': 'ppay'
    });
    res.end(bytes);
  });
});
server.on('error', async err => {
  if (err.code === 'EADDRINUSE') {
    const response = await fetch(url, {redirect:'manual'}).catch(() => null);
    if (response && (response.headers.get('x-desafios-local') === 'ppay' || (await response.text()).includes('id="storage"'))) return openPage();
  }
  console.error(err.message);
  process.exitCode = 1;
});
server.listen(3000, '127.0.0.1', () => {
  console.log('Servidor local iniciado. Para detenerlo usa Ctrl+C.');
  openPage();
});
