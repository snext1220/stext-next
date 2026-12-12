// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installGoogleAnalytics } from './analytics.js';

let cleanup: (() => void) | undefined;

function navigate(hash: string) {
  history.replaceState(null, '', `/?private=value${hash}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function commands() {
  return window.dataLayer?.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid data layer entry');
    if ('event' in item) return item;
    expect(Object.prototype.toString.call(item)).toBe('[object Arguments]');
    return Object.values(item);
  });
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllEnvs();
  delete window.dataLayer;
  document.head.querySelectorAll('script').forEach((script) => script.remove());
  history.replaceState(null, '', '/');
});

describe('installGoogleAnalytics', () => {
  it('does not load or send analytics outside production', () => {
    vi.stubEnv('PROD', false);

    cleanup = installGoogleAnalytics();
    navigate('#/play/scepter');

    expect(window.dataLayer).toBeUndefined();
    expect(document.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
  });

  it('sends one page view per displayed screen with its previous screen', () => {
    vi.stubEnv('PROD', true);
    history.replaceState(null, '', '/?private=value');
    window.dataLayer = [{ event: 'existing' }];

    cleanup = installGoogleAnalytics();
    navigate('#/library');
    navigate('#/create/scepter');
    navigate('#/play/scepter');
    navigate('#/create/scepter');
    navigate('#/play/scepter');

    const base = `${location.origin}/`;
    expect(commands()).toEqual([
      { event: 'existing' },
      ['set', { send_page_view: false }],
      ['js', expect.any(Date)],
      ['config', 'G-T5N27MG06Z', { send_page_view: false }],
      ['event', 'page_view', { page_location: `${base}#/library` }],
      [
        'event',
        'page_view',
        { page_location: `${base}#/create/scepter`, page_referrer: `${base}#/library` },
      ],
      [
        'event',
        'page_view',
        { page_location: `${base}#/play/scepter`, page_referrer: `${base}#/create/scepter` },
      ],
      [
        'event',
        'page_view',
        { page_location: `${base}#/create/scepter`, page_referrer: `${base}#/play/scepter` },
      ],
      [
        'event',
        'page_view',
        { page_location: `${base}#/play/scepter`, page_referrer: `${base}#/create/scepter` },
      ],
    ]);
    expect(
      document.querySelector<HTMLScriptElement>(
        'script[src="https://www.googletagmanager.com/gtag/js?id=G-T5N27MG06Z"]',
      )?.async,
    ).toBe(true);
    expect(document.querySelector('script[src*="/gtm.js"]')).toBeNull();
  });

  it('normalizes old and unknown routes without duplicate page views', () => {
    vi.stubEnv('PROD', true);
    history.replaceState(null, '', '/#/about/staff');

    cleanup = installGoogleAnalytics();
    navigate('#/staff');
    navigate('#/unknown');
    navigate('#/library');

    const base = `${location.origin}/`;
    expect(commands()).toEqual([
      ['set', { send_page_view: false }],
      ['js', expect.any(Date)],
      ['config', 'G-T5N27MG06Z', { send_page_view: false }],
      ['event', 'page_view', { page_location: `${base}#/staff` }],
      [
        'event',
        'page_view',
        { page_location: `${base}#/library`, page_referrer: `${base}#/staff` },
      ],
    ]);
  });

  it('records a direct scenario URL under the deployment path without its query', () => {
    vi.stubEnv('PROD', true);
    history.replaceState(null, '', '/stext-next/?private=value#/play/scepter');

    cleanup = installGoogleAnalytics();

    expect(commands()).toEqual([
      ['set', { send_page_view: false }],
      ['js', expect.any(Date)],
      ['config', 'G-T5N27MG06Z', { send_page_view: false }],
      ['event', 'page_view', { page_location: `${location.origin}/stext-next/#/play/scepter` }],
    ]);
  });
});
