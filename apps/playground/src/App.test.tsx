// @vitest-environment jsdom
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyScenario } from './model.js';

vi.mock('./FlowView.js', () => ({
  FlowView: ({
    scenario,
    selected,
    focusRequest,
    onSelect,
    onConnect,
  }: {
    scenario: { meta: { title: string }; scenes: { text?: string }[] };
    selected?: string;
    focusRequest?: { id: string };
    onSelect: (id: string) => void;
    onConnect: (from: string, to: string) => void;
  }) => (
    <div
      data-testid="flow-snapshot"
      data-scenario-title={scenario.meta.title}
      data-scene-count={scenario.scenes.length}
      data-first-scene-text={scenario.scenes[0]?.text}
      data-selected={selected}
      data-focus-request={focusRequest?.id}
    >
      <button type="button" onClick={() => onSelect('0')}>
        フローのシーン0
      </button>
      <button type="button" onClick={() => onSelect('1')}>
        フローのシーン1
      </button>
      <button type="button" onClick={() => onConnect('0', '1')}>
        フローの接続
      </button>
    </div>
  ),
}));
vi.mock('./Splitter.js', () => ({
  Splitter: () => null,
  useSideWidth: () => [undefined, vi.fn()],
}));

beforeEach(() => {
  const counterSource = document.createElement('span');
  counterSource.id = 'fc2-counter-source';
  document.body.append(counterSource);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  document.getElementById('fc2-counter-source')?.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function seedProjects(scenarios: unknown[]) {
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
  localStorage.clear();
  localStorage.setItem('stext-next:playground:current-project', 'draft-project');
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('stext-next-playground', 2);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('scenarios', { keyPath: 'id' });
      request.result
        .createObjectStore('resources', { keyPath: ['projectId', 'path'] })
        .createIndex('projectId', 'projectId');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('scenarios', 'readwrite');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
      scenarios.forEach((scenario, index) =>
        tx.objectStore('scenarios').put({
          id: index === 0 ? 'draft-project' : `project-${index}`,
          updatedAt: '2026-11-09T12:00:00Z',
          scenario,
        }),
      );
    };
  });
}

it('opens the Playground manual in a separate tab from the header', async () => {
  await seedProjects([emptyScenario('マニュアルリンク')]);
  const { App } = await import('./App.js');
  const { HelpProvider } = await import('./help/HelpPanel.js');
  render(
    <HelpProvider>
      <App />
    </HelpProvider>,
  );

  const manual = await screen.findByRole('link', { name: 'マニュアル' });
  expect(manual.getAttribute('href')).toBe('../manual/playground.html');
  expect(manual.getAttribute('target')).toBe('_blank');
  expect(manual.getAttribute('rel')).toBe('noopener noreferrer');
  expect(manual.nextElementSibling?.textContent?.trim()).toBe('ヘルプ');
  expect(document.querySelector('.fc2-hidden-footer .fc2-counter')).toBeTruthy();
});

it('prevents Backspace navigation only outside editable fields in the editor', async () => {
  await seedProjects([emptyScenario('編集中の作品')]);
  const { App } = await import('./App.js');
  render(<App />);
  const title = await screen.findByDisplayValue<HTMLInputElement>('編集中の作品');
  const body = screen.getByLabelText('本文');
  const workButton = screen.getByRole('button', { name: '作品…' });
  const keyIsPrevented = (target: HTMLElement, key = 'Backspace') => {
    target.focus();
    const event = createEvent.keyDown(target, { key });
    fireEvent(target, event);
    return event.defaultPrevented;
  };

  expect(keyIsPrevented(document.body)).toBe(true);
  expect(keyIsPrevented(workButton)).toBe(true);
  expect(keyIsPrevented(workButton, 'ArrowLeft')).toBe(false);
  expect(keyIsPrevented(title)).toBe(false);
  expect(keyIsPrevented(body)).toBe(false);
  title.readOnly = true;
  expect(keyIsPrevented(title)).toBe(true);
  title.readOnly = false;

  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  expect(keyIsPrevented(document.body)).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  expect(keyIsPrevented(document.body)).toBe(true);
});

