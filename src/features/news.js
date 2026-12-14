import { db, auth, collection, query, orderBy, limit, onSnapshot, setDoc, doc, serverTimestamp, deleteDoc } from '../firebase-config.js';
import { translations, currentLang } from '../utils/i18n.js';
import { renderAIDashboard } from './dashboard.js';

export const CATEGORY_IMAGES = {
  politics: ['/img/site/cat-politics-1.webp', '/img/site/cat-politics-2.webp'],
  culture: ['/img/site/cat-culture-1.webp', '/img/site/cat-culture-2.webp'],
  economy: ['/img/site/cat-economy-1.webp', '/img/site/cat-economy-2.webp'],
  lifestyle: ['/img/site/cat-lifestyle-1.webp', '/img/site/cat-lifestyle-2.webp'],
  default: ['/img/site/cat-default-1.webp', '/img/site/cat-default-2.webp']
};

export const PLACEHOLDER_IMG = CATEGORY_IMAGES.default[0];
export let globalNews = [];

// Only images we own are shown: uploads from the admin panel (Firebase
// Storage) and our self-hosted stock photos. Publishers' photos are licensed
// to them, not to us, so they are never displayed or hotlinked.
const OWN_IMAGE = /^(\/|https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/berlin-konusuyor\.firebasestorage\.app\/)/;

export function getNewsImage(article) {
  if (article.image && OWN_IMAGE.test(article.image)) return article.image;
  
  // Gelişmiş Keyword Eşleme
  const title = (article.title || '').toLowerCase();
  let category = article.category || 'default';
  
  if (title.includes('ekonomi') || title.includes('enflasyon') || title.includes('euro')) category = 'economy';
  if (title.includes('sinema') || title.includes('sergi') || title.includes('konser')) category = 'culture';
  if (title.includes('grev') || title.includes('siyaset') || title.includes('scholz')) category = 'politics';
  if (title.includes('mekan') || title.includes('restoran') || title.includes('gezi')) category = 'lifestyle';

  const categoryPool = CATEGORY_IMAGES[category] || CATEGORY_IMAGES.default;
  const str = article.title || article.summary_tr || article.id || "berlin";
  const index = Array.from(str).reduce((acc, char) => acc + char.charCodeAt(0), 0) % categoryPool.length;
  return categoryPool[index];
}

export function formatDate(isoDate) {
  try {
    const d = new Date(isoDate);
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '';
  }
}

export function calculateReadTime(text) {
  const wordsPerMinute = 200;
  const noOfWords = (text || '').trim().split(/\s+/).length || 1;
  const minutes = Math.ceil(noOfWords / wordsPerMinute);
  return minutes || 1;
}

