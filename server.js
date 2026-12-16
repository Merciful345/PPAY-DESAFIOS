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
  const file = route === '/' || route === '/index.html' ? 'index.html' : route === '/app.js' ? 'app.js' : route === '/ppay.svg' ? 'ppay.svg' : route === '/TPlogo2025.svg' ? 'TPlogo2025.svg' : null;
  if (!file) return res.writeHead(404).end();
  fs.readFile(path.join(__dirname, 'desafios', 'dist', file), (err, bytes) => {
    if (err) return res.writeHead(500).end();
    res.writeHead(200, {
      'Content-Type': (file === 'app.js' ? 'text/javascript' : file.endsWith('.svg') ? 'image/svg+xml' : 'text/html') + '; charset=utf-8',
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
