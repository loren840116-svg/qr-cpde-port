require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const db         = require('./db');

const app     = express();
const PORT    = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || 'change-this-key';

app.use(cors());
app.use(express.json());

// ── Auth middleware ───────────────────────────────────────────────────────────
function auth(req, res, next) {
  const key = req.headers['x-api-key'] || req.query.apiKey;
  if (key !== API_KEY) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

function getIP(req) {
  return (req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
}

// ── PUBLIC: Redirect + log click ─────────────────────────────────────────────
// QR codes will point to: https://yourserver.com/client/creator
app.get('/:client/:creator', (req, res) => {
  const slug = `${req.params.client}/${req.params.creator}`;
  const link = db.getLinkBySlug(slug);
  if (!link) return res.status(404).send('Link not found.');

  db.logClick({
    linkId:    link.id,
    ip:        getIP(req),
    userAgent: req.headers['user-agent'] || '',
    referer:   req.headers['referer']    || '',
  });

  res.redirect(302, link.target_url);
});

// ── API: Summary stats ────────────────────────────────────────────────────────
app.get('/api/stats', auth, (req, res) => {
  res.json(db.getSummaryStats());
});

// ── API: All links with click counts ─────────────────────────────────────────
app.get('/api/links', auth, (req, res) => {
  res.json(db.getAllLinks());
});

// ── API: Create or update a link ─────────────────────────────────────────────
app.post('/api/links', auth, (req, res) => {
  const { slug, targetUrl, creator, client } = req.body;
  if (!slug || !targetUrl) {
    return res.status(400).json({ error: 'slug and targetUrl are required' });
  }
  const link = db.upsertLink({ slug, targetUrl, creator, client });
  res.json(link);
});

// ── API: Delete a link ────────────────────────────────────────────────────────
app.delete('/api/links/:id', auth, (req, res) => {
  db.deleteLink(req.params.id);
  res.json({ ok: true });
});

// ── API: Per-link detailed stats ──────────────────────────────────────────────
app.get('/api/links/:id/stats', auth, (req, res) => {
  const stats = db.getLinkStats(req.params.id);
  if (!stats) return res.status(404).json({ error: 'Link not found' });
  res.json(stats);
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', (_, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`QR Tracker server running on port ${PORT}`);
  console.log(`API Key: ${API_KEY}`);
});