export function getTimeAgo(isoDate) {
  const diff = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'az önce';
  if (mins < 60) return `${mins} dakika önce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

export let currentEngineIndex = 0;
export let currentEngineArticles = [];

const CATEGORY_LABELS = { politics: 'Siyaset', economy: 'Ekonomi', culture: 'Kültür', lifestyle: 'Yaşam', berlin: 'Berlin', almanya: 'Almanya' };
const categoryLabel = (c) => CATEGORY_LABELS[c] || 'Gündem';

// Feed text is third-party: never let it become markup.
import { escapeHtml } from '../utils/escape.js';

/** The Turkish headline when the news job translated it, otherwise the original. */
export const headline = (a) => a.title_tr || a.summary_tr || a.title || '';

const NEWS_PAGE = 8;
let newsShown = NEWS_PAGE;
let newsCategory = 'all';

export function renderNews(articles, category = 'all') {
  const container = document.getElementById('newsEngine');
  const countSpan = document.getElementById('newsCount');
  const moreBtn = document.getElementById('newsMore');
  if (!container) return;

  if (category !== newsCategory) {
    newsCategory = category;
    newsShown = NEWS_PAGE;
  }

  const filtered = category === 'all'
    ? articles
    : articles.filter(a => a.category === category);

  if (filtered.length === 0) {
    container.innerHTML = '<p class="news-empty">Bu kategoride şu an haber yok.</p>';
  } else {
    container.innerHTML = filtered.slice(0, newsShown).map((article) => {
      const globalIdx = globalNews.indexOf(article);
      return `
      <article class="text-news-block" data-action="open-news" data-index="${globalIdx}" tabindex="0">
        <div class="text-news-top">
          <span class="text-news-category">${categoryLabel(article.category)}</span>
          <h3 class="text-news-title">${escapeHtml(headline(article))}</h3>
        </div>
        <div class="text-news-footer">
          <span class="text-news-source">${escapeHtml(article.source)}</span>
          <span class="text-news-action">Oku <i class="fas fa-chevron-right" aria-hidden="true"></i></span>
        </div>
      </article>`;
    }).join('');
  }

  if (countSpan) countSpan.textContent = `${filtered.length} haber`;
  if (moreBtn) {
    moreBtn.hidden = filtered.length <= newsShown;
    moreBtn.onclick = () => {
      newsShown += NEWS_PAGE;
      renderNews(articles, category);
    };
  }
}

export function renderPremiumNews(articles, container) {
  if (articles.length === 0) {
    container.innerHTML = `<div class="empty-state"><p>Bu bölümde henüz analiz bulunmuyor.</p></div>`;
    return;
  }

  container.innerHTML = articles.map((article) => {
    const rawTitle = article.summary_tr || article.title || '';
    const safeTitle = rawTitle.replace(/"/g, '&quot;');
    const globalIdx = globalNews.indexOf(article);
    const imgUrl = getNewsImage(article);
    const readTime = calculateReadTime(article.content || rawTitle);

    return `
      <article class="premium-news-card reveal" data-action="open-news" data-index="${globalIdx}">
        <div class="card-bg" style="background-image: url('${imgUrl}')"></div>
        <div class="card-overlay"></div>
        <div class="card-content">
          <span class="card-category">${article.category || 'ANALİZ'}</span>
          <h3 class="card-title">${rawTitle}</h3>
          <p class="card-desc">${article.content || rawTitle}</p>
          <div class="card-footer">
            <div class="source-badge">
              <div class="source-icon"><i class="fas fa-feather-alt"></i></div>
              <span>${article.source}</span>
            </div>
            <span class="read-time"><i class="far fa-clock"></i> ${readTime} dk okuma</span>
          </div>
        </div>
      </article>
    `;
  }).join('');

  // Re-observe elements if observer exists
  if (window.revealObserver) {
    container.querySelectorAll('.reveal').forEach(el => window.revealObserver.observe(el));
  }
}

// Cards are focusable; open them with Enter/Space like a button.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest?.('.text-news-block[data-action="open-news"]');
  if (!card) return;
  e.preventDefault();
  if (window.openNewsModal) window.openNewsModal(parseInt(card.dataset.index, 10));
});

export function renderTicker(articles) {
  const ticker = document.getElementById('tickerContent');
  if (!ticker || !articles.length) return;

  const items = [...articles, ...articles].map((a, i) => `
    <span class="ticker-item" data-action="open-news" data-index="${i % articles.length}">${escapeHtml(headline(a))}</span>
  `).join('');

  ticker.innerHTML = items;
}

export function renderHeroFeatured(article) {
  // Hero featured kutusu kaldırıldı.
}

export async function fetchFallbackNews() {
  try {
    const res = await fetch('/data/news.json');
    if (!res.ok) throw new Error('News fallback fetch failed');
    const data = await res.json();
    if (data.articles && data.articles.length > 0) {
      globalNews = data.articles;
      renderNews(globalNews);
      renderTicker(globalNews);

      if (data.insights && typeof renderAIDashboard === 'function') {
        renderAIDashboard(data.insights);
      }
      if (window.initBerlinPulse) window.initBerlinPulse(globalNews);
      openDeepLinkOnce();
    }
  } catch (err) {
    console.error('[News] Fallback error:', err);
  }
}

export async function loadNews() {
  const grid = document.getElementById('newsGrid');
  if (grid) grid.innerHTML = '<div class="skeleton-card"></div>'.repeat(4);

  if (!db) {
    setTimeout(loadNews, 500);
    return;
  }

  try {
    let newsLoadingTimeout = setTimeout(() => {
      fetchFallbackNews();
    }, 5000);

    // The page shows a few dozen items; the collection keeps every item ever imported.
    const q = query(collection(db, "news"), orderBy("date", "desc"), limit(40));

    onSnapshot(q, async (snapshot) => {
      if (newsLoadingTimeout) clearTimeout(newsLoadingTimeout);
      let firestoreNews = [];
      snapshot.forEach((doc) => {
        firestoreNews.push({ id: doc.id, ...doc.data() });
      });

      if (firestoreNews.length === 0) {
        fetchFallbackNews();
      } else {
        // Prefer items our news job translated; another feed writes German-only ones.
        const turkish = firestoreNews.filter((a) => a.title_tr);
        globalNews = turkish.length >= 6 ? turkish : firestoreNews;
        renderNews(globalNews);
        renderTicker(globalNews);
        if (window.initBerlinPulse) window.initBerlinPulse(globalNews);
        openDeepLinkOnce();
      }
    }, (error) => {
      console.error('[News] onSnapshot error:', error);
      if (newsLoadingTimeout) clearTimeout(newsLoadingTimeout);
      fetchFallbackNews();
    });

  } catch (err) {
    console.error('[News] Firestore error:', err);
    fetchFallbackNews();
  }
}

export function shareNews(title) {
  if (navigator.share) {
    navigator.share({
      title: 'Berlin Konuşuyor',
      text: title,
      url: window.location.href
    }).catch(console.error);
  } else {
    alert('Paylaş: ' + title);
  }
}

export async function toggleBookmark(index, btnEl) {
  const btn = btnEl || event.currentTarget;
  if (!auth.currentUser) {
    alert("Haberleri kaydetmek için lütfen önce Giriş Yapınız.");
    return;
  }

  const article = globalNews[index];
  if (!article) return;

  const icon = btn.querySelector('i');
  const isBookmarking = !icon.classList.contains('fas'); 
  
  icon.classList.toggle('fas', isBookmarking);
  icon.classList.toggle('far', !isBookmarking);

  try {
    const safeTitle = (article.title || '').replace(/[^a-zA-Z0-9]/g, '').substring(0, 25);
    const docId = `${auth.currentUser.uid}_${safeTitle}`;
    const bookmarkRef = doc(db, "bookmarks", docId);

    if (isBookmarking) {
      await setDoc(bookmarkRef, {
        userId: auth.currentUser.uid,
        title: headline(article),
        source: article.source || 'Haber',
        dateAdded: serverTimestamp()
      });
    } else {
      await deleteDoc(bookmarkRef);
    }
  } catch (err) {
    console.error('Bookmark toggle DB error:', err);
  }
}

// ── Dynamic SEO Update ──
function updateNewsMeta(article) {
  if (!article) return;
  const title = headline(article);
  const desc = (article.content || title).substring(0, 160);
  const img = getNewsImage(article);
  const url = `https://berlinkonusuyor.com/#!news/${article.id || ''}`;

  document.title = `${title} — Berlin Konuşuyor`;
  
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', desc);

  // OG Tags
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', title);

  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', desc);

  const ogImage = document.querySelector('meta[property="og:image"]');
  if (ogImage) ogImage.setAttribute('content', img);

  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content', url);

  // JSON-LD NewsArticle
  let newsSchema = document.getElementById('newsEntrySchema');
  if (!newsSchema) {
    newsSchema = document.createElement('script');
    newsSchema.id = 'newsEntrySchema';
    newsSchema.type = 'application/ld+json';
    document.head.appendChild(newsSchema);
  }
  
  const schemaData = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "headline": title,
    "image": [img],
    "datePublished": article.date || new Date().toISOString(),
    "author": { "@type": "Organization", "name": "Berlin Konuşuyor" },
    "publisher": { 
      "@type": "Organization", 
      "name": "Berlin Konuşuyor", 
      "logo": { "@type": "ImageObject", "url": "https://berlinkonusuyor.com/icon-512.png" }
    }
  };
  newsSchema.text = JSON.stringify(schemaData);

  // Twitter Tags
  const twTitle = document.querySelector('meta[property="twitter:title"]');
  if (twTitle) twTitle.setAttribute('content', title);

  const twImage = document.querySelector('meta[property="twitter:image"]');
  if (twImage) twImage.setAttribute('content', img);
}