it('prevents Backspace navigation while the post dialog is open in the play tab', async () => {
  await seedProjects([emptyScenario('提出する作品')]);
  const { App } = await import('./App.js');
  render(<App />);

  await screen.findByDisplayValue('提出する作品');
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  fireEvent.click(screen.getByRole('button', { name: '提出…' }));
  const dialog = await screen.findByRole('dialog');
  const keyIsPrevented = (target: HTMLElement) => {
    target.focus();
    const event = createEvent.keyDown(target, { key: 'Backspace' });
    fireEvent(target, event);
    return event.defaultPrevented;
  };

  expect(keyIsPrevented(dialog)).toBe(true);
  expect(keyIsPrevented(screen.getByLabelText('ペンネーム（作者名）'))).toBe(false);
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('refreshes the flow after text blur and immediately after a structural action', async () => {
  await seedProjects([emptyScenario('大きな作品')]);
  const { App } = await import('./App.js');
  render(<App />);

  const title = await screen.findByDisplayValue<HTMLInputElement>('大きな作品');
  const flow = await screen.findByTestId('flow-snapshot');
  expect(flow.getAttribute('data-scenario-title')).toBe('大きな作品');

  fireEvent.change(title, { target: { value: '編集した作品' } });
  expect(title.value).toBe('編集した作品');
  expect(flow.getAttribute('data-scenario-title')).toBe('大きな作品');

  fireEvent.blur(title);
  await waitFor(() => expect(flow.getAttribute('data-scenario-title')).toBe('編集した作品'));

  const body = screen.getByLabelText<HTMLTextAreaElement>('本文');
  body.focus();
  fireEvent.change(body, { target: { value: '編集した本文' } });
  expect(flow.getAttribute('data-first-scene-text')).not.toBe('編集した本文');
  fireEvent.blur(body);
  await waitFor(() => expect(flow.getAttribute('data-first-scene-text')).toBe('編集した本文'));

  fireEvent.click(screen.getByRole('button', { name: '見出し' }));
  await waitFor(() => expect(flow.getAttribute('data-first-scene-text')).toBe('# 編集した本文'));

  const sceneCount = Number(flow.getAttribute('data-scene-count'));
  fireEvent.click(screen.getByRole('button', { name: '＋ シーン' }));
  await waitFor(() => expect(flow.getAttribute('data-scene-count')).toBe(String(sceneCount + 1)));
});

it('debounces combat checks during text editing and runs them immediately for structural changes', async () => {
  await seedProjects([emptyScenario('戦闘検査の遅延')]);
  const combatChecks = await import('./combatChecks.js');
  const checkCombatScenario = vi.spyOn(combatChecks, 'checkCombatScenario');
  const { App } = await import('./App.js');
  render(<App />);

  await screen.findByDisplayValue('戦闘検査の遅延');
  await waitFor(() =>
    expect(checkCombatScenario).toHaveBeenCalledWith(
      expect.objectContaining({ meta: expect.objectContaining({ title: '戦闘検査の遅延' }) }),
    ),
  );
  checkCombatScenario.mockClear();
  vi.useFakeTimers();

  const body = screen.getByLabelText('本文');
  fireEvent.change(body, { target: { value: '入力1' } });
  expect(checkCombatScenario).not.toHaveBeenCalled();
  expect(screen.queryByText(/戦闘バランス検査を待機中/)).toBeNull();

  act(() => {
    vi.advanceTimersByTime(299);
  });
  expect(checkCombatScenario).not.toHaveBeenCalled();

  fireEvent.change(body, { target: { value: '入力2' } });
  act(() => {
    vi.advanceTimersByTime(299);
  });
  expect(checkCombatScenario).not.toHaveBeenCalled();
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(checkCombatScenario).toHaveBeenCalledOnce();
  expect(screen.queryByText(/戦闘バランス検査を待機中/)).toBeNull();

  fireEvent.change(body, { target: { value: '入力3' } });
  act(() => {
    vi.advanceTimersByTime(299);
  });
  fireEvent.click(screen.getByRole('button', { name: '＋ シーン' }));
  expect(checkCombatScenario).toHaveBeenCalledTimes(2);
  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(checkCombatScenario).toHaveBeenCalledTimes(2);
});

it('disables automatic inspection, keeps manual inspection available, and persists the setting', async () => {
  await seedProjects([emptyScenario('自動検査設定')]);
  const checks = await import('./checks.js');
  const checkImmediateProblems = vi.spyOn(checks, 'findImmediateProblems');
  const combatChecks = await import('./combatChecks.js');
  const checkCombatScenario = vi.spyOn(combatChecks, 'checkCombatScenario');
  const { App } = await import('./App.js');
  render(<App />);

  await screen.findByDisplayValue('自動検査設定');
  await waitFor(() =>
    expect(checkCombatScenario).toHaveBeenCalledWith(
      expect.objectContaining({ meta: expect.objectContaining({ title: '自動検査設定' }) }),
    ),
  );
  checkImmediateProblems.mockClear();
  checkCombatScenario.mockClear();
  vi.useFakeTimers();

  fireEvent.change(screen.getByLabelText('本文'), { target: { value: '入力後に停止' } });
  expect(checkImmediateProblems).toHaveBeenCalledOnce();
  expect(checkCombatScenario).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('tab', { name: /検査/ }));
  const toggle = screen.getByRole<HTMLInputElement>('checkbox', { name: '自動検査' });
  expect(toggle.checked).toBe(true);
  fireEvent.click(toggle);
  expect(toggle.checked).toBe(false);
  expect(
    JSON.parse(localStorage.getItem('stext-next:playground:settings') ?? '{}').autoInspection,
  ).toBe(false);
  checkImmediateProblems.mockClear();
  checkCombatScenario.mockClear();
  act(() => {
    vi.advanceTimersByTime(600);
  });
  expect(checkImmediateProblems).not.toHaveBeenCalled();
  expect(checkCombatScenario).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  fireEvent.change(screen.getByLabelText('本文'), { target: { value: '編集後の本文' } });
  expect(checkImmediateProblems).not.toHaveBeenCalled();
  expect(checkCombatScenario).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('tab', { name: /検査/ }));
  expect(screen.getByText(/自動検査はオフです/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '今すぐ検査' }));
  expect(checkImmediateProblems).toHaveBeenCalledOnce();
  expect(checkCombatScenario).toHaveBeenCalledOnce();
  expect(screen.queryByText(/自動検査はオフです/)).toBeNull();

  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  fireEvent.change(screen.getByLabelText('本文'), { target: { value: 'もう一度編集' } });
  fireEvent.click(screen.getByRole('tab', { name: /検査/ }));
  expect(screen.getByText(/自動検査はオフです/)).toBeTruthy();
  expect(checkCombatScenario).toHaveBeenCalledOnce();

  fireEvent.click(screen.getByRole('checkbox', { name: '自動検査' }));
  expect(checkImmediateProblems).toHaveBeenCalledTimes(2);
  expect(checkCombatScenario).toHaveBeenCalledTimes(2);
  expect(
    JSON.parse(localStorage.getItem('stext-next:playground:settings') ?? '{}').autoInspection,
  ).toBe(true);
});

