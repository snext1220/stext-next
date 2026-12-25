import { useEffect, useState } from 'react';

/** 引数のない画面（メニュー項目） */
export const SIMPLE_PAGES = [
  'records',
  'convert',
  'merge',
  'music',
  'materials',
  'recruit',
  'links',
  'gallery',
  'staff',
] as const;
export type SimplePage = (typeof SIMPLE_PAGES)[number];

export type Route =
  | { name: 'library'; quest?: boolean; search?: string }
  | { name: 'create'; id: string }
  | { name: 'play'; id: string }
  | { name: SimplePage }
  | { name: 'about'; section?: string }
  | { name: 'post'; section?: string };

export const SITE_TITLE = 'ソーサリアン NText';

const PAGE_TITLES: Partial<Record<Route['name'], string>> = {
  library: '書庫',
  records: '冒険の記録',
  convert: '変換所',
  merge: '分冊シナリオ分割・統合所',
  music: '音楽室',
  materials: '制作者向けの素材',
  recruit: '募集中の企画',
  links: '歴史展示室',
  gallery: '画廊',
  staff: '作り手たち',
  about: 'ソーサリアン NTextとは？',
  post: '制作工房',
};

export function documentTitle(route: Route, scenarioTitle?: string): string {
  if (route.name === 'create' || route.name === 'play') {
    return scenarioTitle ? `${scenarioTitle} | ${SITE_TITLE}` : SITE_TITLE;
  }
  const pageTitle = PAGE_TITLES[route.name];
  return pageTitle ? `${pageTitle} | ${SITE_TITLE}` : SITE_TITLE;
}

/** 以前は案内・投稿の章だったもの（#/about/staff など）。今は別の画面 */
const MOVED = new Map<string, Route>([
  ['about/stext', { name: 'about' }],
  ['about/staff', { name: 'staff' }],
  ['about/gallery', { name: 'gallery' }],
  ['about/links', { name: 'links' }],
  ['post/recruit', { name: 'recruit' }],
  ['post/materials', { name: 'materials' }],
]);

const isSimple = (name: string | undefined): name is SimplePage =>
  (SIMPLE_PAGES as readonly (string | undefined)[]).includes(name);

/** 以前の URL なら、移った先の画面 */
function movedRoute(hash: string): Route | undefined {
  const [, name, id] = hash.replace(/^#/, '').split('?')[0]!.split('/');
  return MOVED.get(`${name}/${id ? decodeURIComponent(id) : ''}`);
}

/** #/play/scepter のようなハッシュを読む */
export function parseRoute(hash: string): Route {
  const moved = movedRoute(hash);
  if (moved) return moved;
  const fragment = hash.replace(/^#/, '');
  const queryIndex = fragment.indexOf('?');
  const path = queryIndex < 0 ? fragment : fragment.slice(0, queryIndex);
  const search = queryIndex < 0 ? undefined : fragment.slice(queryIndex);
  const [, name, id] = path.split('/');
  if ((name === 'play' || name === 'create') && id) return { name, id: decodeURIComponent(id) };
  if (isSimple(name)) return { name };
  if (name === 'about' || name === 'post')
    return id ? { name, section: decodeURIComponent(id) } : { name };
  // #/library/quest は、アンケートのあるシナリオだけを並べた書庫
  if (name === 'library') {
    if (id === 'quest' && search === undefined) return { name, quest: true };
    if ((id === undefined || id === 'quest') && search !== undefined) return { name, search };
    if (id === undefined) return { name };
  }
  return { name: 'library' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'play':
    case 'create':
      return `#/${route.name}/${encodeURIComponent(route.id)}`;
    case 'about':
    case 'post':
      return route.section
        ? `#/${route.name}/${encodeURIComponent(route.section)}`
        : `#/${route.name}`;
    case 'library':
      if (route.search !== undefined) return `#/library${route.search}`;
      return route.quest ? '#/library/quest' : '#/library';
    default:
      return `#/${route.name}`;
  }
}

export function navigate(route: Route) {
  location.hash = href(route);
}

/** 書庫の条件変更では履歴を増やさず、現在のURLだけを書き換える */
export function replaceLibrarySearch(search: string) {
  history.replaceState(history.state, '', `#/library${search}`);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return route;
}

/** 今のハッシュを読む。以前の URL なら、アドレス欄も移った先に書き換える */
function readRoute(): Route {
  const route = parseRoute(location.hash);
  if (movedRoute(location.hash)) history.replaceState(history.state, '', href(route));
  return route;
}

/** 案内・投稿の章（#/post/submit など）を開いたら、その見出しまでスクロールする */
export function useSectionScroll(prefix: string, section: string | undefined) {
  useEffect(() => {
    if (!section) return;
    const el = document.getElementById(`${prefix}-${section}`);
    // jsdom には scrollIntoView がない
    el?.scrollIntoView?.({ block: 'start' });
  }, [prefix, section]);
}
