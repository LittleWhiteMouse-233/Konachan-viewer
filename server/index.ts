import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';
import { parseOverview, parsePreview } from './parser.js';
import { proxyFetch as fetch, getProxyConfig, setProxyConfig } from './proxy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Headers to pass Cloudflare's bot detection
const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

// --- Request logging middleware ---
app.use((req, _res, next) => {
  const ts = new Date(new Date().getTime() + 8 * 60 * 60 * 1000).toISOString().slice(11, 23);
  console.log(`[${ts}] ${req.method} ${req.originalUrl}`);
  next();
});

app.get('/api/overview', async (req, res) => {
  try {
    const pageParam = req.query.page || '1';
    const page = parseInt(pageParam as string, 10);
    if (!Number.isFinite(page) || page < 1) {
      res.status(400).json({ error: 'page must be a positive integer' });
      return;
    }
    const tags = (req.query.tags as string) || '';
    const url = `https://konachan.net/post?page=${page}&tags=${encodeURIComponent(tags)}`;
    console.log(`  → fetching: ${url}`);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: FETCH_HEADERS,
    });
    console.log(`  ← status: ${response.status}`);
    const html = await response.text();
    console.log(`  ← body length: ${html.length} bytes`);
    const data = parseOverview(html, page);
    console.log(`  ← parsed: ${data.images.length} images, hasNext=${data.pagination.hasNext}`);
    res.json(data);
  } catch (err) {
    console.error(`  ✗ error:`, err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/preview/:imageId', async (req, res) => {
  try {
    const { imageId } = req.params;
    const imgId = parseInt(imageId, 10);
    if (!Number.isFinite(imgId) || imgId < 1) {
      res.status(400).json({ error: 'imageId must be a positive integer' });
      return;
    }
    const url = `https://konachan.net/post/show/${imgId}`;
    console.log(`  → fetching: ${url}`);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: FETCH_HEADERS,
    });
    console.log(`  ← status: ${response.status}`);
    const html = await response.text();
    console.log(`  ← body length: ${html.length} bytes`);
    const data = parsePreview(html, imgId);
    console.log(`  ← parsed: id=${data.imageId}, tags=${data.tags.length}`);
    res.json(data);
  } catch (err) {
    console.error(`  ✗ error:`, err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/proxy-image', async (req, res) => {
  try {
    const url = req.query.url as string;
    if (!url) {
      res.status(400).json({ error: 'url param required' });
      return;
    }

    // Only allow proxying images from konachan.net
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      res.status(400).json({ error: 'invalid URL' });
      return;
    }
    if (parsed.hostname !== 'konachan.net') {
      res.status(403).json({ error: 'only konachan.net images are allowed' });
      return;
    }

    const response = await fetch(url, {
      signal: AbortSignal.timeout(30000),
      headers: FETCH_HEADERS,
    });
    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const sizeLimit = 50 * 1024 * 1024; // 50 MB
    if (buffer.byteLength > sizeLimit) {
      res.status(413).json({ error: 'image too large' });
      return;
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.byteLength);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Proxy configuration (read/write at runtime)
app.get('/api/settings/proxy', (_req, res) => {
  res.json(getProxyConfig());
});

app.post('/api/settings/proxy', express.json(), (req, res) => {
  const { enabled, url } = req.body;
  if (typeof enabled !== 'boolean' || typeof url !== 'string' || !url.trim()) {
    res.status(400).json({ error: 'enabled (boolean) and url (non-empty string) are required' });
    return;
  }
  setProxyConfig(enabled, url.trim());
  res.json(getProxyConfig());
});

// Serve static files in production
const distPath = path.resolve(__dirname, '..', 'dist');
app.use(express.static(distPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    next();
    return;
  }
  res.sendFile(path.join(distPath, 'index.html'), (err) => {
    if (err) next();
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
