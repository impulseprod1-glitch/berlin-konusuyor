import { translations, currentLang, setLanguage } from '../utils/i18n.js';
import { globalNews } from './news.js';
import { globalEvents } from './events.js';

export function initSplash() {
  const splash = document.getElementById('splashScreen');
  if (!splash) return;
  // The page is usable as soon as it is parsed; the splash is only a short
  // brand moment and never holds the visitor for more than ~0.8 s.
  const hide = () => splash.classList.add('hidden');
  if (document.readyState === 'complete') setTimeout(hide, 300);
  else {
    window.addEventListener('load', () => setTimeout(hide, 200), { once: true });
    setTimeout(hide, 800);
  }
}

/**
 * One rAF-throttled scroll handler for the whole page: listeners only read
 * scrollY once per frame instead of forcing layout on every scroll event.
 */
const scrollJobs = [];
let scrollQueued = false;
export function onScrollFrame(job) {
  scrollJobs.push(job);
  if (scrollJobs.length > 1) return;
  window.addEventListener('scroll', () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      const y = window.scrollY;
      for (const fn of scrollJobs) fn(y);
    });
  }, { passive: true });
}

export function initScrollProgress() {
  const bar = document.getElementById('scrollProgress');
  if (!bar) return;
  let docHeight = 1;
  const measure = () => { docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight); };
  measure();
  window.addEventListener('resize', measure, { passive: true });
  new ResizeObserver(measure).observe(document.body);
  // transform instead of width: no layout, composited on the GPU.
  onScrollFrame((y) => { bar.style.transform = `scaleX(${Math.min(1, y / docHeight)})`; });
}

export function initTextReveal() {
  const heroLines = document.querySelectorAll('.hero-line');
  heroLines.forEach((line) => {
    // Fail-safe: if i18n updated textContent, we need to handle it
    const text = line.textContent.trim();
    if (!text) return;

    line.innerHTML = '';
    line.style.opacity = '1';
    line.classList.add('visible'); // Force visibility if observer is slow

    const words = text.split(' ');
    words.forEach((word, i) => {
      const span = document.createElement('span');
      span.className = 'word-span';
      span.textContent = word;
      // Staggered animation
      span.style.animationDelay = `${0.2 + (line.classList.contains('hero-line-accent') ? 0.4 : 0) + i * 0.1}s`;
      line.appendChild(span);
      if (i < words.length - 1) {
        line.appendChild(document.createTextNode(' '));
      }
    });
  });

  // Ensure CTA buttons are also visible
  document.querySelectorAll('.hero-cta, .hero-secondary-cta').forEach(btn => {
    btn.classList.add('visible');
  });

  // Force hero glass container visible (reveal-small might not trigger fast enough)
  const heroGlass = document.querySelector('.hero-glass-core');
  if (heroGlass) {
    heroGlass.classList.add('visible');
    heroGlass.style.opacity = '1';
    heroGlass.style.transform = 'translateY(0)';
  }
}
window.initTextReveal = initTextReveal;

export function initNavbar() {
  const navbar = document.getElementById('navbar');
  if(!navbar) return;
  onScrollFrame((y) => navbar.classList.toggle('scrolled', y > 100));
}

export function initMobileMenu() {
  const hamburger = document.getElementById('hamburger');
  const navLinks = document.getElementById('navLinks');
  if (!hamburger || !navLinks) return;

  const toggleMenu = (forceClose = false) => {
    const isOpen = forceClose ? false : !navLinks.classList.contains('open');
    hamburger.classList.toggle('active', isOpen);
    navLinks.classList.toggle('open', isOpen);
    document.body.style.overflow = isOpen ? 'hidden' : '';
  };

  hamburger.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });

  navLinks.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => toggleMenu(true));
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 768 && navLinks.classList.contains('open')) {
      toggleMenu(true);
    }
  });
}

export function initMobileDock() {
  const dock = document.getElementById('mobileDock');
  if (!dock || window.innerWidth > 768) return;

  let lastScroll = 0;
  onScrollFrame((currentScroll) => {
    if (currentScroll <= 0) dock.classList.remove('hidden');
    else if (currentScroll > lastScroll + 4) dock.classList.add('hidden');
    else if (currentScroll < lastScroll - 4) dock.classList.remove('hidden');
    lastScroll = currentScroll;
  });

  // The menu is a U-Bahn line: the train rides to the station of the section you are reading.
  const items = [...dock.querySelectorAll('.dock-item')];
  const moveTrain = (item) => {
    items.forEach((i) => {
      i.classList.toggle('active', i === item);
      if (i === item) i.setAttribute('aria-current', 'location');
      else i.removeAttribute('aria-current');
    });
    const box = item.getBoundingClientRect();
    dock.style.setProperty('--train-x', `${box.left - dock.getBoundingClientRect().left + box.width / 2}px`);
  };

  const sections = items
    .filter((i) => i.dataset.station)
    .map((item) => [item, document.getElementById(item.dataset.station)])
    .filter(([, el]) => el);
  const visible = new Map();
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((e) => visible.set(e.target, e.isIntersecting));
    // The furthest section that reaches the upper half of the screen wins.
    const current = [...sections].reverse().find(([, el]) => visible.get(el));
    if (current) moveTrain(current[0]);
  }, { rootMargin: '0px 0px -55% 0px' });
  sections.forEach(([, el]) => observer.observe(el));

  const reposition = () => moveTrain(dock.querySelector('.dock-item.active') || items[0]);
  requestAnimationFrame(reposition);
  window.addEventListener('resize', reposition, { passive: true });
}