window.renderNews = renderNews;

// ── Haber Modalı Mantığı & Deep Linking ──
// The modal owns one history entry (#!news/<id>), so the phone's back button
// closes it. Closing by button goes back through that entry instead of
// pushing a new one; otherwise every back press reopened the article.
let modalPushedHistory = false;

function showNewsModal(index) {
  const modal = document.getElementById('newsModal');
  const article = globalNews[index];
  if (!modal || !article) return false;

  document.getElementById('newsModalTitle').innerText = headline(article);
  document.getElementById('newsModalSource').innerText = article.source || 'Berlin Konuşuyor';
  document.getElementById('newsModalDate').innerText = formatDate(article.date);
  // Our own Turkish summary only; the publisher's original teaser stays at the source (link).
  document.getElementById('newsModalDesc').textContent = article.summary_tr || headline(article);
  document.getElementById('newsModalImg').style.backgroundImage = `url('${getNewsImage(article)}')`;
  const linkBtn = document.getElementById('newsModalLink');
  if (linkBtn) linkBtn.href = article.url || '#';

  updateNewsMeta(article);

  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
  return true;
}

function hideNewsModal() {
  const modal = document.getElementById('newsModal');
  if (!modal || !modal.classList.contains('active')) return;
  modal.classList.remove('active');
  document.body.style.overflow = '';
  if (window.updateMeta && window.currentLang) window.updateMeta(window.currentLang);
  const newsSchema = document.getElementById('newsEntrySchema');
  if (newsSchema) newsSchema.remove();
}

