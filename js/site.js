/* Small motion effects shared by all pages (these used to need jQuery + webflow.js). */
(() => {
  // Calls apply(0..1) and eases towards each new target.
  function eased(start, apply) {
    let position = start;
    let target = start;
    let running = false;
    const step = () => {
      position += (target - position) / 2;
      running = Math.abs(target - position) > 0.0005;
      if (!running) position = target;
      apply(position);
      if (running) requestAnimationFrame(step);
    };
    apply(start);
    return (next) => {
      target = Math.min(1, Math.max(0, next));
      if (!running) {
        running = true;
        requestAnimationFrame(step);
      }
    };
  }

  const mix = (from, to, t) => from.map((value, i) => value + (to[i] - value) * t);

  // Line drawing in the sidebar tilts with the mouse: data-tilt="fromX,fromY,fromZ toX,toY,toZ"
  document.querySelectorAll('[data-tilt]').forEach((art) => {
    const [from, to] = art.dataset.tilt.split(' ').map((angles) => angles.split(',').map(Number));
    const tilt = eased(0.5, (t) => {
      const [x, y, z] = mix(from, to, t);
      art.style.transform = `rotateX(${x}deg) rotateY(${y}deg) rotateZ(${z}deg)`;
    });
    addEventListener('mousemove', (event) => tilt(event.clientX / innerWidth), { passive: true });
  });

  // About page background: peach to lilac, following the mouse on desktop and the scroll below that.
  const about = document.querySelector('.about-content');
  if (about) {
    const desktop = matchMedia('(min-width: 992px)');
    const box = about.getBoundingClientRect();
    const start = desktop.matches ? 1 : (innerHeight - box.top) / box.height;
    const colour = eased(Math.min(1, start), (t) => {
      about.style.backgroundColor = `rgb(${mix([249, 190, 154], [194, 184, 248], t).map(Math.round)})`;
    });
    about.addEventListener('mousemove', (event) => {
      const { left, width } = about.getBoundingClientRect();
      if (desktop.matches) colour((event.clientX - left) / width);
    }, { passive: true });
    about.addEventListener('mouseleave', () => desktop.matches && colour(0));
    addEventListener('scroll', () => {
      if (!desktop.matches) colour(scrollY / (document.documentElement.scrollHeight - innerHeight));
    }, { passive: true });
  }
})();
