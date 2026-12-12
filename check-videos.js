// Prints each posted video's privacy and processing status as YouTube reports it (for diagnosing uploads).
'use strict';
const fs = require('fs');
const { accessToken } = require('./upload.js');
(async () => {
  // (2026-12-12) every posted video, 50 at a time: which YouTube still has, and which it no longer returns (deleted or removed)
  const all = fs.readFileSync('videos.jsonl', 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), token = await accessToken(), found = new Map();
  for (let i = 0; i < all.length; i += 50) {
    const ids = all.slice(i, i + 50).map(v => v.id);
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=${ids.join(',')}`, { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json(); if (j.error) console.log('error', JSON.stringify(j.error));
    for (const v of j.items || []) found.set(v.id, v);
  }
  for (const v of all) { const f = found.get(v.id); console.log(v.date, v.id, f ? `${f.status.privacyStatus} ${f.status.uploadStatus}${f.status.rejectionReason ? ' ' + f.status.rejectionReason : ''}` : 'NOT FOUND', '|', v.title); }
  console.log(`${found.size} of ${all.length} found`);
  const c = await fetch('https://www.googleapis.com/youtube/v3/channels?part=status,snippet&mine=true', { headers: { Authorization: `Bearer ${token}` } });
  console.log('channel', c.status, JSON.stringify(await c.json()).slice(0, 1500));
})().catch(e => { console.log('error', e.message); process.exit(1); });
