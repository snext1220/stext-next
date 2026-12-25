// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emptyGlobalState, newGameState } from '@stext/core';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScenarioEntry } from '../data.js';
import { saveSlots } from '../storage.js';
import { Library } from './Library.js';

const entries: ScenarioEntry[] = [
  {
    id: 'scepter',
    title: '新・消えた王様の杖',
    author: 'Rio',
    v2: true,
    ai: { text: 'none', image: 'partial', bgm: 'none' },
    listed: true,
    series: '開幕シナリオ',
    tags: ['探索'],
    level: 3,
    comment: '作者のコメント',
    scenes: 253,
    results: 45,
    quest: '1FAIpQLSdemo',
    prologue: 'ペンタウァ王家の象徴が盗まれてしまう。\n\n<p class="award">お知らせ</p>',
  },
  { id: 'doll', title: 'プレアオブ・ドールズ', listed: true, level: 1, scenes: 24, results: 4 },
  {
    id: 'unpublished',
    title: '未公開シナリオ',
    listed: true,
    unpublished: true,
    scenes: 1,
    results: 0,
  },
  { id: 'test', title: '開発用テスト', listed: false, scenes: 3, results: 0 },
];

vi.mock('../data.js', () => ({
  loadIndex: () => Promise.resolve(entries),
  loadScenario: () => Promise.resolve({ scenes: [{ id: '0' }] }),
}));

const settings = { theme: 'system', fontSize: 'medium', fontFamily: 'mincho' } as const;

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(cleanup);

function renderLibrary(search?: string) {
  return render(<Library global={emptyGlobalState()} settings={settings} search={search} />);
}