it('keeps the scene search query after closing and reopening the dialog', async () => {
  await seedProjects([
    {
      ...emptyScenario('シーン検索'),
      scenes: [{ id: '0', summary: '森の入口', text: '', choices: [] }],
    },
  ]);
  const { App } = await import('./App.js');
  render(<App />);
  await screen.findByDisplayValue('シーン検索');

  const searchButton = screen.getAllByRole('button', { name: 'シーンを検索…' })[0];
  if (!searchButton) throw new Error('シーン検索ボタンが見つかりません');
  fireEvent.click(searchButton);
  const search = screen.getByRole('searchbox', { name: 'サマリー・本文・選択肢を検索' });
  fireEvent.change(search, { target: { value: '森' } });
  fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

  fireEvent.click(searchButton);
  expect(
    (
      screen.getByRole('searchbox', {
        name: 'サマリー・本文・選択肢を検索',
      }) as HTMLInputElement
    ).value,
  ).toBe('森');
});

it('opens a choice destination and synchronizes scene selection and flow without editing', async () => {
  await seedProjects([
    {
      ...emptyScenario('遷移先へ移動'),
      scenes: [
        { id: '0', text: '出発', choices: [{ label: '森へ', to: ['1'] }] },
        { id: '1', summary: '森', text: '到着', choices: [] },
      ],
    },
  ]);
  const { App } = await import('./App.js');
  render(<App />);
  await screen.findByDisplayValue('遷移先へ移動');
  expect(screen.getByTitle<HTMLButtonElement>('元に戻す（Ctrl+Z）').disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
  fireEvent.doubleClick(screen.getByRole('button', { name: /森へ.*移動先を開く/ }));

  expect(screen.getByLabelText<HTMLInputElement>('シーン ID').value).toBe('1');
  expect(screen.getByLabelText<HTMLSelectElement>('編集するシーン').value).toBe('1');
  expect(screen.getByLabelText<HTMLTextAreaElement>('本文').value).toBe('到着');
  expect(screen.getByTestId('flow-snapshot').getAttribute('data-selected')).toBe('1');
  expect(screen.getByTestId('flow-snapshot').getAttribute('data-focus-request')).toBe('1');
  expect(screen.getByTitle<HTMLButtonElement>('元に戻す（Ctrl+Z）').disabled).toBe(true);
});

it('navigates in scene ID order and synchronizes the editor and flow without editing', async () => {
  await seedProjects([
    {
      ...emptyScenario('ID順の移動'),
      scenes: [
        { id: '0', text: '出発', choices: [] },
        { id: '10', text: '到着', choices: [] },
      ],
    },
  ]);
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('ID順の移動');
  const body = container.querySelector<HTMLDivElement>('.pg-side-body')!;
  body.scrollTop = 500;
  fireEvent.click(screen.getByRole('button', { name: 'ID順で次のシーン' }));

  expect(screen.getByLabelText<HTMLInputElement>('シーン ID').value).toBe('10');
  expect(screen.getByLabelText<HTMLSelectElement>('編集するシーン').value).toBe('10');
  expect(screen.getByLabelText<HTMLTextAreaElement>('本文').value).toBe('到着');
  expect(screen.getByTestId('flow-snapshot').getAttribute('data-selected')).toBe('10');
  expect(screen.getByTestId('flow-snapshot').getAttribute('data-focus-request')).toBe('10');
  expect(body.scrollTop).toBe(0);
  expect(screen.getByTitle<HTMLButtonElement>('元に戻す（Ctrl+Z）').disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'ID順で前のシーン' }));
  expect(screen.getByLabelText<HTMLInputElement>('シーン ID').value).toBe('0');
  expect(screen.getByTitle<HTMLButtonElement>('元に戻す（Ctrl+Z）').disabled).toBe(true);
});