/** Native scrolling: the old smooth-scroll library delayed every scroll by ~1 s. */
export function initLenis() {}

export function initServiceWorker() {
  const hero = document.getElementById('hero');
  if (hero) {
    const h = hero.offsetHeight;
    if (h < 100) {
      hero.style.height = '100vh';
      hero.style.minHeight = '100vh';
      hero.style.display = 'flex';
      console.warn('⚠️ Hero height fail-safe activated');
    }
  }

  // Service worker is now automatically registered by vite-plugin-pwa (injectRegister: 'auto')
}

export function initTheme() {
  const toggle = document.getElementById('themeToggle');
  const body = document.body;
  const icon = toggle?.querySelector('i');

  const savedTheme = localStorage.getItem('bk-theme');
  // Light is the default; dark only for people who chose it.
  const isLight = savedTheme !== 'dark';
  body.classList.toggle('light-theme', isLight);
  if (icon) icon.className = isLight ? 'fas fa-sun' : 'fas fa-moon';

  toggle?.addEventListener('click', () => {
    body.classList.toggle('light-theme');
    const isLight = body.classList.contains('light-theme');
    localStorage.setItem('bk-theme', isLight ? 'light' : 'dark');
    if (icon) icon.className = isLight ? 'fas fa-sun' : 'fas fa-moon';
  });
}

export function initSearch() {
  const toggle = document.getElementById('searchToggle');
  const overlay = document.getElementById('searchOverlay');
  const close = document.getElementById('searchClose');
  const input = document.getElementById('searchInput');
  const resultsList = document.getElementById('searchResultsList');

  if (!toggle || !overlay || !close || !input) return;

  function openSearch() {
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
    setTimeout(() => input.focus(), 100);
  }

  function closeSearch() {
    overlay.classList.remove('active');
    document.body.style.overflow = '';
    input.value = '';
    resultsList.innerHTML = '';
  }

  toggle.addEventListener('click', openSearch);
  close.addEventListener('click', closeSearch);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeSearch();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      openSearch();
    }
    if (e.key === 'Escape' && overlay.classList.contains('active')) {
      closeSearch();
    }
  });

  input.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase().trim();
    if (query.length < 2) {
      resultsList.innerHTML = '';
      return;
    }

    const newsResults = (globalNews || []).filter(n =>
      (n.title && n.title.toLowerCase().includes(query)) ||
      (n.summary_tr && n.summary_tr.toLowerCase().includes(query))
    );

    const eventResults = (globalEvents || []).filter(ev =>
      (ev.title && ev.title.toLowerCase().includes(query)) ||
      (ev.description && ev.description.toLowerCase().includes(query))
    );

    renderSearchResults(newsResults, eventResults);
  });

  function renderSearchResults(news, events) {
    if (news.length === 0 && events.length === 0) {
      resultsList.innerHTML = '<div class="search-no-results">Sonuç bulunamadı...</div>';
      return;
    }

    let html = '';

    if (news.length > 0) {
      html += `<div class="search-category-title">Haberler (${news.length})</div>`;
      news.slice(0, 6).forEach(n => {
        html += `
          <div class="search-result-item" onclick="openNewsModal(${globalNews.indexOf(n)})">
            <i class="fas fa-newspaper"></i>
            <div>
              <div class="search-result-title">${n.title}</div>
              <div class="search-result-meta">${n.source}</div>
            </div>
          </div>
        `;
      });
    }

    if (events.length > 0) {
      html += `<div class="search-category-title">Etkinlikler (${events.length})</div>`;
      events.slice(0, 4).forEach(ev => {
        html += `
          <div class="search-result-item">
            <i class="fas fa-calendar-alt"></i>
            <div>
              <div class="search-result-title">${ev.title}</div>
              <div class="search-result-meta">${ev.date || 'Yakında'} • ${ev.venue || 'Berlin'}</div>
            </div>
          </div>
        `;
      });
    }

    resultsList.innerHTML = html;
  }
}

export function initLangSwitcher() {
  const buttons = document.querySelectorAll('.lang-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setLanguage(btn.dataset.lang);
    });
  });
  const select = document.getElementById('langSelect');
  select?.addEventListener('change', () => setLanguage(select.value));

  // ?lang= (used by the hreflang links) wins over the stored choice.
  const fromUrl = new URLSearchParams(location.search).get('lang');
  const saved = localStorage.getItem('bk-lang');
  const lang = [fromUrl, saved].find((l) => l && translations[l]) || 'tr';
  setLanguage(lang);
}
