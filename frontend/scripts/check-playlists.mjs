// Checks every Academy playlist still exists on YouTube (oEmbed returns 200) and
// prints its real title and channel. Run: node scripts/check-playlists.mjs
// Written by Claude (2026-12-04).
import fs from 'node:fs'
const src = fs.readFileSync('lib/academy/playlists.ts', 'utf8')
const ids = [...src.matchAll(/slug: '([^']+)'[\s\S]*?ytPlaylistId: '([^']+)'/g)].map(m => [m[1], m[2]])
let bad = 0
for (const [slug, id] of ids) {
  const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/playlist?list=${id}&format=json`)
  if (!res.ok) { bad++; console.log(`MISSING ${slug} ${id} (HTTP ${res.status})`); continue }
  const j = await res.json()
  console.log(`ok      ${slug.padEnd(22)} ${j.title} — ${j.author_name}`)
}
if (bad) { console.error(`${bad} playlist(s) missing`); process.exit(1) }