it('returns the scene panel to the top for each scene selection method', async () => {
  await seedProjects([
    {
      ...emptyScenario('シーン選択のスクロール'),
      scenes: [
        {
          id: '0',
          summary: '出発',
          text: '出発',
          choices: [
            { label: '森へ', to: ['1'] },
            { label: 'ここに留まる', to: ['0'] },
            { label: '移動先を選ぶ', to: ['0', '1'] },
          ],
        },
        { id: '1', summary: '森', text: '到着', choices: [] },
      ],
    },
  ]);
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('シーン選択のスクロール');
  const body = container.querySelector<HTMLDivElement>('.pg-side-body')!;
  const editor = within(body);
  const flow = within(screen.getByTestId('flow-snapshot'));
  const selection = screen.getByLabelText<HTMLSelectElement>('編集するシーン');
  const scrollDown = () => {
    body.scrollTop = 500;
    expect(body.scrollTop).toBe(500);
  };

  fireEvent.click(editor.getByRole('button', { name: 'すべて折り畳み' }));
  scrollDown();
  fireEvent.doubleClick(editor.getByRole('button', { name: /森へ.*移動先を開く/ }));
  expect(selection.value).toBe('1');
  expect(body.scrollTop).toBe(0);

  scrollDown();
  fireEvent.change(selection, { target: { value: '0' } });
  expect(body.scrollTop).toBe(0);

  scrollDown();
  fireEvent.click(screen.getByRole('button', { name: 'シーンを検索…' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'サマリー・本文・選択肢を検索' }), {
    target: { value: '森' },
  });
  fireEvent.click(screen.getByRole('button', { name: '§1：森' }));
  expect(selection.value).toBe('1');
  expect(body.scrollTop).toBe(0);

  scrollDown();
  fireEvent.click(flow.getByRole('button', { name: 'フローのシーン0' }));
  expect(selection.value).toBe('0');
  expect(body.scrollTop).toBe(0);
  scrollDown();
  fireEvent.click(flow.getByRole('button', { name: 'フローのシーン0' }));
  expect(body.scrollTop).toBe(0);

  fireEvent.click(editor.getByRole('button', { name: 'すべて折り畳み' }));
  scrollDown();
  fireEvent.doubleClick(editor.getByRole('button', { name: /ここに留まる.*移動先を開く/ }));
  expect(body.scrollTop).toBe(0);
  scrollDown();
  fireEvent.doubleClick(editor.getByRole('button', { name: /移動先を選ぶ.*移動先を開く/ }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '移動先を選択' })).getByRole('button', {
      name: '§0：出発',
    }),
  );
  expect(body.scrollTop).toBe(0);

  scrollDown();
  fireEvent.click(flow.getByRole('button', { name: 'フローの接続' }));
  expect(body.scrollTop).toBe(500);
  scrollDown();
  fireEvent.change(editor.getByLabelText('本文'), { target: { value: '変更' } });
  expect(body.scrollTop).toBe(500);
  fireEvent.change(editor.getByLabelText('シーン ID'), { target: { value: '2' } });
  fireEvent.click(editor.getByRole('button', { name: '変更' }));
  expect(selection.value).toBe('2');
  expect(body.scrollTop).toBe(500);
}, 15000);

it('does not scroll the test-play panel when selecting a scene from the flow', async () => {
  await seedProjects([
    {
      ...emptyScenario('試遊中のシーン選択'),
      scenes: [
        { id: '0', text: '出発', choices: [] },
        { id: '1', text: '森', choices: [] },
      ],
    },
  ]);
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('試遊中のシーン選択');
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  const body = container.querySelector<HTMLDivElement>('.pg-side-body')!;
  body.scrollTop = 500;
  fireEvent.click(screen.getByRole('button', { name: 'フローのシーン1' }));
  expect(body.scrollTop).toBe(500);
  expect(screen.getByRole('tab', { name: '試遊' }).getAttribute('aria-selected')).toBe('true');
  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  expect(body.scrollTop).toBe(0);
  expect(screen.getByLabelText<HTMLInputElement>('シーン ID').value).toBe('1');
});

it('brings the scene panel into view when the page itself is scrolled past it', async () => {
  await seedProjects([emptyScenario('小さい画面')]);
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('小さい画面');
  const body = container.querySelector<HTMLDivElement>('.pg-side-body')!;
  Object.defineProperties(body, {
    scrollHeight: { value: 1000, configurable: true },
    clientHeight: { value: 1000, configurable: true },
  });
  vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({
    top: -50,
    bottom: 950,
    height: 1000,
    left: 0,
    right: 400,
    width: 400,
    x: 0,
    y: -50,
    toJSON: () => ({}),
  });
  body.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByRole('button', { name: 'フローのシーン0' }));
  expect(body.scrollIntoView).toHaveBeenCalledWith({ block: 'start', inline: 'nearest' });
});

