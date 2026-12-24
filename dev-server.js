// Servidor estático só para testar no computador: node dev-server.js
// Em produção o site é estático (GitHub Pages); as salas rodam no navegador de quem cria.
// /mesa.js, /base.js e o que mais for da Igoteca vêm da pasta dela, se estiver ao lado desta, ou do site.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const FOLDERS = [__dirname, path.resolve(__dirname, '../igorcruzf.github.io')];
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

http
  .createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const send = ([folder, ...others]) => {
      if (!folder) return res.writeHead(302, { Location: `https://igorcruzf.github.io/${encodeURI(rel)}` }).end();
      const file = path.resolve(folder, rel);
      if (!file.startsWith(folder + path.sep)) return res.writeHead(403).end();
      fs.readFile(file, (err, data) => {
        if (err) return send(others);
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        res.end(data);
      });
    };
    send(FOLDERS);
  })
  .listen(PORT, () => console.log(`Efeito manada em http://localhost:${PORT}`));
