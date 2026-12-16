/* Project page: loads the one project named in the URL and fills in project.html. */
(() => {
  const { ROLES, el } = CK;
  const $ = (selector) => document.querySelector(selector);

  // Coming from the work page, go back in history so its filter and scroll position are restored.
  // Anyone arriving from a shared link just follows the normal link to work.html.
  document.querySelectorAll('[data-back]').forEach((link) => link.addEventListener('click', (event) => {
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey;
    const cameFromWork = document.referrer.split(/[?#]/)[0] === link.href || document.referrer === link.href.replace(/\.html$/, '');
    if (cameFromWork && history.length > 1 && !newTab) {
      event.preventDefault();
      history.back();
    }
  }));

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function embed(className, src, title) {
    return el('div', { className }, el('iframe', {
      src,
      title,
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share',
      referrerPolicy: 'strict-origin-when-cross-origin',
    }));
  }

  function youtubeEmbed({ youtube, title }) {
    const id = youtube.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([\w-]{11})/)?.[1];
    return id && embed('youtube-embed', `https://www.youtube.com/embed/${id}`, title);
  }

  function vimeoEmbed({ vimeo, title }) {
    // Unlisted videos carry an extra code: vimeo.com/<id>/<code> or ?h=<code>
    const [, id, pathCode] = vimeo.match(/vimeo\.com\/(?:.*\/)?(\d+)(?:\/(\w+))?/) || [];
    if (!id) return null;
    const code = pathCode || vimeo.match(/[?&]h=(\w+)/)?.[1];
    return embed('vimeo-embed', `https://player.vimeo.com/video/${id}?title=0&byline=0${code ? `&h=${code}` : ''}`, title);
  }

  const uploadedVideo = (file) => el('video', {
    className: 'project-video',
    src: `${CK.fileUrl(file)}#t=0.1`, // shows the first frame instead of a black box
    controls: true,
    playsInline: true,
    preload: 'metadata',
  });

  // The gallery field accepts any file, so a video uploaded there plays as a video.
  const galleryItem = (project) => (file, index) => {
    if (file.contentType.startsWith('video/')) return uploadedVideo(file);
    const img = CK.image(file, {
      className: 'work-image',
      alt: `${project.title}, image ${index + 1}`,
      loading: index === 0 ? 'eager' : 'lazy',
      widths: [600, 1000, 1500, 2000],
      sizes: '(max-width: 479px) 93vw, (max-width: 991px) 60vw, (max-width: 1440px) 70vw, 1000px',
    });
    // Formats the browser can't show (e.g. HEIC outside Safari) are left out instead of showing a broken image.
    img.addEventListener('error', () => img.remove());
    return img;
  };

  /* ---------- Tiled gallery for wide screens ---------- */

  const TILE_ABOVE = 3; // galleries with more items than this are tiled
  const ROW_SHAPE = 1.7; // the width-to-height a row aims for: lower makes rows taller, higher makes them shorter

  // Every way to split n images into side-by-side columns of one image or two stacked: 3 -> [1,1,1] [1,2] [2,1]
  const columnSplits = (n) => (n === 0 ? [[]] : [1, 2].filter((size) => size <= n)
    .flatMap((size) => columnSplits(n - size).map((rest) => [size, ...rest])));
  const SPLITS = [1, 2, 3, 4].flatMap(columnSplits).filter((split) => split.length > 1 || split[0] === 1);

  // Picks the rows that best fit the image shapes. Nothing is cropped and the order from Contentful is kept.
  function planRows(shapes) {
    const memo = new Map();
    const plan = (start, previous) => {
      if (start === shapes.length) return { cost: 0, rows: [] };
      const key = `${start}|${previous}`;
      if (memo.has(key)) return memo.get(key);
      let best = { cost: Infinity };
      SPLITS.forEach((split) => {
        let next = start;
        const columns = split.map((size) => shapes.slice(next, next += size));
        if (next > shapes.length) return;
        const widths = columns.map((column) => 1 / column.reduce((sum, shape) => sum + 1 / shape, 0));
        const total = widths.reduce((a, b) => a + b);
        let cost = Math.log(total / ROW_SHAPE) ** 2 * 2;
        if (split.length === 1 && start > 0) cost += 0.3; // a full-width image is best kept for the opener
        if (split.every((size) => size === 1) && split.length > 1) cost += 0.1; // prefer uneven rows
        if (String(split) === previous) cost += 0.25; // and don't repeat the same row twice in a row
        if (Math.min(...widths) / total < 0.22) cost += 0.5; // no tiny images
        const rest = plan(next, String(split));
        if (cost + rest.cost < best.cost) best = { cost: cost + rest.cost, rows: [split, ...rest.rows] };
      });
      memo.set(key, best);
      return best;
    };
    return plan(0, '').rows;
  }

  // Contentful gives the size of images but not of videos, so ask the video file itself (for 2 seconds at most).
  function sizeKnown(item) {
    if (item.tagName !== 'VIDEO') return Promise.resolve();
    const size = new Promise((resolve) => {
      item.addEventListener('error', resolve, { once: true });
      item.addEventListener('loadedmetadata', () => {
        if (item.videoWidth) Object.assign(item, { width: item.videoWidth, height: item.videoHeight });
        resolve();
      }, { once: true });
    });
    return Promise.race([size, wait(2000)]);
  }

  async function buildGallery(items) {
    const column = () => el('div', { className: 'gallery' }, ...items);
    if (items.length <= TILE_ABOVE) return column();
    // Narrow screens show one column anyway, so they don't wait for video sizes.
    if (matchMedia('(min-width: 992px)').matches) await Promise.all(items.map(sizeKnown));
    // Without every size the rows can't be worked out, so fall back to one column.
    return items.every((item) => item.hasAttribute('height')) ? tileGallery(items) : column();
  }

  function tileGallery(images) {
    const shapes = images.map((img) => img.getAttribute('width') / img.getAttribute('height'));
    let next = 0;
    const rows = planRows(shapes).map((split) => {
      const columns = split.map((size) => {
        const start = next;
        next += size;
        // Column height = width * slope + the gaps between its images
        return { items: images.slice(start, next), gaps: size - 1, slope: shapes.slice(start, next).reduce((sum, shape) => sum + 1 / shape, 0) };
      });
      // Column widths that make every column in the row end at the same height
      const widths = columns.reduce((sum, { slope }) => sum + 1 / slope, 0);
      const gaps = columns.reduce((sum, column) => sum + column.gaps / column.slope, 0) - (columns.length - 1);
      return el('div', { className: 'tile-row' }, ...columns.map(({ items, gaps: own, slope }) => {
        const share = 1 / slope / widths;
        items.filter((item) => item.tagName === 'IMG').forEach((img) => { img.sizes = `(max-width: 479px) 93vw, (max-width: 991px) 60vw, ${Math.ceil(share * 78)}vw`; });
        const column = el('div', { className: 'tile-column' }, ...items);
        column.style.setProperty('--share', share);
        column.style.setProperty('--nudge', share * gaps - own / slope);
        return column;
      }));
    });
    const gallery = el('div', { className: 'gallery tiled' }, ...rows);
    // If an image can't be shown, tile again without it so it doesn't leave a hole.
    images.forEach((item) => item.addEventListener('error', () => {
      if (gallery.isConnected) gallery.replaceWith(tileGallery(images.filter((other) => other !== item)));
    }, { once: true }));
    return gallery;
  }

  /* ---------- Opening animation: top to bottom, each item once it has loaded and is on screen ---------- */

  const STAGGER = 40; // ms between one item and the next
  const MAX_WAIT = 600; // a slow item doesn't hold up the ones below it for longer than this

  const show = (item) => item.classList.add('shown');

  function loaded(item) {
    if (item.tagName === 'VIDEO' || item.complete) return Promise.resolve();
    return new Promise((resolve) => {
      item.addEventListener('load', resolve, { once: true });
      item.addEventListener('error', resolve, { once: true });
    });
  }

  function revealInOrder(items) {
    let queue = wait(STAGGER); // the title goes first
    const observer = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
        observer.unobserve(target);
        const ready = loaded(target.querySelector('iframe') || target).then(() => true);
        queue = queue.then(async () => {
          if (await Promise.race([ready, wait(MAX_WAIT)])) {
            show(target);
            await wait(STAGGER);
          } else {
            ready.then(() => show(target));
          }
        });
      });
    });
    items.forEach((item) => {
      item.classList.add('reveal');
      observer.observe(item);
    });
  }

  async function render(project) {
    document.title = `${project.title} /// CHARISSA KROEGER`;
    $('#project-title').textContent = project.title;
    $('#project-role').textContent = Object.keys(ROLES)
      .filter((role) => project.roles.includes(role))
      .map((role) => ROLES[role].label)
      .join(', ');
    $('#project-year').textContent = project.year;
    $('#project-description').textContent = project.description;

    const videos = [
      project.vimeo && vimeoEmbed(project),
      project.youtube && youtubeEmbed(project),
      ...project.videos.map(uploadedVideo),
    ].filter(Boolean);
    const images = project.images.map(galleryItem(project));

    const media = $('#project-media');
    if (videos.length) media.append(el('div', { className: 'video-wrapper' }, ...videos));
    ['#project-title', '#project-role', '#project-year', '#project-description'].forEach((id) => show($(id)));
    if (images.length) media.append(await buildGallery(images));
    revealInOrder([...videos, ...images]);
  }

  const showMessage = (text) => $('#project-media').append(el('p', { className: 'load-message', textContent: text }));

  async function start() {
    const id = CK.projectIdFromUrl();
    if (!id) return location.replace('work.html');
    try {
      const project = await CK.getProject(id);
      if (project) await render(project);
      else showMessage('This project could not be found.');
    } catch (error) {
      console.error('Could not load project:', error);
      showMessage('This project could not be loaded. Please refresh the page.');
    }
  }

  start();
})();