it('keeps the editor open while either group boundary is cleared and re-entered', async () => {
  await seedProjects([emptyScenario('グループを編集中')]);
  const { App } = await import('./App.js');
  render(<App />);
  await screen.findByDisplayValue('グループを編集中');
  fireEvent.click(screen.getByRole('tab', { name: '定義' }));
  fireEvent.click(screen.getByRole('tab', { name: /^グループ/ }));
  const add = screen.getByRole('button', { name: /グループを追加/ });
  fireEvent.click(add);
  fireEvent.click(add);
  const sceneSelect = screen.getByRole('combobox', { name: '編集するシーン' });
  for (const boundary of ['最初のシーン', '最後のシーン']) {
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: `${boundary}（2行目）` });
    expect(field.value).toBe('0');
    fireEvent.change(field, { target: { value: '' } });
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe('');
    expect(sceneSelect.querySelectorAll('optgroup')).toHaveLength(1);
    fireEvent.change(field, { target: { value: '0' } });
    expect(sceneSelect.querySelectorAll('optgroup')).toHaveLength(2);
  }
});

it('opens an unfinished saved work, reports problems, and allows correction before test play', async () => {
  await seedProjects([
    {
      ...emptyScenario('復元した作品'),
      // 以前のエディターで本文・文言を空欄にした保存データ。
      scenes: [{ id: '0', choices: [{ to: [''] }], effects: { hp: '1..' } }],
    },
  ]);

  const { App } = await import('./App.js');
  render(<App />);
  await screen.findByDisplayValue('復元した作品');
  expect(screen.queryByText(/自動保存に失敗/)).toBeNull();
  expect((screen.getByLabelText('本文') as HTMLTextAreaElement).value).toBe('');
  expect((screen.getByLabelText('文言') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('HP', { exact: true }) as HTMLInputElement).value).toBe('1..');

  fireEvent.click(screen.getByRole('tab', { name: /検査/ }));
  expect(document.querySelectorAll('.pg-problems .error').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  expect(screen.getByRole('alert').textContent).toContain(
    'データ形式に問題があるため試遊できません',
  );

  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  fireEvent.change(screen.getByLabelText('HP', { exact: true }), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('遷移先', { exact: true }), { target: { value: '0' } });
  await waitFor(() => expect(screen.getByText('このブラウザーに保存済み')).toBeTruthy());
  fireEvent.click(screen.getByRole('tab', { name: /検査/ }));
  expect(document.querySelectorAll('.pg-problems .error')).toHaveLength(0);
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  expect(screen.queryByText(/データ形式に問題/)).toBeNull();
  expect(screen.getByRole('button', { name: '最初から試遊' })).toBeTruthy();
});

it('reloads a saved preview after reopening the project and synchronizes scene selection', async () => {
  await seedProjects([
    {
      ...emptyScenario('試遊のセーブ'),
      params: [{ id: 'p01', initial: 0 }],
      scenes: [
        { id: '0', text: '出発', choices: [{ label: '森へ', to: ['1'] }] },
        { id: '1', text: '森の中', effects: { params: ['p01:1'] }, choices: [] },
      ],
    },
  ]);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const { App } = await import('./App.js');
  const first = render(<App />);
  await screen.findByDisplayValue('試遊のセーブ');
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
  fireEvent.click(screen.getByRole('button', { name: /森へ/ }));
  fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
  let dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'セーブ' }));
  await waitFor(() => expect(within(dialog).getByText(/節 1/)).toBeTruthy());
  first.unmount();

  render(<App />);
  await screen.findByDisplayValue('試遊のセーブ');
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
  dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'ロード' }));
  expect(screen.getByText('森の中')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('1');
  expect(screen.getByLabelText<HTMLSelectElement>('編集するシーン').value).toBe('1');
});

it('resumes preview after editing without repeating effects, and discards it on project switches', async () => {
  await seedProjects([
    {
      ...emptyScenario('試遊の保持'),
      params: [{ id: 'p01', initial: 0 }],
      scenes: [
        { id: '0', text: '出発', choices: [{ label: '森へ', to: ['1'] }] },
        {
          id: '1',
          text: '森の中',
          bgm: 'forest',
          effects: { params: ['p01:1'] },
          choices: [],
        },
        { id: '2', text: '森の先', choices: [] },
      ],
    },
    emptyScenario('別の作品'),
  ]);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const persistence = await import('./store-persistence.js');
  const syncResources = vi.spyOn(persistence, 'updateProjectResourceScenarioId');
  const readResources = vi.spyOn(persistence, 'listProjectResources');
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('試遊の保持');
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
  fireEvent.click(screen.getByRole('button', { name: /森へ/ }));
  expect(screen.getByText('森の中')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  fireEvent.change(screen.getByLabelText('本文'), { target: { value: '編集後の森' } });
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  expect(screen.getByText('編集後の森')).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '音声を再生' }).checked).toBe(
    false,
  );
  expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
  expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('1');

  fireEvent.change(screen.getByLabelText('編集するシーン'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  expect(screen.getByText('編集後の森')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '現在の状態で§2へ移動' }));
  expect(screen.getByText('森の先')).toBeTruthy();
  expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
  fireEvent.click(screen.getByRole('tab', { name: 'シーン' }));
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
  expect(screen.getByText('編集後の森')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('1');
  expect(screen.getByLabelText<HTMLSelectElement>('編集するシーン').value).toBe('1');

  for (const title of ['別の作品', '試遊の保持']) {
    fireEvent.click(screen.getByRole('button', { name: '作品…' }));
    fireEvent.click(screen.getByRole('button', { name: '作品一覧を開く' }));
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }));
    await screen.findByDisplayValue(title);
    fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
    expect(container.querySelector('.pg-play-page')).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('試遊の開始BGM').value).toBe('');
  }
  await waitFor(() => expect(syncResources.mock.lastCall?.[0]).toBe('draft-project'));
  await act(async () => {
    await syncResources.mock.results.at(-1)!.value;
    await readResources.mock.results.at(-1)!.value;
  });
});

