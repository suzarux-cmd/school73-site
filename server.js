// Node.js mini-server for School 73 Samara prototype
// Serves static files from school-site-prototype/ and handles Admin IP + save-data API

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

// === CONFIG ===
const ROOT = path.join(__dirname);
const PORT = 3000;
const ADMIN_IP = '72.56.229.143'; // твой IP — получает доступ к Admin UI
const ALLOW_LOCALHOST_ADMIN = true; // для теста: localhost тоже админ (в продакшене = false)
const DATA_FILE = path.join(ROOT, 'config', 'site-data.json');

// === Helpers ===
function getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return forwarded.split(',')[0].trim();
    const conn = req.connection || req.socket || {};
    return conn.remoteAddress || 'unknown';
}

function isAdminIp(ip) {
    if (ALLOW_LOCALHOST_ADMIN && (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('::ffff:127.0.0.1'))) return true;
    return ip === ADMIN_IP;
}

// Serve file with correct content-type
function serveFile(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const mime = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css',
        '.js': 'application/javascript',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
        '.webp': 'image/webp',
        '.txt': 'text/plain',
        '.md': 'text/markdown'
    }[ext] || 'application/octet-stream';
    
    fs.readFile(filePath, (err, data) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end('<h1>404 Not Found</h1><p>File not found</p>');
            } else {
                res.writeHead(500, { 'Content-Type': 'text/plain' });
                res.end('Server error');
            }
            return;
        }
        res.writeHead(200, { 'Content-Type': mime });
        res.end(data);
    });
}

// === Server ===
const server = http.createServer((req, res) => {
    const parsed = url.parse(req.url, true);
    const pathname = parsed.pathname;
    const clientIp = getClientIp(req);
    
    // === API: Check Admin IP ===
    if (pathname === '/api/check-admin') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ isAdmin: isAdminIp(clientIp), clientIp }));
        return;
    }
    
    // === API: Save Data (admin only) ===
    if (pathname === '/api/save-data' && req.method === 'POST') {
        if (!isAdminIp(clientIp)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Forbidden: not admin IP' }));
            return;
        }
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true }));
            } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        });
        return;
    }
    
    // === Static files ===
    if (pathname === '/' || pathname === '/index.html') {
        serveFile(res, path.join(ROOT, 'index.html'));
    } else if (pathname.startsWith('/config/')) {
        serveFile(res, path.join(ROOT, pathname));
    } else if (pathname.startsWith('/css/')) {
        serveFile(res, path.join(ROOT, pathname));
    } else if (pathname.startsWith('/js/')) {
        serveFile(res, path.join(ROOT, pathname));
    } else if (pathname.startsWith('/assets/')) {
        serveFile(res, path.join(ROOT, pathname));
    } else {
        serveFile(res, path.join(ROOT, 'index.html')); // SPA fallback
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}/`);
    console.log(`Admin IP allowed: ${ADMIN_IP}`);
});