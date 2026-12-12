declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export function installGoogleTagManager() {
  if (!import.meta.env.PROD) return;

  const dataLayer = (window.dataLayer = window.dataLayer ?? []);
  dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  function gtag(...args: unknown[]) {
    dataLayer.push(args);
  }
  gtag('js', new Date());

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-KG6JQDWX';
  document.head.append(script);
}