it('reflects through Export without mixing projects and locks the workspace until writing completes', async () => {
  const first = emptyScenario('連携元の作品');
  first.meta.id = 'gods';
  const second = emptyScenario('同じIDの別作品');
  second.meta.id = 'gods';
  await seedProjects([first, second]);
  let contents = JSON.stringify(first);
  let pending = '';
  let finish!: () => void;
  const closing = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const writable = {
    write: vi.fn(async (text: string) => {
      pending = text;
    }),
    close: vi.fn(async () => {
      await closing;
      contents = pending;
    }),
    abort: vi.fn(async () => {}),
  };
  const handle = {
    name: 'scenario.json',
    getFile: async () => ({ text: async () => contents }),
    requestPermission: vi.fn(async () => 'granted'),
    createWritable: vi.fn(async () => writable),
  };
  vi.stubGlobal('isSecureContext', true);
  const picker = vi.fn().mockResolvedValue([handle]);
  vi.stubGlobal('showOpenFilePicker', picker);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const persistence = await import('./store-persistence.js');
  const syncResources = vi.spyOn(persistence, 'updateProjectResourceScenarioId');
  const readResources = vi.spyOn(persistence, 'listProjectResources');
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('連携元の作品');
  fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
  fireEvent.click(screen.getByRole('button', { name: '保存先ファイルを選択…' }));
  await screen.findByText('保存先：scenario.json（ID: gods）');
  expect(writable.write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
  fireEvent.change(screen.getByLabelText('本文'), { target: { value: '反映する本文' } });
  fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
  fireEvent.click(screen.getByRole('button', { name: 'ローカルへ反映' }));
  await waitFor(() => expect(writable.close).toHaveBeenCalledOnce());
  expect(screen.getByLabelText<HTMLInputElement>('シナリオのタイトル').disabled).toBe(true);
  expect(container.querySelector('.pg-main')?.hasAttribute('inert')).toBe(true);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(container.querySelector('.pg-dialog-backdrop')!);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '閉じる' }).disabled).toBe(true);
  expect(screen.queryByText('ローカルファイルへ反映しました。')).toBeNull();
  await act(async () => {
    finish();
  });
  await screen.findByText('ローカルファイルへ反映しました。');
  expect(JSON.parse(contents).scenes[0].text).toBe('反映する本文');
  expect(container.querySelector('time')).toBeTruthy();
  expect(container.querySelector('.pg-main')?.hasAttribute('inert')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
  expect(screen.getByLabelText<HTMLTextAreaElement>('本文').value).toBe('反映する本文');

  for (const title of ['同じIDの別作品', '連携元の作品']) {
    fireEvent.click(screen.getByRole('button', { name: '作品…' }));
    fireEvent.click(screen.getByRole('button', { name: '作品一覧を開く' }));
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }));
    await screen.findByDisplayValue(title);
    fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
    expect(!!screen.queryByRole('button', { name: 'ローカルへ反映' })).toBe(
      title === '連携元の作品',
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
  }
  fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
  fireEvent.click(screen.getByRole('button', { name: '連携を解除' }));
  expect(screen.getByRole('button', { name: '保存先ファイルを選択…' })).toBeTruthy();
  expect(picker).toHaveBeenCalledOnce();
  expect(writable.write).toHaveBeenCalledOnce();
  await waitFor(() => expect(syncResources.mock.lastCall?.[0]).toBe('draft-project'));
  await act(async () => {
    await syncResources.mock.results.at(-1)!.value;
    await readResources.mock.results.at(-1)!.value;
  });
}, 15000);

