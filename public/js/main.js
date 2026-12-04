(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // sticky nav shadow + back-to-top
  const nav = document.getElementById('nav');
  const top = document.querySelector('.to-top');
  const onScroll = () => {
    const y = scrollY;
    nav && nav.classList.toggle('scrolled', y > 10);
    top && top.classList.toggle('show', y > 700);
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  top && top.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

  // mobile sidebar menu
  const burger = document.querySelector('.burger');
  const menu = document.getElementById('menu');
  const overlay = document.querySelector('.menu-overlay');
  const setMenu = (open) => {
    if (!menu) return;
    menu.classList.toggle('open', open);
    burger && burger.classList.toggle('open', open);
    burger && burger.setAttribute('aria-expanded', open);
    document.body.classList.toggle('menu-lock', open);
    if (overlay) {
      if (open) { overlay.hidden = false; requestAnimationFrame(() => overlay.classList.add('show')); }
      else { overlay.classList.toggle('show', false); setTimeout(() => { if (!menu.classList.contains('open')) overlay.hidden = true; }, 350); }
    }
  };
  burger && burger.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  overlay && overlay.addEventListener('click', () => setMenu(false));
  const closeBtn = document.querySelector('.menu__close');
  closeBtn && closeBtn.addEventListener('click', () => setMenu(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  matchMedia('(min-width: 981px)').addEventListener('change', (e) => e.matches && setMenu(false));
  menu && menu.addEventListener('click', (e) => { if (e.target.closest('a[href]')) setMenu(false); });
  // accordion: one submenu open at a time
  $$('.sub-toggle').forEach((b) => b.addEventListener('click', () => {
    const li = b.parentElement;
    const open = !li.classList.contains('open');
    $$('.menu .has-sub.open').forEach((o) => {
      if (o === li) return;
      o.classList.toggle('open', false);
      o.querySelector('.sub-toggle').setAttribute('aria-expanded', 'false');
    });
    li.classList.toggle('open', open);
    b.setAttribute('aria-expanded', open);
  }));

  // 3D tilt + glare
  if (fine && !reduce) {
    $$('[data-tilt]').forEach((el) => {
      const max = el.classList.contains('cta__box') ? 4 : 10;
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.classList.add('is-tilting');
        el.style.setProperty('--ry', ((x - .5) * max * 2).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((.5 - y) * max * 2).toFixed(2) + 'deg');
        el.style.setProperty('--gx', x * 100 + '%');
        el.style.setProperty('--gy', y * 100 + '%');
      });
      el.addEventListener('pointerleave', () => {
        el.classList.remove('is-tilting');
        el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg');
      });
    });
    // hero scene parallax
    const stage = document.querySelector('[data-parallax]');
    const hero = document.querySelector('.hero');
    if (stage && hero) {
      hero.addEventListener('pointermove', (e) => {
        const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5;
        stage.style.transform = `rotateX(${-8 - y * 14}deg) rotateY(${x * 24}deg)`;
      });
      hero.addEventListener('pointerleave', () => (stage.style.transform = ''));
    }
  }

  // scroll reveal (staggered)
  const io = 'IntersectionObserver' in window && !reduce ? new IntersectionObserver((ents) => {
    ents.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      const sibs = [...el.parentElement.children].filter((c) => c.classList.contains('reveal'));
      el.style.transitionDelay = Math.min(sibs.indexOf(el), 6) * 70 + 'ms';
      el.classList.add('in');
      io.unobserve(el);
      setTimeout(() => (el.style.transitionDelay = ''), 1200);
    });
  }, { threshold: .12, rootMargin: '0px 0px -40px 0px' }) : null;
  $$('.reveal').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));

  // starfields
  $$('.stars-canvas').forEach((cv) => {
    const ctx = cv.getContext('2d');
    let w, h, stars;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const size = () => {
      w = cv.offsetWidth; h = cv.offsetHeight;
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: Math.round(w * h / 5000) }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.random() * .8 + .2, t: Math.random() * 6.28 }));
    };
    size(); addEventListener('resize', size);
    let mx = 0, my = 0;
    addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
    let visible = true;
    new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(cv);
    const draw = (t) => {
      if (visible) {
        ctx.clearRect(0, 0, w, h);
        for (const s of stars) {
          const a = .35 + Math.sin(t / 900 + s.t) * .35 * s.z;
          ctx.fillStyle = s.z > .85 ? `rgba(243,215,127,${a})` : `rgba(255,255,255,${a})`;
          ctx.beginPath();
          ctx.arc(s.x + mx * 30 * s.z, s.y + my * 20 * s.z, s.z * 1.5, 0, 6.28);
          ctx.fill();
        }
      }
      if (!reduce) requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  });

  // carousels
  $$('[data-slide]').forEach((b) => b.addEventListener('click', () => {
    const t = document.getElementById(b.dataset.slide);
    t && t.scrollBy({ left: t.clientWidth * .8 * Number(b.dataset.dir), behavior: 'smooth' });
  }));

  // steppers
  $$('.stepper').forEach((st) => {
    const inp = st.querySelector('input');
    st.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
      inp.value = Math.max(1, Math.min(60, (Number(inp.value) || 1) + Number(b.dataset.step)));
    }));
  });

  // filters: auto-submit + range output
  const ff = document.getElementById('filterForm');
  if (ff) {
    $$('[data-auto]', ff).forEach((el) => el.addEventListener('change', () => ff.requestSubmit()));
    const rng = ff.querySelector('[data-range]');
    if (rng) {
      const out = rng.nextElementSibling;
      rng.addEventListener('input', () => (out.textContent = 'CA$' + Number(rng.value).toLocaleString('en-CA')));
      rng.addEventListener('change', () => ff.requestSubmit());
    }
    // drop empty params for clean URLs
    ff.addEventListener('submit', () => $$('input, select', ff).forEach((el) => {
      if ((!el.value || (el.name === 'max' && el.value === el.max)) && el.type !== 'radio') el.disabled = true;
      if (el.type === 'radio' && el.checked && !el.value) $$(`[name="${el.name}"]`, ff).forEach((r) => (r.disabled = true));
    }));
  }

  // count-up stats
  $$('[data-count]').forEach((el) => {
    const raw = el.dataset.count; const m = raw.match(/^(\d+)(.*)$/);
    if (!m || reduce) return;
    const n = Number(m[1]); const suf = m[2];
    const ob = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; ob.disconnect();
      const t0 = performance.now();
      const step = (t) => { const p = Math.min(1, (t - t0) / 1400); el.textContent = Math.round(n * (1 - Math.pow(1 - p, 3))) + suf; if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    ob.observe(el);
  });
})();
