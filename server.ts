import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { app } from './server/app.ts';

const PORT = Number(process.env.PORT ?? 3000);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  // Ensure robots.txt and sitemap.xml always return real XML/text (never SPA HTML fallback)
  const publicDir = path.resolve(process.cwd(), 'public');
  const distDir = path.resolve(process.cwd(), 'dist');

  app.get('/robots.txt', (_req, res) => {
    const filePath = isProd
      ? path.join(distDir, 'robots.txt')
      : path.join(publicDir, 'robots.txt');
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(filePath);
      return;
    }
    res.status(404).send('Not found');
  });

  app.get('/sitemap.xml', (_req, res) => {
    const filePath = isProd
      ? path.join(distDir, 'sitemap.xml')
      : path.join(publicDir, 'sitemap.xml');
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(filePath);
      return;
    }
    res.status(404).send('Not found');
  });

  if (!isProd) {
    // Serve optimized public/images with strong caching in dev as well
    app.use(
      '/images',
      express.static(path.join(publicDir, 'images'), {
        maxAge: '30d',
        etag: true,
      })
    );
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        maxAge: '30d',
        etag: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.includes(`${path.sep}images${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=2592000');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/internal')) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      }
      const idx = path.join(distDir, 'index.html');
      if (fs.existsSync(idx)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(idx);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Haisya Report server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