it('opens and automatically links a file once, preserves its exact baseline and reflects edits', async () => {
  const original = emptyScenario('既存作品');
  original.meta.id = 'gods';
  await seedProjects([original]);
  const loaded = { ...original, meta: { ...original.meta, title: '読み込んだ作品' } };
  let contents = JSON.stringify(loaded) + '\r\n';
  const write = vi.fn(async (text: string) => {
    contents = text;
  });
  const handle = {
    name: 'scenario.json',
    getFile: vi.fn(async () => ({ text: async () => contents })),
    requestPermission: vi.fn(async () => 'granted'),
    createWritable: vi.fn(async () => ({ write, close: async () => {}, abort: async () => {} })),
  };
  let select!: (handles: (typeof handle)[]) => void;
  const picker = vi.fn<(options: unknown) => Promise<(typeof handle)[]>>(
    () =>
      new Promise<(typeof handle)[]>((resolve) => {
        select = resolve;
      }),
  );
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('showOpenFilePicker', picker);
  const confirm = vi.spyOn(window, 'confirm');
  const persistence = await import('./store-persistence.js');
  const syncResources = vi.spyOn(persistence, 'updateProjectResourceScenarioId');
  const readResources = vi.spyOn(persistence, 'listProjectResources');
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('既存作品');
  fireEvent.click(screen.getByRole('button', { name: '作品…' }));
  fireEvent.click(screen.getByRole('button', { name: 'ファイルを選択…' }));
  fireEvent.click(screen.getByRole('button', { name: 'ファイルを選択…' }));
  expect(picker).toHaveBeenCalledOnce();
  expect(picker.mock.calls[0]?.[0]).toMatchObject({
    types: [
      {
        accept: {
          'application/json': ['.json'],
          'application/xml': ['.xml'],
          'application/zip': ['.zip'],
        },
      },
    ],
  });
  expect(container.querySelector('.pg-main')?.hasAttribute('inert')).toBe(true);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  await act(async () => {
    select([handle]);
  });
  await screen.findByDisplayValue('読み込んだ作品');
  await screen.findByText(/保存先にも連携しました/);
  expect(confirm).not.toHaveBeenCalled();
  expect(handle.requestPermission).not.toHaveBeenCalled();
  expect(handle.createWritable).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('本文'), { target: { value: '一度の選択で反映' } });
  fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
  await screen.findByText('保存先：scenario.json（ID: gods）');
  fireEvent.click(screen.getByRole('button', { name: 'ローカルへ反映' }));
  await screen.findByText('ローカルファイルへ反映しました。');
  expect(JSON.parse(contents).scenes[0].text).toBe('一度の選択で反映');
  contents += '\n';
  fireEvent.click(screen.getByRole('button', { name: 'ローカルへ反映' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('alert').textContent).toContain('外部で変更');
  expect(write).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
  fireEvent.click(screen.getByRole('button', { name: '作品…' }));
  fireEvent.click(screen.getByRole('button', { name: '作品一覧を開く' }));
  fireEvent.click(await screen.findByRole('button', { name: /^既存作品/ }));
  await screen.findByDisplayValue('既存作品');
  fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
  expect(screen.queryByRole('button', { name: 'ローカルへ反映' })).toBeNull();
  await waitFor(() => expect(syncResources.mock.lastCall?.[0]).toBe('draft-project'));
  await act(async () => {
    await syncResources.mock.results.at(-1)!.value;
    await readResources.mock.results.at(-1)!.value;
  });
}, 15000);

it.each([
  ['ID未設定', 'scenario.json', JSON.stringify(emptyScenario('ID未設定')), /ID未設定のため未連携/],
  [
    '旧XML',
    'scenario.xml',
    '<scenario title="旧XML" author="作者"><scene id="0">本文</scene></scenario>',
    /変換して開きました/,
  ],
  [
    '旧JSON',
    'old.json',
    JSON.stringify({ title: '旧JSON', scenes: [{ id: '0', text: '本文' }], edges: [] }),
    /変換して開きました/,
  ],
])(
  'imports %s without linking the source file',
  async (_label, name, text, notice) => {
    await seedProjects([emptyScenario('元の作品')]);
    const handle = {
      name,
      getFile: async () => ({ text: async () => text }),
      requestPermission: vi.fn(),
      createWritable: vi.fn(),
    };
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('showOpenFilePicker', vi.fn().mockResolvedValue([handle]));
    const persistence = await import('./store-persistence.js');
    const syncResources = vi.spyOn(persistence, 'updateProjectResourceScenarioId');
    const readResources = vi.spyOn(persistence, 'listProjectResources');
    const { App } = await import('./App.js');
    render(<App />);
    await screen.findByDisplayValue('元の作品');
    fireEvent.click(screen.getByRole('button', { name: '作品…' }));
    fireEvent.click(screen.getByRole('button', { name: 'ファイルを選択…' }));
    await screen.findByText(notice);
    fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
    expect(screen.getByRole('button', { name: '保存先ファイルを選択…' })).toBeTruthy();
    expect(handle.requestPermission).not.toHaveBeenCalled();
    expect(handle.createWritable).not.toHaveBeenCalled();
    await waitFor(() => expect(syncResources.mock.calls.length).toBeGreaterThan(1));
    await act(async () => {
      await syncResources.mock.results.at(-1)!.value;
      await readResources.mock.results.at(-1)!.value;
    });
  },
  15000,
);

it.each(['cancel', 'read-error', 'invalid', 'create-error'] as const)(
  'does not attach a file to the existing work on %s',
  async (failure) => {
    await seedProjects([emptyScenario('変更しない作品')]);
    const source = emptyScenario('取り込み作品');
    source.meta.id = 'gods';
    const handle = {
      name: 'scenario.json',
      getFile: vi.fn().mockResolvedValue({
        text: async () => (failure === 'invalid' ? 'not JSON' : JSON.stringify(source)),
      }),
      requestPermission: vi.fn(),
      createWritable: vi.fn(),
    };
    if (failure === 'read-error') handle.getFile.mockRejectedValue(new Error('読み込み失敗'));
    const picker = vi.fn().mockResolvedValue([handle]);
    if (failure === 'cancel') picker.mockRejectedValue(new DOMException('取消', 'AbortError'));
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('showOpenFilePicker', picker);
    const persistence = await import('./store-persistence.js');
    const syncResources = vi.spyOn(persistence, 'updateProjectResourceScenarioId');
    const readResources = vi.spyOn(persistence, 'listProjectResources');
    const { App } = await import('./App.js');
    render(<App />);
    await screen.findByDisplayValue('変更しない作品');
    if (failure === 'create-error') {
      const save = persistence.saveScenario;
      vi.spyOn(persistence, 'saveScenario')
        .mockImplementationOnce(save)
        .mockRejectedValueOnce(new Error('作品作成失敗'));
    }
    fireEvent.click(screen.getByRole('button', { name: '作品…' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'ファイルを選択…' }));
    });
    await waitFor(() => expect(screen.queryByText('ファイルを読み込んでいます…')).toBeNull());
    if (failure !== 'cancel') {
      await screen.findByText(
        failure === 'create-error'
          ? /作品を切り替えられませんでした/
          : failure === 'read-error'
            ? /読み込み失敗/
            : /JSON/,
        { selector: '.pg-message' },
      );
    }
    if (screen.queryByRole('dialog'))
      fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.getByDisplayValue('変更しない作品')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
    expect(screen.queryByRole('button', { name: 'ローカルへ反映' })).toBeNull();
    expect(handle.createWritable).not.toHaveBeenCalled();
    await waitFor(() => expect(syncResources).toHaveBeenCalled());
    await act(async () => {
      await syncResources.mock.results.at(-1)!.value;
      await readResources.mock.results.at(-1)!.value;
    });
  },
  15000,
);

