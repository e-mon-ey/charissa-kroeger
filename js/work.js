/* Work page: builds the card grid and the list from Contentful, plus the filter and display controls. */
(() => {
  const { ROLES, el } = CK;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const grid = $('#work-grid');
  const list = $('#work-list');
  const gridView = $('.work-view.grid');
  const listView = $('.work-view.list');

  // Kept in the history entry, so Back and refresh return to the same view, filter and scroll position.
  const state = { view: 'media', filter: 'all', gridScroll: 0, listScroll: 0, ...history.state };
  const saveState = () => history.replaceState(state, '');

  /* ---------- Building ---------- */

  const roleIcon = (role, props) => {
    const { icon, width, height } = ROLES[role];
    return el('img', { src: icon, width, height, alt: '', ...props });
  };

  function createCard(project, index) {
    const cover = CK.image(project.cover, {
      className: 'work-thumb',
      alt: project.coverAlt,
      loading: index < 8 ? 'eager' : 'lazy',
      widths: [400, 600, 800, 1200],
      sizes: '(max-width: 479px) 85vw, (max-width: 767px) 52vw, (max-width: 991px) 28vw, (max-width: 1439px) 22vw, 17vw',
    });

    const icons = project.roles.map((role) => roleIcon(role, { className: ROLES[role].shape }));
    return el('a', { className: 'work-grid-item', href: CK.projectUrl(project) },
      cover,
      el('h5', { className: 'project-title', textContent: project.title }),
      el('div', { className: 'card-icon' }, el('div', { className: 'key-icon-wrapper card' }, ...icons)));
  }

  function createRow(project) {
    const icons = project.roles.map((role) => el('div', { className: ROLES[role].shape }, roleIcon(role)));
    return el('a', { className: 'list-item-wrapper w-inline-block', href: CK.projectUrl(project) },
      el('div', { className: 'key-icon-wrapper' }, ...icons),
      el('div', { className: 'h8', textContent: project.title }));
  }

  /* ---------- Card layout: left to right, top to bottom, every card keeps its own height ---------- */

  // Each card goes in the leftmost column that is (nearly) the shortest.
  const TOLERANCE = 40;

  function layoutGrid() {
    if (!grid.offsetWidth) return; // hidden, so nothing can be measured
    const style = getComputedStyle(grid);
    const columns = Math.round(Number(style.getPropertyValue('--columns')));
    const gap = parseFloat(style.columnGap) || 0;
    // Without a column count (e.g. an outdated stylesheet) leave the cards in plain rows.
    if (!(columns >= 1)) {
      grid.classList.remove('masonry');
      grid.style.height = '';
      return;
    }
    grid.classList.add('masonry');
    const cards = [...grid.children].filter((card) => !card.hidden);
    const cardHeights = cards.map((card) => card.offsetHeight);
    const columnHeights = Array(columns).fill(0);

    cards.forEach((card, i) => {
      const shortest = Math.min(...columnHeights);
      const column = columnHeights.findIndex((height) => height <= shortest + TOLERANCE);
      card.style.left = `calc((100% + ${gap}px) / ${columns} * ${column})`;
      card.style.top = `${columnHeights[column]}px`;
      columnHeights[column] += cardHeights[i] + gap;
    });
    grid.style.height = `${Math.max(...columnHeights)}px`;
  }

  /* ---------- Filter + display mode ---------- */

  let projects = [];

  function applyFilter() {
    const visible = ({ roles }) => state.filter === 'all' || roles.includes(state.filter);
    projects.forEach((project) => {
      if (project.card) project.card.hidden = !visible(project);
      project.row.hidden = !visible(project);
    });
    layoutGrid();
  }

  // Phones scroll the page itself; wider screens scroll the grid or the list.
  const phone = matchMedia('(max-width: 479px)');
  const scroller = () => {
    if (phone.matches) return document.scrollingElement;
    return state.view === 'list' ? listView : gridView;
  };
  const scrollKey = () => (state.view === 'list' ? 'listScroll' : 'gridScroll');

  // Keeps the menu bar clear of the scrollbar, on systems where scrollbars take up space.
  function fitMenuBar() {
    const view = state.view === 'list' ? listView : gridView;
    $('.tab-menu').style.setProperty('--scrollbar', `${view.offsetWidth - view.clientWidth}px`);
  }

  function applyView() {
    listView.classList.toggle('hide', state.view !== 'list');
    gridView.classList.toggle('behind', state.view === 'list');
    layoutGrid(); // the filter may have changed while the grid was hidden
    scroller().scrollTop = state[scrollKey()];
    fitMenuBar();
  }

  const filterButtons = $$('[data-filter]');

  function highlightFilter() {
    filterButtons.forEach((button) => {
      const active = state.filter !== 'all' && button.dataset.filter === state.filter;
      button.classList.toggle('active', active);
      (button.querySelector('a') || button).setAttribute('aria-pressed', active);
    });
    $('#filter-panel').classList.toggle('has-filter', state.filter !== 'all');
    dockFilter();
  }

  // Works out how far the chosen filter slides to sit beside the "Filter" button once the menu closes.
  function dockFilter() {
    const panel = $('#filter-panel');
    const chosen = panel.querySelector('.active');
    if (!chosen) return;
    const link = $('.tab-link.filter');
    const x = link.offsetLeft - (panel.offsetLeft + chosen.offsetLeft + chosen.offsetWidth);
    const y = link.offsetTop + link.offsetHeight / 2 - (panel.offsetTop + panel.clientTop + chosen.offsetTop + chosen.offsetHeight / 2);
    chosen.style.setProperty('--dock', `${x}px ${y}px`);
  }

  filterButtons.forEach((button) => {
    (button.querySelector('a') || button).setAttribute('role', 'button');
    button.addEventListener('click', (event) => {
      event.preventDefault();
      // Clicking the chosen filter again removes it.
      state.filter = button.classList.contains('active') ? 'all' : button.dataset.filter;
      saveState();
      highlightFilter();
      applyFilter();
    });
  });

  $$('[data-view]').forEach((button) => button.addEventListener('click', (event) => {
    event.preventDefault();
    state.view = button.dataset.view;
    saveState();
    applyView();
    openMenu();
  }));

  /* ---------- "Display mode" / "Filter" menus (the animation is in the CSS) ---------- */

  const menus = $$('.menu');
  const menuButton = (menu) => menu.querySelector('.tab-link');

  // Opens one menu and closes the other; with no argument, closes both.
  function openMenu(menu) {
    menus.forEach((other) => {
      const open = other === menu;
      // A closed panel can't hold keyboard focus, so hand it back to the button.
      if (!open && other.querySelector('.menu-panel').contains(document.activeElement)) {
        menuButton(other).focus({ preventScroll: true });
      }
      other.classList.toggle('open', open);
      menuButton(other).classList.toggle('w--current', open);
      menuButton(other).setAttribute('aria-expanded', open);
    });
  }

  menus.forEach((menu) => menuButton(menu).addEventListener('click', (event) => {
    event.preventDefault();
    openMenu(menu.classList.contains('open') ? null : menu);
  }));

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.menu')) openMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') openMenu();
  });

  /* ---------- Start ---------- */

  let scrollTimer;
  function rememberScroll() {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      state[scrollKey()] = scroller().scrollTop;
      saveState();
    }, 100);
  }

  async function start() {
    applyView();
    highlightFilter();
    new ResizeObserver(dockFilter).observe($('#filter-panel'));
    try {
      projects = await CK.getProjects();
    } catch (error) {
      console.error('Could not load projects:', error);
      gridView.append(el('p', { className: 'load-message', textContent: 'The work could not be loaded. Please refresh the page.' }));
      return;
    }

    projects.forEach((project, index) => {
      if (project.cover) grid.append(project.card = createCard(project, index));
      list.append(project.row = createRow(project));
    });
    applyFilter();
    applyView();

    // Lay out again whenever anything changes size: the window, or a card whose image or font arrived late.
    let frame;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        layoutGrid();
        fitMenuBar();
      });
    });
    [gridView, listView, ...grid.children].forEach((element) => observer.observe(element));
    [window, gridView, listView].forEach((target) => target.addEventListener('scroll', rememberScroll, { passive: true }));
  }

  start();
})();
