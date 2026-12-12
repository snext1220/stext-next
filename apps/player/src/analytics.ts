import { href, parseRoute } from './router.js';

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export function installGoogleAnalytics() {
  if (!import.meta.env.PROD) return;

  const dataLayer = (window.dataLayer = window.dataLayer ?? []);
  function gtag(...args: unknown[]): void;
  function gtag() {
    // eslint-disable-next-line prefer-rest-params -- Google タグは arguments オブジェクトを受け取る
    dataLayer.push(arguments);
  }
  gtag('set', { send_page_view: false });
  gtag('js', new Date());
  gtag('config', 'G-T5N27MG06Z', { send_page_view: false });

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=G-T5N27MG06Z';
  document.head.append(script);

  let previousPage: string | undefined;
  const sendPageView = () => {
    const pageLocation = `${location.origin}${location.pathname}${href(parseRoute(location.hash))}`;
    if (pageLocation === previousPage) return;
    gtag('event', 'page_view', {
      page_location: pageLocation,
      ...(previousPage ? { page_referrer: previousPage } : {}),
    });
    previousPage = pageLocation;
  };
  sendPageView();
  window.addEventListener('hashchange', sendPageView);
  return () => window.removeEventListener('hashchange', sendPageView);
}
