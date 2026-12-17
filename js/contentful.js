/* Contentful access + small helpers shared by work.js and project.js.
   The token is Contentful's read-only Delivery token, which is meant to be public. */
const CK = (() => {
  const SPACE_ID = '681a80rj4bc3';
  const ACCESS_TOKEN = 'ozbO6RUbYhdZ7OHBq3ZurPUwXV4ZokLd3hauTwWEeys';
  const ENDPOINT = `https://cdn.contentful.com/spaces/${SPACE_ID}/environments/master/entries`;

  // Role value in Contentful -> label on the project page + icon on cards and list rows.
  // Labels are shown in this order.
  const ROLES = {
    'movement-dir': { label: 'Movement Director', shape: 'triangle', icon: 'images/Vectors-Wrapper_2.svg', width: 15, height: 15 },
    'director': { label: 'Director', shape: 'circle', icon: 'images/Vectors-Wrapper_4.svg', width: 15, height: 11 },
    'choreographer': { label: 'Choreographer', shape: 'rectangle', icon: 'images/Vectors-Wrapper_5.svg', width: 17, height: 17 },
  };

  async function query(params) {
    const search = new URLSearchParams({ access_token: ACCESS_TOKEN, content_type: 'project', include: 1, ...params });
    const response = await fetch(`${ENDPOINT}?${search}`);
    if (!response.ok) throw new Error(`Contentful responded with ${response.status}`);
    const data = await response.json();

    const files = new Map((data.includes?.Asset || []).map((asset) => [asset.sys.id, asset.fields?.file]));
    const file = (link) => files.get(link?.sys?.id);

    // Every field is optional here, so a half-finished entry can never break the page.
    return data.items.map(({ sys, fields = {} }) => ({
      id: sys.id,
      title: (fields.projectTitle || 'Untitled').trim(),
      roles: [].concat(fields.role || []).filter((role) => ROLES[role]),
      year: fields.intYear || '',
      description: fields.description || '',
      vimeo: fields.vimeoLink || '',
      youtube: fields.youTubeLink || '',
      cover: file(fields.featuredImage),
      coverAlt: fields.featuredImageAlt || '',
      images: (fields.projectImages || []).map(file).filter(Boolean),
      videos: (fields.contentfulVideo || []).map(file).filter(Boolean),
    }));
  }

  // Newest first. Only asks for what the work page shows.
  const getProjects = () => query({
    select: 'sys.id,fields.projectTitle,fields.role,fields.featuredImage',
    order: '-sys.createdAt',
    limit: 1000,
  });

  const getProject = async (id) => (await query({ 'sys.id': id }))[0];

  // project.html?p=nike-ft-quen-blackwell-<id>
  // Only the id is used to look the project up, so old links survive a title change.
  function projectUrl({ title, id }) {
    const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return `project.html?p=${slug ? `${slug}-` : ''}${id}`;
  }
  const projectIdFromUrl = () => (new URLSearchParams(location.search).get('p') || '').split('-').pop();

  // el('a', { className: 'x', href: '#' }, child, 'text')
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  const fileUrl = (file) => (file.url.startsWith('//') ? `https:${file.url}` : file.url);

  // <img> that lets the browser pick a size, resized by Contentful.
  function image(file, { widths, sizes, ...props }) {
    const url = fileUrl(file);
    const { width, height } = file.details?.image || {};
    const img = el('img', { ...props, sizes });
    if (width && height) Object.assign(img, { width, height });

    // Contentful can't resize these, so use the original file.
    if (/svg|heic|heif/.test(file.contentType)) {
      img.src = url;
      return img;
    }
    const resized = (w) => `${url}?w=${w}&fm=webp&q=80`;
    const max = Math.min(width || Infinity, widths[widths.length - 1]);
    const usable = [...widths.filter((w) => w < max), max];
    img.srcset = usable.map((w) => `${resized(w)} ${w}w`).join(', ');
    img.src = resized(max);
    return img;
  }

  return { ROLES, getProjects, getProject, projectUrl, projectIdFromUrl, el, fileUrl, image };
})();