describe('Library', () => {
  it('loads a slot without an existing autosave', async () => {
    const state = newGameState(() => 0);
    saveSlots('scepter', [{ savedAt: '2026-11-07T00:00:00Z', state }, null, null, null, null]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderLibrary();
    fireEvent.click(
      await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'セーブデータをロード' }));
    const dialog = within(screen.getByRole('dialog', { name: 'セーブ／ロード' }));
    fireEvent.click(
      within(dialog.getAllByRole('listitem')[0]!).getByRole('button', { name: 'ロード' }),
    );
    await waitFor(() => expect(location.hash).toBe('#/play/scepter'));
    expect(JSON.parse(localStorage.getItem('scepter')!).scene).toBe(0);
    vi.restoreAllMocks();
  });

  it('shows the NT badge in the shelf and details at a compact size', async () => {
    const style = document.createElement('style');
    const styles = readFileSync(resolve('packages', 'ui', 'src', 'styles.css'), 'utf8');
    const rule = styles.match(/\.scenario-native-mark\s*\{[^}]*\}/)?.[0];
    expect(rule).toBeDefined();
    style.textContent = rule!;
    document.head.append(style);
    try {
      const { container } = renderLibrary();
      const description = 'NT勲章は、NText向けに対応したシナリオの目印です。';
      const helpSummary = screen.getByText(description).closest('summary')!;
      const note = helpSummary.querySelector('.lib-native-note')!;
      expect(note.querySelector('img')?.getAttribute('alt')).toBe('');
      expect(note.querySelector('img')?.getAttribute('src')).toMatch(/scenario-native\.png$/);
      const help = helpSummary.closest('details')!;
      expect(help.open).toBe(false);
      fireEvent.click(helpSummary);
      expect(help.open).toBe(true);
      expect(help.textContent).toContain(
        '戦闘システムやパラメーターの自動更新などをNTextの最新仕様に合わせて調整した「NT純正シナリオ」',
      );
      expect(help.textContent).toContain('NT勲章が付いていないシナリオでもNTextはプレイできます');
      expect(help.textContent).toContain('勲章がないことは「NText非対応」という意味ではありません');
      expect(help.textContent).toContain(
        '旧版（v1）とNTextとのUIの違いにより、一部の操作や表示が異なる場合があります。',
      );
      const opener = await screen.findByRole('button', {
        name: '「新・消えた王様の杖」の詳細を表示',
      });
      fireEvent.click(opener);
      const marks = container.querySelectorAll('.scenario-native-mark');
      expect(marks).toHaveLength(2);
      for (const mark of marks) {
        const computed = getComputedStyle(mark);
        expect(computed.display).toBe('inline-block');
        expect(computed.width).toBe('22px');
        expect(computed.height).toBe('28px');
        expect(mark.getAttribute('src')).toMatch(/scenario-native\.png$/);
        expect(mark.getAttribute('alt')).toBe('NT純正シナリオ');
        expect(mark.getAttribute('title')).toBe(description);
      }
    } finally {
      style.remove();
    }
  });

  it('shows each listed scenario with its intro image, scenes and level', async () => {
    const { container } = renderLibrary();
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });
    const books = container.querySelectorAll('.book');
    expect(books).toHaveLength(2);
    expect(screen.queryByText('開発用テスト')).toBeNull();
    expect(screen.queryByText('未公開シナリオ')).toBeNull();
    expect(books[0]!.querySelector('.scenario-native-mark')!.getAttribute('alt')).toBe(
      'NT純正シナリオ',
    );
    expect(books[1]!.querySelector('.scenario-native-mark')).toBeNull();
    expect(books[0]!.querySelector('.image-preview-trigger')).toBeNull();
    expect(books[0]!.querySelector('img')!.getAttribute('src')).toMatch(
      /scepter\/capture\/intro\.png$/,
    );
    expect(books[0]!.textContent).toContain('253 シーン');
    const level = screen.getByRole('img', { name: '難易度 3（普通）' });
    expect(level.getAttribute('src')).toMatch(/level3\.png$/);
  });

  it('does not show an unpublished scenario in the continue banner', async () => {
    localStorage.setItem('unpublished', JSON.stringify(newGameState(() => 0)));
    render(
      <Library global={emptyGlobalState()} settings={{ ...settings, recent: 'unpublished' }} />,
    );
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });
    expect(document.querySelector('.continue')).toBeNull();
  });

  it('opens the details with the prologue and starts a new adventure from there', async () => {
    renderLibrary();
    fireEvent.click(
      await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' }),
    );
    const dialog = screen.getByRole('dialog', { name: /新・消えた王様の杖/ });
    expect(dialog.querySelector('.scenario-native-mark')?.getAttribute('alt')).toBe(
      'NT純正シナリオ',
    );
    expect(dialog.textContent).toContain('ペンタウァ王家の象徴が盗まれてしまう。');
    expect(dialog.querySelector('.award')?.textContent).toBe('お知らせ');
    expect(dialog.textContent).toContain('作者のコメント');
    expect(screen.getByRole('link', { name: '新たに冒険を始める' }).getAttribute('href')).toBe(
      '#/create/scepter',
    );
    expect(screen.queryByRole('link', { name: '続きから冒険する' })).toBeNull();
    expect(screen.getByRole('link', { name: 'アンケートに回答する' }).getAttribute('href')).toBe(
      'https://docs.google.com/forms/d/e/1FAIpQLSdemo/viewform',
    );
    expect(screen.getByRole('link', { name: '結果だけを確認' }).getAttribute('href')).toBe(
      'https://docs.google.com/forms/d/e/1FAIpQLSdemo/viewanalytics',
    );
    expect(dialog.textContent).toContain('※本作では、一部画像の制作にAIを利用しています。');

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('hides the AI notice when no content uses AI', async () => {
    const { unmount } = renderLibrary();
    fireEvent.click(
      await screen.findByRole('button', { name: '「プレアオブ・ドールズ」の詳細を表示' }),
    );
    expect(screen.getByRole('dialog').textContent).not.toContain('AIを利用しています');
    unmount();

    entries[1]!.ai = { text: 'none', image: 'none', bgm: 'none' };
    try {
      renderLibrary();
      fireEvent.click(
        await screen.findByRole('button', { name: '「プレアオブ・ドールズ」の詳細を表示' }),
      );
      expect(screen.getByRole('dialog').textContent).not.toContain('AIを利用しています');
    } finally {
      delete entries[1]!.ai;
    }
  });

  it('distinguishes full and partial AI use in the notice', async () => {
    entries[1]!.ai = { text: 'full', image: 'full', bgm: 'none' };
    try {
      const { unmount } = renderLibrary();
      fireEvent.click(
        await screen.findByRole('button', { name: '「プレアオブ・ドールズ」の詳細を表示' }),
      );
      expect(screen.getByRole('dialog').textContent).toContain(
        '※本作では、テキスト、画像の制作にAIを利用しています。',
      );
      unmount();

      entries[1]!.ai = { text: 'full', image: 'partial', bgm: 'partial' };
      renderLibrary();
      fireEvent.click(
        await screen.findByRole('button', { name: '「プレアオブ・ドールズ」の詳細を表示' }),
      );
      expect(screen.getByRole('dialog').textContent).toContain(
        '※本作では、テキスト、及び、一部画像、楽曲の制作にAIを利用しています。',
      );
    } finally {
      delete entries[1]!.ai;
    }
  });

  it('offers to continue a saved adventure and closes with Escape', async () => {
    localStorage.setItem('doll', JSON.stringify(newGameState(() => 0)));
    renderLibrary();
    fireEvent.click(
      await screen.findByRole('button', { name: '「プレアオブ・ドールズ」の詳細を表示' }),
    );
    expect(screen.getByRole('link', { name: '続きから冒険する' }).getAttribute('href')).toBe(
      '#/play/doll',
    );
    expect(screen.getByRole('link', { name: '新たに冒険を始める' }).getAttribute('href')).toBe(
      '#/create/doll',
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('link', { name: 'アンケートに回答する' })).toBeNull();
  });

  it('starts narrowed to scenarios with a questionnaire when opened from CONTACT', async () => {
    const { container } = render(<Library global={emptyGlobalState()} settings={settings} quest />);
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });
    expect(
      [...container.querySelectorAll('.book h2')].map((h) => h.firstChild?.textContent),
    ).toEqual(['新・消えた王様の杖']);
    expect(
      (screen.getByLabelText('アンケートのあるシナリオだけ') as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '条件クリア' }));
  });

  it('updates the URL and restores the current order and filter after returning', async () => {
    const { container, unmount } = renderLibrary();
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });
    const summary = () => container.querySelector('.lib-search > summary')!.textContent;
    fireEvent.change(screen.getByLabelText('並び順'), { target: { value: 'updated' } });
    fireEvent.change(screen.getByLabelText('並びの向き'), { target: { value: 'asc' } });
    fireEvent.change(screen.getByLabelText('難易度'), { target: { value: '3' } });
    expect(summary()).toContain('更新日 ↑');
    expect(summary()).toContain('1 件で絞り込み中');
    expect(location.hash).toContain('level=3');
    expect(location.hash).toContain('sort=updated');
    expect(location.hash).toContain('order=asc');
    unmount();

    const returned = renderLibrary(location.hash.slice(location.hash.indexOf('?')));
    expect(returned.container.querySelector('.lib-search > summary')!.textContent).toContain(
      '更新日 ↑',
    );
    expect(returned.container.querySelector('.lib-search > summary')!.textContent).toContain(
      '1 件で絞り込み中',
    );
    fireEvent.click(screen.getByRole('button', { name: '条件クリア' }));
    expect(returned.container.querySelector('.lib-search > summary')!.textContent).toContain(
      '公開日 ↓',
    );
    expect(returned.container.querySelector('.lib-search > summary')!.textContent).toContain(
      '絞り込みなし',
    );
    expect(location.hash).toBe('#/library?sort=published&order=desc');
  });

  it('restores every search field from a shared URL', async () => {
    const search =
      '?series=%E9%96%8B%E5%B9%95%E3%82%B7%E3%83%8A%E3%83%AA%E3%82%AA&keyword=%E7%8E%8B%E6%A7%98&level=3&levelOp=gte&ntext=1&sort=updated&order=asc';
    const { container } = renderLibrary(search);
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });

    expect((screen.getByLabelText('シリーズ名') as HTMLSelectElement).value).toBe('開幕シナリオ');
    expect((screen.getByLabelText('検索キーワード') as HTMLInputElement).value).toBe('王様');
    expect((screen.getByLabelText('難易度') as HTMLSelectElement).value).toBe('3');
    expect((screen.getByLabelText('難易度の比べ方') as HTMLSelectElement).value).toBe('gte');
    expect((screen.getByLabelText('NText純正のシナリオだけ') as HTMLInputElement).checked).toBe(
      true,
    );
    expect(container.querySelector('.lib-search > summary')!.textContent).toContain('更新日 ↑');
    expect(
      [...container.querySelectorAll('.book h2')].map((h) => h.firstChild?.textContent),
    ).toEqual(['新・消えた王様の杖']);
  });

  it('ignores a series value that is no longer available', async () => {
    renderLibrary('?series=removed-series&sort=updated&order=asc');
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });

    expect((screen.getByLabelText('シリーズ名') as HTMLSelectElement).value).toBe('');
    expect(location.hash).not.toContain('series=removed-series');
  });

  it('narrows the shelf with the search conditions and clears them', async () => {
    const { container } = renderLibrary();
    await screen.findByRole('button', { name: '「新・消えた王様の杖」の詳細を表示' });
    const books = () =>
      [...container.querySelectorAll('.book h2')].map((h) => h.firstChild?.textContent);

    fireEvent.change(screen.getByLabelText('難易度'), { target: { value: '3' } });
    expect(books()).toEqual(['新・消えた王様の杖']);
    expect(screen.getByRole('status').textContent).toBe('1 編 / 全 2 編');
    expect(container.querySelector('.lib-search > summary')!.textContent).toContain(
      '1 件で絞り込み中',
    );

    fireEvent.change(screen.getByLabelText('検索キーワード'), { target: { value: 'ドールズ' } });
    expect(books()).toEqual([]);
    expect(screen.getByText('条件に合うシナリオはありません。')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '条件クリア' }));
    expect(books()).toEqual(['新・消えた王様の杖', 'プレアオブ・ドールズ']);

    fireEvent.click(screen.getByLabelText('NText純正のシナリオだけ'));
    expect(books()).toEqual(['新・消えた王様の杖']);
    fireEvent.click(screen.getByRole('button', { name: '条件クリア' }));

    fireEvent.click(screen.getByLabelText('アンケートのあるシナリオだけ'));
    expect(books()).toEqual(['新・消えた王様の杖']);
    fireEvent.change(screen.getByLabelText('並び順'), { target: { value: 'scenes' } });
    fireEvent.click(screen.getByRole('button', { name: '条件クリア' }));
    fireEvent.change(screen.getByLabelText('並びの向き'), { target: { value: 'asc' } });
    fireEvent.change(screen.getByLabelText('並び順'), { target: { value: 'scenes' } });
    expect(books()).toEqual(['プレアオブ・ドールズ', '新・消えた王様の杖']);
    fireEvent.click(screen.getByRole('button', { name: '条件クリア' }));
  });
});
