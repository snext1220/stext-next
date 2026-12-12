// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installGoogleTagManager } from './analytics.js';

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.dataLayer;
  document.head.querySelectorAll('script').forEach((script) => script.remove());
});

describe('installGoogleTagManager', () => {
  it('does not load the container outside production', () => {
    vi.stubEnv('PROD', false);

    installGoogleTagManager();

    expect(window.dataLayer).toBeUndefined();
    expect(document.querySelector('script[src*="googletagmanager.com"]')).toBeNull();
  });

  it('initializes the data layer and loads the container in production', () => {
    vi.stubEnv('PROD', true);
    window.dataLayer = [{ event: 'existing' }];

    installGoogleTagManager();

    const script = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.googletagmanager.com/gtm.js?id=GTM-KG6JQDWX"]',
    );
    expect(script?.async).toBe(true);
    expect(window.dataLayer).toEqual([
      { event: 'existing' },
      { 'gtm.start': expect.any(Number), event: 'gtm.js' },
      ['js', expect.any(Date)],
    ]);
  });
});
