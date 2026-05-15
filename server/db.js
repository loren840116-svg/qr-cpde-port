const Database = require('better-sqlite3');
const path = require('path');
const fs   = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'tracker.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

// ── Schema ────────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT    UNIQUE NOT NULL,
    target_url  TEXT    NOT NULL,
    creator     TEXT,
    client      TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS clicks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    link_id     INTEGER NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    clicked_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    ip          TEXT,
    user_agent  TEXT,
    referer     TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_clicks_link    ON clicks(link_id);
  CREATE INDEX IF NOT EXISTS idx_clicks_time    ON clicks(clicked_at);
`);

// ── Queries ───────────────────────────────────────────────────────────────────
module.exports = {

  getLinkBySlug(slug) {
    return db.prepare('SELECT * FROM links WHERE slug = ?').get(slug);
  },

  getAllLinks() {
    return db.prepare(`
      SELECT
        l.*,
        COUNT(c.id)       AS click_count,
        MAX(c.clicked_at) AS last_click
      FROM links l
      LEFT JOIN clicks c ON c.link_id = l.id
      GROUP BY l.id
      ORDER BY l.created_at DESC
    `).all();
  },

  upsertLink({ slug, targetUrl, creator, client }) {
    db.prepare(`
      INSERT INTO links (slug, target_url, creator, client)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        target_url = excluded.target_url,
        creator    = excluded.creator,
        client     = excluded.client
    `).run(slug, targetUrl, creator || null, client || null);
    return db.prepare('SELECT * FROM links WHERE slug = ?').get(slug);
  },

  deleteLink(id) {
    db.prepare('DELETE FROM links WHERE id = ?').run(id);
  },

  logClick({ linkId, ip, userAgent, referer }) {
    db.prepare(
      'INSERT INTO clicks (link_id, ip, user_agent, referer) VALUES (?, ?, ?, ?)'
    ).run(linkId, ip, userAgent, referer);
  },

  getLinkStats(id) {
    const link = db.prepare('SELECT * FROM links WHERE id = ?').get(id);
    if (!link) return null;

    const totalClicks = db.prepare(
      'SELECT COUNT(*) AS n FROM clicks WHERE link_id = ?'
    ).get(id).n;

    // Clicks per day — last 30 days
    const byDay = db.prepare(`
      SELECT DATE(clicked_at) AS date, COUNT(*) AS clicks
      FROM clicks
      WHERE link_id = ?
        AND clicked_at >= DATE('now', '-30 days')
      GROUP BY DATE(clicked_at)
      ORDER BY date ASC
    `).all(id);

    // Last 7 days as an array [d-6, d-5, ..., today]
    const last7 = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const found = byDay.find(r => r.date === key);
      last7.push({ date: key, clicks: found ? found.clicks : 0 });
    }

    // Mobile vs Desktop
    const devices = db.prepare(`
      SELECT
        SUM(CASE WHEN user_agent LIKE '%Mobile%' OR user_agent LIKE '%Android%' THEN 1 ELSE 0 END) AS mobile,
        SUM(CASE WHEN user_agent NOT LIKE '%Mobile%' AND user_agent NOT LIKE '%Android%' THEN 1 ELSE 0 END) AS desktop
      FROM clicks WHERE link_id = ?
    `).get(id);

    return { link, totalClicks, byDay, last7, devices };
  },

  getSummaryStats() {
    const totalLinks  = db.prepare('SELECT COUNT(*) AS n FROM links').get().n;
    const totalClicks = db.prepare('SELECT COUNT(*) AS n FROM clicks').get().n;
    const today       = db.prepare(
      "SELECT COUNT(*) AS n FROM clicks WHERE DATE(clicked_at) = DATE('now')"
    ).get().n;
    const thisWeek    = db.prepare(
      "SELECT COUNT(*) AS n FROM clicks WHERE clicked_at >= DATE('now', '-7 days')"
    ).get().n;
    return { totalLinks, totalClicks, today, thisWeek };
  },
};
