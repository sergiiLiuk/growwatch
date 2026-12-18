(() => {
  const bar = document.querySelector('.sticky');
  const hero = document.querySelector('#hero-cta');
  const final = document.querySelector('#final-cta');
  if (!bar || !hero || !('IntersectionObserver' in window)) return;
  let finalVisible = false;
  const update = () => { bar.hidden = finalVisible || hero.getBoundingClientRect().bottom >= 0; };
  if (final) new IntersectionObserver(([e]) => { finalVisible = e.isIntersecting; update(); }).observe(final);
  addEventListener('scroll', update, { passive: true });
  update();
})();
