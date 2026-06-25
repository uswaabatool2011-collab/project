document.addEventListener('DOMContentLoaded', () => {

  // Navbar scroll effect
  const nav = document.querySelector('nav') || document.querySelector('.navbar');
  if (nav) {
    window.addEventListener('scroll', () => {
      nav.style.background = window.scrollY > 50 ? 'rgba(10,12,15,0.98)' : 'rgba(10,12,15,0.95)';
      nav.style.boxShadow  = window.scrollY > 50 ? '0 2px 20px rgba(0,255,136,0.08)' : 'none';
    }, { passive: true });
  }

  // Scroll-in animation
  const animatables = document.querySelectorAll('.feature-card, .stat');
  if (animatables.length) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.style.opacity   = '1';
          entry.target.style.transform = 'translateY(0)';
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    animatables.forEach((el, i) => {
      el.style.opacity    = '0';
      el.style.transform  = 'translateY(24px)';
      el.style.transition = `opacity 0.5s ease ${i * 0.07}s, transform 0.5s ease ${i * 0.07}s`;
      observer.observe(el);
    });
  }

  // Typing animation for subtitle only (NOT h1)
  const subtitle = document.getElementById('hero-subtitle');
  if (subtitle) {
    const message = 'Browser-based virtual machines. No setup. Just hack.';
    subtitle.textContent = '';
    let i = 0;
    const cursor = document.createElement('span');
    cursor.style.cssText = 'display:inline-block;width:9px;height:1em;background:#00ff88;vertical-align:middle;margin-left:2px;animation:blink 1s step-end infinite;';
    subtitle.appendChild(cursor);
    const timer = setInterval(() => {
      subtitle.insertBefore(document.createTextNode(message[i]), cursor);
      i++;
      if (i >= message.length) { clearInterval(timer); setTimeout(() => cursor.remove(), 1500); }
    }, 45);
  }

  // Show logged-in username in navbar
  try {
    const raw      = localStorage.getItem('hl_session');
    const navLogin  = document.getElementById('nav-login');
    const navUser   = document.getElementById('nav-user');
    const navSignup = document.querySelector('.btn-signup');
    if (raw) {
      const { username } = JSON.parse(raw);
      if (navLogin)  navLogin.style.display  = 'none';
      if (navSignup) navSignup.style.display = 'none';
      if (navUser)  { navUser.style.display = 'inline-block'; navUser.textContent = '[ ' + username + ' ]'; }
    }
  } catch(e) { localStorage.removeItem('hl_session'); }

  // CTA buttons
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-action="start"]');
    if (btn) { e.preventDefault(); window.location.href = 'login.html'; }
  });

  // Room cards on index.html only
  document.querySelectorAll('.room-card:not(a)').forEach(card => {
    card.style.cursor = 'pointer';
    card.addEventListener('click', () => window.location.href = 'rooms.html');
  });

});