const newsIdOf = (index) => globalNews[index]?.id || `news-${index}`;

window.openNewsModal = (index) => {
  if (!showNewsModal(index)) return;
  const hash = `#!news/${newsIdOf(index)}`;
  if (window.location.hash !== hash) {
    window.history.pushState({ newsModal: true }, '', hash);
    modalPushedHistory = true;
  }
};

window.closeNewsModal = () => {
  const modal = document.getElementById('newsModal');
  if (!modal || !modal.classList.contains('active')) return;
  if (modalPushedHistory) {
    modalPushedHistory = false;
    window.history.back(); // popstate hides the modal
    return;
  }
  hideNewsModal();
  // Opened from a shared link: drop the hash without adding a history entry.
  if (window.location.hash.startsWith('#!news/')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
};

// The URL decides: #!news/<id> shows that article, anything else hides it.
function syncModalWithUrl() {
  const hash = window.location.hash;
  if (!hash.startsWith('#!news/')) {
    modalPushedHistory = false;
    hideNewsModal();
    return;
  }
  const id = decodeURIComponent(hash.slice('#!news/'.length));
  const index = globalNews.findIndex((n, i) => (n.id || `news-${i}`) === id);
  if (index !== -1) showNewsModal(index);
}

window.addEventListener('popstate', syncModalWithUrl);

// A shared link (#!news/<id>) opens its article once the first news arrive;
// later Firestore updates must not reopen a modal the reader has closed.
let deepLinkChecked = false;
function openDeepLinkOnce() {
  if (deepLinkChecked) return;
  deepLinkChecked = true;
  syncModalWithUrl();
}

export function loadNewsWithDeepLink() {
  return loadNews();
}


// ── Olay Dinleyicisi (Event Delegation) ──
document.addEventListener('click', (e) => {
  const nextCardBtn = e.target.closest('[data-action="next-news-card"]');
  if (nextCardBtn) {
    if (currentEngineIndex < currentEngineArticles.length - 1) {
      currentEngineIndex++;
      updateEngineUI();
    } else {
      // Loop or stop? Let's just stop or reset
      // To create a cool effect, we can stop at the last one or reset to 0
    }
  }

  const openNewsBtn = e.target.closest('[data-action="open-news"]');
  if (openNewsBtn) {
    e.stopPropagation(); // Avoid triggering nextCardBtn if "Oku" is clicked
    const index = parseInt(openNewsBtn.dataset.index);
    if(window.openNewsModal) window.openNewsModal(index);
  }

  const shareNewsBtn = e.target.closest('[data-action="share-news"]');
  if (shareNewsBtn) {
    e.stopPropagation();
    shareNews(shareNewsBtn.dataset.title);
  }

  const bookmarkBtn = e.target.closest('[data-action="toggle-bookmark"]');
  if (bookmarkBtn) {
    e.stopPropagation();
    const index = parseInt(bookmarkBtn.dataset.index);
    toggleBookmark(index, bookmarkBtn);
  }
});
