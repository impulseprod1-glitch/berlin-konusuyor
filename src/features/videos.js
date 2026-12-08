import { db, collection, query, orderBy, limit, onSnapshot } from '../firebase-config.js';

// Our own YouTube + Instagram uploads, synced by scripts/fetch-videos.mjs.
// Thumbnails come from our Firebase Storage; the video itself opens on the
// platform, so no Google/Meta content loads on this page before a click.

const PLATFORM = {
  youtube: { icon: 'fab fa-youtube', label: 'YouTube' },
  instagram: { icon: 'fab fa-instagram', label: 'Instagram' },
};
const KIND = { short: 'Shorts', reel: 'Reels', video: 'Video' };

const escapeHtml = (s = '') => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const safeUrl = (u = '') => (/^(https:\/\/|\/(?!\/))/.test(u) ? u : '#');

function formatDate(ts) {
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  return isNaN(d) ? '' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function renderVideos(videos) {
  const section = document.getElementById('videolar');
  const grid = document.getElementById('videosGrid');
  const navLink = document.getElementById('navVideos');
  if (!section || !grid) return;

  section.hidden = videos.length === 0;
  if (navLink) navLink.setAttribute('href', videos.length ? '#videolar' : '#roportajlar');
  if (!videos.length) return;

  grid.innerHTML = videos.map((v) => {
    const p = PLATFORM[v.platform] || PLATFORM.youtube;
    const title = v.title || `${p.label} videosu`;
    return `
      <a class="video-card" href="${safeUrl(v.url)}" target="_blank" rel="noopener" aria-label="${escapeHtml(title)} — ${p.label}'da izle">
        <div class="video-thumb">
          <img src="${safeUrl(v.thumb)}" alt="" loading="lazy" decoding="async">
          <span class="video-play"><i class="fas fa-play" aria-hidden="true"></i></span>
          <span class="video-badge"><i class="${p.icon}" aria-hidden="true"></i> ${KIND[v.kind] || 'Video'}</span>
        </div>
        <div class="video-meta">
          <h3 class="video-title">${escapeHtml(title)}</h3>
          <span class="video-date">${formatDate(v.publishedAt)}</span>
        </div>
      </a>`;
  }).join('');
}

export function loadVideos() {
  if (!db) {
    setTimeout(loadVideos, 500);
    return;
  }
  const q = query(collection(db, 'videos'), orderBy('publishedAt', 'desc'), limit(8));
  onSnapshot(q, (snap) => {
    renderVideos(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, (err) => {
    console.error('[Videos]', err);
    renderVideos([]);
  });
}
