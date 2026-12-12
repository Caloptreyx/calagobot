// Adapted from Caloptreyx/Website's SiteNav.astro.
(() => {
  const key = 'caloptreyx-appearance';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const controls = document.querySelectorAll('[data-theme-choice]');
  let choice = 'system';
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'dark' || saved === 'light') choice = saved;
  } catch {}

  function applyTheme() {
    document.documentElement.classList.toggle('dark', choice === 'dark' || (choice === 'system' && system.matches));
    for (const control of controls) control.value = choice;
  }
  applyTheme();
  system.addEventListener('change', applyTheme);
  for (const control of controls) {
    control.addEventListener('change', () => {
      choice = control.value;
      applyTheme();
      try { localStorage.setItem(key, choice); } catch {}
    });
  }

  const button = document.querySelector('[data-site-menu]');
  const menu = document.getElementById('dh-mobile-menu');
  const scrim = document.getElementById('dh-menu-scrim');
  function setMenu(open) {
    button.setAttribute('aria-expanded', String(open));
    for (const element of [menu, scrim]) {
      element.classList.toggle('is-open', open);
      element.setAttribute('aria-hidden', String(!open));
      element.inert = !open;
    }
  }
  button.addEventListener('click', () => setMenu(menu.inert));
  scrim.addEventListener('click', () => setMenu(false));
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.inert) {
      setMenu(false);
      button.focus();
    }
  });
  document.addEventListener('focusin', (event) => {
    if (!menu.inert && !menu.contains(event.target) && event.target !== button) setMenu(false);
  });
  matchMedia('(max-width: 840px)').addEventListener('change', () => setMenu(false));

  const nav = document.querySelector('[data-site-nav]');
  const hero = document.querySelector('.dh-hero');
  if (nav && hero && document.body.dataset.overlayHeader === 'true') {
    const syncNav = () => {
      const solid = hero.getBoundingClientRect().bottom <= nav.offsetHeight;
      nav.classList.toggle('is-solid', solid);
      nav.classList.toggle('is-overlay', !solid);
      nav.classList.toggle('is-scrolled', !solid && scrollY > 4);
    };
    syncNav();
    addEventListener('scroll', syncNav, { passive: true });
    addEventListener('resize', syncNav, { passive: true });
  }

  function parseGateway(raw) {
    if (!raw) return null;
    try {
      const url = new URL(raw.trim());
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (!url.hostname || url.username || url.password) return null;
      const pathname = url.pathname.replace(/\/+$/, '');
      return `${url.origin}${pathname === '/' ? '' : pathname}`;
    } catch {
      return null;
    }
  }

  const gwKey = 'calagobot-gateway';
  const params = new URLSearchParams(location.search);
  const paramGateway = params.get('gateway');
  let activeGateway = null;
  if (paramGateway === '' || paramGateway === 'clear') {
    try { localStorage.removeItem(gwKey); } catch {}
  } else {
    activeGateway = parseGateway(paramGateway);
    if (activeGateway) {
      try { localStorage.setItem(gwKey, activeGateway); } catch {}
    } else {
      try { activeGateway = parseGateway(localStorage.getItem(gwKey)); } catch {}
    }
  }

  const bar = document.querySelector('[data-gateway-bar]');
  const label = document.querySelector('[data-gateway-label]');
  const reset = document.querySelector('[data-gateway-reset]');
  if (reset) {
    reset.addEventListener('click', () => {
      try { localStorage.removeItem(gwKey); } catch {}
      location.assign(location.pathname + location.hash);
    });
  }

  function formatUptime(sec) {
    if (typeof sec !== 'number' || !Number.isFinite(sec)) return '—';
    const s = Math.max(0, Math.floor(sec));
    const days = Math.floor(s / 86400);
    const hours = Math.floor(s / 3600) % 24;
    const minutes = Math.floor(s / 60) % 60;
    return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m ${s % 60}s`;
  }

  function setStat(name, text, unavailable) {
    const el = document.querySelector(`[data-stat="${name}"]`);
    if (!el) return;
    el.textContent = text;
    if (unavailable) el.setAttribute('aria-label', 'Unavailable');
    else el.removeAttribute('aria-label');
  }

  if (activeGateway) {
    if (bar) bar.hidden = false;
    if (label) label.textContent = activeGateway;
    for (const link of document.querySelectorAll('[data-gateway-path]')) {
      link.setAttribute('href', activeGateway + link.dataset.gatewayPath);
    }
    for (const node of document.querySelectorAll('[data-gateway-code]')) {
      node.textContent = activeGateway + node.dataset.gatewayCode;
    }
    if (document.querySelector('[data-stat]')) {
      setStat('ready', 'Checking…', false);
      setStat('guilds', '—', true);
      setStat('latencyMs', '—', true);
      setStat('uptimeSec', '—', true);
      fetch(`${activeGateway}/status.json`, { mode: 'cors', cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data) => {
          setStat('ready', data.ready === null ? 'Unknown' : data.ready ? 'Online' : 'Not ready', false);
          setStat('guilds', typeof data.guilds === 'number' ? data.guilds.toLocaleString('en-US') : '—', typeof data.guilds !== 'number');
          if (typeof data.commands === 'number') setStat('commands', data.commands.toLocaleString('en-US'), false);
          setStat('latencyMs', typeof data.latencyMs === 'number' ? `${Math.round(data.latencyMs)} ms` : '—', typeof data.latencyMs !== 'number');
          setStat('uptimeSec', formatUptime(data.uptimeSec), typeof data.uptimeSec !== 'number');
        })
        .catch(() => {
          setStat('ready', 'Unreachable', true);
          setStat('guilds', '—', true);
          setStat('latencyMs', '—', true);
          setStat('uptimeSec', '—', true);
        });
    }
  }
})();