it('keeps file-input imports available without File System Access and does not auto-link them', async () => {
  await seedProjects([emptyScenario('非対応環境')]);
  const imported = emptyScenario('通常のファイル読み込み');
  imported.meta.id = 'gods';
  const file = new File([], 'scenario.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => JSON.stringify(imported) });
  vi.stubGlobal('isSecureContext', false);
  const picker = vi.fn();
  vi.stubGlobal('showOpenFilePicker', picker);
  const persistence = await import('./store-persistence.js');
  const syncResources = vi.spyOn(persistence, 'updateProjectResourceScenarioId');
  const readResources = vi.spyOn(persistence, 'listProjectResources');
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('非対応環境');
  fireEvent.click(screen.getByRole('button', { name: '作品…' }));
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
  await screen.findByDisplayValue('通常のファイル読み込み');
  fireEvent.click(screen.getByRole('button', { name: 'エクスポート…' }));
  expect(screen.getByText(/この環境では利用できません/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'ローカルへ反映' })).toBeNull();
  expect(picker).not.toHaveBeenCalled();
  await waitFor(() => expect(syncResources.mock.calls.length).toBeGreaterThan(1));
  await act(async () => {
    await syncResources.mock.results.at(-1)!.value;
    await readResources.mock.results.at(-1)!.value;
  });
}, 15000);

it('imports a standard ZIP with its media as a new project', async () => {
  await seedProjects([emptyScenario('現在の作品')]);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:imported-resource');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const imported = emptyScenario('ZIPから読み込んだ作品');
  imported.meta.id = 'zip-work';
  imported.meta.bgm = { main: 'theme' };
  imported.scenes[0]!.text = '![森](tree.png)';
  const archive = zipSync({
    'zip-work/scenario.json': strToU8(JSON.stringify(imported)),
    'zip-work/capture/tree.png': strToU8('image'),
    'zip-work/bgm/theme.mp3': strToU8('audio'),
  });
  const file = new File([archive], 'zip-work.zip', { type: 'application/zip' });
  const { App } = await import('./App.js');
  const { container } = render(<App />);
  await screen.findByDisplayValue('現在の作品');
  fireEvent.click(screen.getByRole('button', { name: '作品…' }));
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });

  await screen.findByDisplayValue('ZIPから読み込んだ作品');
  expect(screen.getByText('zip-work.zip を素材と一緒に開きました')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: /素材/ }));
  await screen.findByText('登録済み · tree.png');
  await screen.findByText('登録済み · theme.mp3');
  fireEvent.click(screen.getByRole('tab', { name: '試遊' }));
  fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
  await screen.findByAltText('森');
  expect(screen.getByAltText<HTMLImageElement>('森').getAttribute('src')).toBe(
    'blob:imported-resource',
  );
  expect(container.querySelector('audio')?.getAttribute('src')).toContain('blob:');
});
