// @vitest-environment jsdom
import { emptyGlobalState, GLOBAL_SAVE_KEY, newGameState } from '@stext/core';
import type { Scenario } from '@stext/schema';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyPreviewStartOverrides, TestPlay, type PreviewRun } from './TestPlay.js';
import { loadPreviewSave, saveScenario, writePreviewSave } from './store-persistence.js';

const scenario: Scenario = {
  format: 'stext/2',
  meta: { id: 'preview', title: 'Preview' },
  items: [],
  flags: [],
  params: [],
  enemies: [],
  results: [],
  groups: [],
  licence: [],
  scenes: [{ id: '0', text: '${result?past}:${result_rate?past}', choices: [] }],
};

const pastScenario: Scenario = {
  ...scenario,
  meta: { id: 'past', title: '過去の作品' },
  results: [
    { id: 'r01', name: '最初の実績' },
    { id: 'r02', name: '二つ目の実績' },
  ],
};

const stateScenario: Scenario = {
  format: 'stext/2',
  meta: { id: 'state-preview', title: 'State preview' },
  items: [{ id: 'i01', name: '鍵' }],
  flags: [{ id: 'f01', text: '扉を調べた' }],
  params: [{ id: 'p01', text: '暗号', initial: 0 }],
  enemies: [],
  results: [],
  groups: [],
  licence: [],
  scenes: [
    {
      id: '0',
      text: '開始',
      choices: [
        {
          label: '条件を満たした分岐',
          to: ['1'],
          if: {
            all: [{ item: 'i01' }, { flag: 'f01' }, { param: 'p01', eq: 7 }, { stars: [1] }],
          },
        },
      ],
    },
    { id: '1', text: '成功', choices: [] },
  ],
};

function playProps(scenario: Scenario) {
  return {
    projectId: 'preview-project',
    scenario,
    startScene: undefined,
    onSceneChange: vi.fn(),
    startOverrides: emptyPreviewStartOverrides(scenario),
    onStartOverridesChange: vi.fn(),
    onClearStartOverrides: vi.fn(),
    resourceUrls: {},
    scenarioResultTotals: new Map<string, number>(),
    scenarioIndexError: null,
    publishedScenarios: [],
    scenarioIndexReady: true,
    otherScenarioResults: {},
    onOtherScenarioResultsChange: vi.fn(),
    initialRun: null,
    onRunChange: vi.fn(),
    audioEnabled: true,
    onAudioEnabledChange: vi.fn(),
  };
}

const progressScenario: Scenario = {
  ...stateScenario,
  scenes: [
    { id: '0', text: '開始', choices: [{ label: '次へ', to: ['1'] }] },
    {
      id: '1',
      text: '到着',
      bgm: 'forest',
      effects: {
        items: ['i01'],
        flags: ['f01'],
        params: ['p01:1'],
        stars: [2, 0, 0, 0, 0, 0, 0],
        hp: -1,
      },
      choices: [],
    },
    { id: '2', text: '寄り道', choices: [] },
    { id: '3', text: '街', bgm: '@town01', choices: [] },
    { id: '4', text: '終わり', end: 'happy', choices: [] },
  ],
};

const combatScenario: Scenario = {
  ...scenario,
  meta: {
    id: 'combat-preview',
    title: 'Combat preview',
    bgm: { main: '@none' },
  },
  items: [{ id: 'i01', name: '薬草' }],
  enemies: [
    {
      id: 'm01',
      name: '魔物',
      attack: 'physics',
      func: 'L',
      funcOpp: '999',
      hp: 10,
      drop: 'item/i01/薬草',
    },
  ],
  scenes: [{ id: '0', text: '戦闘', enemies: ['m01'], choices: [] }],
};

const itemMagicScenario: Scenario = {
  ...combatScenario,
  items: [{ id: 'i01', name: '薬草', text: '傷が癒えた。', target: 'hp', effect: '10' }],
  scenes: [
    {
      id: '0',
      text: '休息',
      choices: [],
      effects: { items: ['i01'], hp: -30 },
    },
  ],
};

function RetainedPreview({
  startScene,
  onRunChange = () => {},
  playable = progressScenario,
}: {
  startScene?: string;
  onRunChange?: (run: PreviewRun) => void;
  playable?: Scenario;
}) {
  const [run, setRun] = useState<PreviewRun | null>(null);
  const [overrides, setOverrides] = useState(() => emptyPreviewStartOverrides(playable));
  const [visible, setVisible] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [callbacks] = useState(() => playProps(progressScenario));
  return (
    <>
      <button type="button" onClick={() => setVisible((current) => !current)}>
        試遊タブ切り替え
      </button>
      {visible && (
        <TestPlay
          {...callbacks}
          audioEnabled={audioEnabled}
          onAudioEnabledChange={setAudioEnabled}
          scenario={playable}
          initialRun={run}
          onRunChange={(next) => {
            setRun(next);
            onRunChange(next);
          }}
          startScene={startScene}
          startOverrides={overrides}
          onStartOverridesChange={setOverrides}
          onClearStartOverrides={() => setOverrides(emptyPreviewStartOverrides(playable))}
        />
      )}
    </>
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('TestPlay', () => {
  it('saves the current state and restores it without repeating effects or rolling back achievements', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const playable: Scenario = {
      ...progressScenario,
      results: [{ id: 'r01', name: '寄り道の実績' }],
      scenes: progressScenario.scenes.map((scene) =>
        scene.id === '2' ? { ...scene, effects: { result: 'r01' } } : scene,
      ),
    };
    await saveScenario('preview-project', playable);
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { rerender } = render(<RetainedPreview playable={playable} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    const savedState = onRunChange.mock.lastCall![0].state;
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    const dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'セーブ' }));
    await waitFor(() => expect(within(dialog).getByText(/節 1/)).toBeTruthy());
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));

    rerender(<RetainedPreview playable={playable} startScene="2" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§2へ移動' }));
    expect(onRunChange.mock.lastCall![0].global.results['state-preview']).toContain('r01');
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    const loadDialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(loadDialog).findByRole('button', { name: 'ロード' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const loaded = onRunChange.mock.lastCall![0];
    expect(loaded.state).toEqual(savedState);
    expect(loaded.global.results['state-preview']).toContain('r01');
    expect(loaded.previous).toBeUndefined();
    expect(screen.queryByRole('button', { name: '直前のシーンからやり直す' })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('1');
  });

  it('loads before starting and warns after edits without applying a missing scene', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await saveScenario('preview-project', progressScenario);
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const first = render(<RetainedPreview onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    const savedState = onRunChange.mock.lastCall![0].state;
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    let dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'セーブ' }));
    await waitFor(() => expect(within(dialog).getByText(/節 1/)).toBeTruthy());
    first.unmount();

    const global = { ...emptyGlobalState(), results: { past: ['r01'] } };
    localStorage.setItem(GLOBAL_SAVE_KEY, JSON.stringify(global));
    const changed: Scenario = {
      ...progressScenario,
      meta: { ...progressScenario.meta, title: '変更後' },
    };
    const second = render(<RetainedPreview playable={changed} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    confirm.mockReturnValueOnce(false);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'ロード' }));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('古い可能性'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'ロード' }));
    expect(onRunChange.mock.lastCall![0].state).toEqual(savedState);
    expect(onRunChange.mock.lastCall![0].global.results.past).toEqual(['r01']);
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBe(JSON.stringify(global));

    const missing: Scenario = {
      ...changed,
      scenes: changed.scenes.filter((scene) => scene.id !== '1'),
    };
    second.rerender(<RetainedPreview playable={missing} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'ロード' }));
    expect(within(dialog).getByRole('alert').textContent).toContain(
      '保存されたシーンがシナリオにありません',
    );
    expect(await loadPreviewSave('preview-project')).not.toBeNull();
  });

  it('resets battle state when loading the same scene', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await saveScenario('preview-project', combatScenario);
    render(<RetainedPreview playable={combatScenario} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    let dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'セーブ' }));
    await waitFor(() => expect(within(dialog).getByText(/節 0/)).toBeTruthy());
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));
    const enemy = screen.getByRole('region', { name: '敵：魔物' });
    fireEvent.click(within(enemy).getByRole('button', { name: '攻撃する' }));
    expect(enemy.querySelector('.enemy-hp b')?.textContent).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'ロード' }));
    expect(
      screen.getByRole('region', { name: '敵：魔物' }).querySelector('.enemy-hp b')?.textContent,
    ).toBe('10');
  });

  it('applies selected external achievements when loading before a preview starts', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(pastScenario), { status: 200 }),
    );
    const savedGlobal = JSON.stringify({ ...emptyGlobalState(), results: { past: ['r01'] } });
    localStorage.setItem(GLOBAL_SAVE_KEY, savedGlobal);
    await saveScenario('preview-project', scenario);
    await writePreviewSave(
      'preview-project',
      {
        projectId: 'preview-project',
        savedAt: '2026-11-09T12:00:00Z',
        scenarioJson: JSON.stringify(scenario),
        state: newGameState(() => 0),
      },
      null,
    );
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(
      <TestPlay
        {...playProps(scenario)}
        onRunChange={onRunChange}
        publishedScenarios={[{ id: 'past', title: '過去の作品' }]}
        otherScenarioResults={{ past: ['r02'] }}
      />,
    );
    await screen.findByText('過去の作品: 二つ目の実績');
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    const dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'ロード' }));
    expect(onRunChange.mock.lastCall![0].global.results.past).toEqual(['r01', 'r02']);
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBe(savedGlobal);
  });

  it('confirms overwrite and deletion and allows loading after an ending', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await saveScenario('preview-project', progressScenario);
    const rendered = render(<RetainedPreview />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    let dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'セーブ' }));
    await waitFor(() => expect(within(dialog).getByText(/節 0/)).toBeTruthy());
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));

    rendered.rerender(<RetainedPreview startScene="4" />);
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§4へ移動' }));
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    const load = await within(dialog).findByRole('button', { name: 'ロード' });
    expect(within(dialog).queryByRole('button', { name: 'セーブ' })).toBeNull();
    fireEvent.click(load);
    expect(screen.getByText('開始')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    dialog = screen.getByRole('dialog', { name: '試遊のセーブ／ロード' });
    const saveButton = await within(dialog).findByRole('button', { name: 'セーブ' });
    confirm.mockReturnValueOnce(false);
    fireEvent.click(saveButton);
    expect((await loadPreviewSave('preview-project'))?.state.scene).toBe('0');
    fireEvent.click(saveButton);
    await waitFor(() => expect(within(dialog).getByText(/節 1/)).toBeTruthy());
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(dialog).getByRole('button', { name: '削除' }));
    expect(await loadPreviewSave('preview-project')).not.toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: '削除' }));
    await waitFor(() => expect(within(dialog).getByText('空き')).toBeTruthy());
    expect(await loadPreviewSave('preview-project')).toBeNull();
  });

  it('applies a saved global start bonus to the preview without changing the saved global state', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const savedGlobal = JSON.stringify({
      items: ['gi01'],
      results: {},
      bgm: true,
      panel: true,
    });
    localStorage.setItem(GLOBAL_SAVE_KEY, savedGlobal);
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<TestPlay {...playProps(scenario)} onRunChange={onRunChange} />);

    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    expect(onRunChange.mock.lastCall?.[0].state.stars[0]).toBe(5);
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBe(savedGlobal);
  });

  it('discards canceled status edits without changing the preview state', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<TestPlay {...playProps(scenario)} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    onRunChange.mockClear();

    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    fireEvent.click(panel.getByRole('button', { name: 'ステータスを編集' }));
    fireEvent.change(panel.getByLabelText('HP'), { target: { value: '1' } });
    fireEvent.click(panel.getByRole('button', { name: 'やめる' }));

    expect(onRunChange).not.toHaveBeenCalled();
    expect(panel.getByRole('button', { name: 'ステータスを編集' })).toBeTruthy();
  });

  it('moves visible inputs into the action tab and keeps their separate values while switching tabs', () => {
    const playable: Scenario = {
      ...stateScenario,
      scenes: [
        {
          id: '0',
          text: '${input?0} / ${input?0} / ${input?p01} / %secret%${input?1}%/%',
          dice: '6:2',
          choices: [],
        },
      ],
    };
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<TestPlay {...playProps(playable)} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    const [first, second, param] = panel.getAllByRole<HTMLInputElement>('textbox');
    expect(panel.getByText('暗号').tagName).toBe('LABEL');
    expect(panel.getByRole('textbox', { name: '暗号' })).toBe(param);
    expect(screen.getAllByRole('button', { name: 'シーン操作で入力' })).toHaveLength(3);
    fireEvent.change(first!, { target: { value: '5' } });
    fireEvent.change(param!, { target: { value: '8' } });
    expect(second?.value).toBe('0');
    expect(onRunChange.mock.lastCall?.[0].state.params['p01']).toBe(8);
    fireEvent.click(panel.getByRole('tab', { name: '状態' }));
    expect(panel.queryByRole('button', { name: 'ダイスを振る' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'シーン操作で入力' })[1]!);
    expect(document.activeElement).toBe(second);
    expect(first?.value).toBe('5');
    expect(panel.getAllByRole('button', { name: 'ダイスを振る' })).toHaveLength(1);
  });

  it('shows only the configured dice controls in an enemyless scene', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const diceScenario: Scenario = {
      ...scenario,
      scenes: [{ id: '0', text: '渡河', dice: '8:2', choices: [{ label: '次へ', to: ['0'] }] }],
    };
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<TestPlay {...playProps(diceScenario)} onRunChange={onRunChange} resourceUrls={{}} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    expect(screen.getAllByRole('img', { name: /ダイス/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'ダイスを振る' })).toBeTruthy();
    expect(screen.queryByLabelText('ダメージ倍率')).toBeNull();
    expect(screen.queryByRole('button', { name: '敵の攻撃' })).toBeNull();
    expect(screen.queryByRole('region', { name: /敵：/ })).toBeNull();
    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    expect(panel.getByRole('button', { name: 'ダイスを振る' })).toBeTruthy();
    expect(panel.queryByRole('button', { name: /次へ/ })).toBeNull();
    expect(panel.getByRole('tab', { name: '魔法' })).toBeTruthy();
    expect(panel.getByRole('tab', { name: '持ち物' })).toBeTruthy();

    const callsBeforeReroll = onRunChange.mock.calls.length;
    const stateBeforeReroll = onRunChange.mock.lastCall?.[0].state;
    fireEvent.click(screen.getByRole('button', { name: 'ダイスを振る' }));
    expect(onRunChange).toHaveBeenCalledTimes(callsBeforeReroll);
    expect(onRunChange.mock.lastCall?.[0].state).toEqual(stateBeforeReroll);
  });

  it('does not show dice controls in an enemyless scene without a dice setting', () => {
    render(<TestPlay {...playProps(scenario)} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(screen.queryByRole('button', { name: 'ダイスを振る' })).toBeNull();
    expect(screen.queryByRole('tab', { name: '操作' })).toBeNull();
    expect(
      within(screen.getByRole('region', { name: '試遊の状態と操作' }))
        .getAllByRole('tab')
        .map((tab) => tab.textContent?.trim()),
    ).toEqual(['状態', '魔法', '持ち物']);
  });

  it('supports combat actions without saving preview results', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { container } = render(
      <TestPlay
        {...playProps(combatScenario)}
        onRunChange={onRunChange}
        resourceUrls={{ 'bgm/se/dice.mp3': 'blob:dice' }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    expect(panel.getAllByRole('tab').map((tab) => tab.textContent?.trim())).toEqual([
      '状態',
      '操作',
      '魔法',
      '持ち物',
    ]);
    const enemyElement = panel.getByRole('region', { name: '敵：魔物' });
    const enemy = within(enemyElement);
    const status = panel.getByRole('group', { name: '簡易ステータス' });
    expect(enemyElement.querySelector('.enemy-hp b')?.textContent).toBe('10');
    expect(screen.getAllByRole('img', { name: /ダイス/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'ダイスを振る' }));
    expect(container.querySelector('audio')?.getAttribute('src')).toBe('blob:dice');
    const initialHp = Number(onRunChange.mock.lastCall?.[0].state.chara.hp);
    fireEvent.click(enemy.getByRole('button', { name: '敵の攻撃' }));
    expect(Number(onRunChange.mock.lastCall?.[0].state.chara.hp)).toBeLessThan(initialHp);
    expect(status.textContent).toContain(`HP ${onRunChange.mock.lastCall?.[0].state.chara.hp}`);
    expect(panel.getByRole('status').textContent).toContain('現在値：');
    fireEvent.click(enemy.getByRole('button', { name: '攻撃する' }));
    expect(enemyElement.querySelector('.enemy-hp b')?.textContent).toBe('0');
    expect(enemy.getByRole('button', { name: '攻撃する' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(enemy.getByRole('button', { name: '戦利品：薬草' }));
    expect(enemy.getByRole('button', { name: '薬草（取得済み）' })).toBeTruthy();
    expect(onRunChange.mock.lastCall?.[0].state.items).toEqual(['i01']);
    expect(screen.getByText('薬草を手に入れた。')).toBeTruthy();
    expect(localStorage.getItem('combat-preview')).toBeNull();
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBeNull();
  });

  it('uses magic and items in noncombat scenes through the preview engine only', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<TestPlay {...playProps(itemMagicScenario)} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    expect(panel.getAllByRole('tab').map((tab) => tab.textContent?.trim())).toEqual([
      '状態',
      '魔法',
      '持ち物',
    ]);
    fireEvent.click(panel.getByRole('tab', { name: '状態' }));
    expect(panel.queryByText(/アイテム：|フラグ：|星：/)).toBeNull();
    fireEvent.click(panel.getByRole('button', { name: 'ステータスを編集' }));
    fireEvent.change(panel.getByLabelText('木星'), { target: { value: '3' } });
    fireEvent.change(panel.getByLabelText('土星'), { target: { value: '3' } });
    fireEvent.click(panel.getByRole('button', { name: '確定' }));
    const beforeMagic = onRunChange.mock.lastCall?.[0];
    if (!beforeMagic) throw new Error('試遊の開始状態がありません');

    fireEvent.click(panel.getByRole('tab', { name: '魔法' }));
    const heal = panel.getByText('HEAL').closest('li');
    if (!heal) throw new Error('HEAL の項目がありません');
    fireEvent.click(within(heal).getByRole('button', { name: '唱える' }));

    const afterMagic = onRunChange.mock.lastCall?.[0];
    if (!afterMagic) throw new Error('魔法の結果がありません');
    expect(afterMagic.state.chara.hp).toBe(beforeMagic.state.chara.hp + 15);
    expect(afterMagic.state.stars[3]).toBe(beforeMagic.state.stars[3]! - 1);
    expect(afterMagic.state.stars[5]).toBe(beforeMagic.state.stars[5]! - 1);
    expect(afterMagic.state.ellapsed_scene).toBe(beforeMagic.state.ellapsed_scene);
    expect(afterMagic.log[0]).toBe('HEAL を唱えた。');

    fireEvent.click(panel.getByRole('tab', { name: '持ち物' }));
    fireEvent.click(panel.getByRole('button', { name: '薬草を使う' }));

    const afterItem = onRunChange.mock.lastCall?.[0];
    if (!afterItem) throw new Error('アイテム使用の結果がありません');
    expect(afterItem.state.chara.hp).toBe(afterMagic.state.chara.hp + 10);
    expect(afterItem.state.items).not.toContain('i01');
    expect(afterItem.state.ellapsed_scene).toBe(beforeMagic.state.ellapsed_scene);
    expect(afterItem.log.slice(0, 2)).toEqual(['薬草を使った。', '傷が癒えた。']);
    expect(localStorage.getItem('combat-preview')).toBeNull();
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBeNull();
  });

  it('does not offer casting when the preview state lacks the required stars', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<TestPlay {...playProps(itemMagicScenario)} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    fireEvent.click(panel.getByRole('tab', { name: '魔法' }));

    const heal = panel.getByText('HEAL').closest('li');
    if (!heal) throw new Error('HEAL の項目がありません');
    expect(within(heal).queryByRole('button', { name: '唱える' })).toBeNull();
    expect(onRunChange.mock.lastCall?.[0].log).not.toContain('HEAL を唱えた。');
  });

  it('resets battle-only state when the preview tab is reopened', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const multiScenario: Scenario = {
      ...combatScenario,
      enemies: [...combatScenario.enemies, { id: 'm02', name: '魔物2' }],
      scenes: [{ id: '0', text: '戦闘', enemies: ['m01', 'm02'], choices: [] }],
    };
    function CombatPreview() {
      const [run, setRun] = useState<PreviewRun | null>(null);
      const [visible, setVisible] = useState(true);
      const [callbacks] = useState(() => playProps(multiScenario));
      return (
        <>
          <button type="button" onClick={() => setVisible((current) => !current)}>
            試遊タブ切り替え
          </button>
          {visible && (
            <TestPlay {...callbacks} initialRun={run} onRunChange={setRun} resourceUrls={{}} />
          )}
        </>
      );
    }

    render(<CombatPreview />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const enemyElement = screen.getByRole('region', { name: '敵：魔物' });
    const enemy = within(enemyElement);
    const initialHp = enemyElement.querySelector('.enemy-hp b')?.textContent;
    fireEvent.click(enemy.getByRole('button', { name: '攻撃する' }));
    expect(enemyElement.querySelector('.enemy-hp b')?.textContent).toBe('0');
    expect(screen.getByText('999 Hit!')).toBeTruthy();
    fireEvent.click(enemy.getByRole('checkbox'));
    expect(enemy.getByRole('button', { name: '魔物の詳細を開く' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));

    const reopenedEnemyElement = screen.getByRole('region', { name: '敵：魔物' });
    const reopenedEnemy = within(reopenedEnemyElement);
    expect(reopenedEnemyElement.querySelector('.enemy-hp b')?.textContent).toBe(initialHp);
    expect(reopenedEnemy.getByRole('button', { name: '攻撃する' }).hasAttribute('disabled')).toBe(
      false,
    );
    expect(reopenedEnemy.queryByRole('button', { name: '魔物の詳細を開く' })).toBeNull();
    expect((reopenedEnemy.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });

  const soundScenario: Scenario = {
    ...scenario,
    meta: { ...scenario.meta, bgm: { main: '@none' } },
    scenes: [
      {
        id: '0',
        text: '音のある場面',
        se: 'bell',
        choices: [
          { label: '次の音へ', to: ['1'] },
          { label: '同じ場面へ', to: ['0'] },
          { label: '戻る', to: ['90000'] },
        ],
      },
      { id: '1', text: '次の場面', se: 'bell', choices: [{ label: '静かな場面へ', to: ['2'] }] },
      { id: '2', text: '静かな場面', choices: [] },
    ],
  };

  it('plays sound effects once per entry, including the same sound and same scene', () => {
    const { container, rerender } = render(
      <TestPlay {...playProps(soundScenario)} resourceUrls={{ 'bgm/se/bell.mp3': 'blob:bell' }} />,
    );
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const audio = container.querySelector('audio')!;
    expect(audio.getAttribute('src')).toBe('blob:bell');
    expect(audio.loop).toBe(false);
    expect(audio.controls).toBe(false);
    expect(audio.volume).toBe(0.9);
    expect(play).toHaveBeenCalledTimes(1);
    audio.currentTime = 3;
    fireEvent.click(screen.getByRole('button', { name: /同じ場面へ/ }));
    expect(play).toHaveBeenCalledTimes(2);
    expect(audio.currentTime).toBe(0);
    fireEvent.click(
      within(screen.getByRole('navigation', { name: '選択肢' })).getByRole('button', {
        name: /戻る/,
      }),
    );
    expect(play).toHaveBeenCalledTimes(2);
    rerender(
      <TestPlay {...playProps(soundScenario)} resourceUrls={{ 'bgm/se/bell.mp3': 'blob:bell' }} />,
    );
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /次の音へ/ }));
    expect(play).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('button', { name: /静かな場面へ/ }));
    expect(container.querySelector('audio')).toBeNull();
    expect(pause).toHaveBeenCalledTimes(3);
  });

  it('stops effects when muted or hidden, without replaying on enable or tab return', () => {
    const { container } = render(<RetainedPreview playable={soundScenario} />);
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/se/bell.mp3');
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    expect(pause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /次の音へ/ }));
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(pause).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(play).toHaveBeenCalledTimes(3);
  });

  it('retries blocked effects and cancels pending retries when leaving the scene', async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    const { container } = render(<TestPlay {...playProps(soundScenario)} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    await screen.findByText(/効果音の自動再生が制限/);
    fireEvent.keyDown(container.querySelector('.pg-play')!, { key: 'Enter' });
    await waitFor(() => expect(screen.queryByText(/効果音の自動再生が制限/)).toBeNull());
    expect(play).toHaveBeenCalledTimes(2);
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    fireEvent.click(screen.getByRole('button', { name: /次の音へ/ }));
    await screen.findByText(/効果音の自動再生が制限/);
    fireEvent.click(screen.getByRole('button', { name: /静かな場面へ/ }));
    fireEvent.keyDown(container.querySelector('.pg-play')!, { key: 'Enter' });
    expect(play).toHaveBeenCalledTimes(3);
  });

  it('reports effect playback errors and does not retry after leaving the preview', async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValueOnce(new DOMException('missing effect', 'NotSupportedError'));
    const { unmount } = render(<TestPlay {...playProps(soundScenario)} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    await screen.findByText(/効果音を再生できませんでした：.*missing effect/);
    unmount();
    fireEvent.click(document);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('clears blocked effect notices and retries when muted', async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    const { container } = render(<RetainedPreview playable={soundScenario} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    await screen.findByText(/効果音の自動再生が制限/);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    fireEvent.keyDown(container.querySelector('.pg-play')!, { key: 'Enter' });
    expect(screen.queryByText(/効果音の自動再生が制限/)).toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('mutes and stops BGM and effects together', () => {
    const { unmount } = render(
      <RetainedPreview
        playable={{ ...soundScenario, meta: { ...soundScenario.meta, bgm: { main: 'forest' } } }}
      />,
    );
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    expect(pause).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    expect(play).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('button', { name: /次の音へ/ }));
    expect(play).toHaveBeenCalledTimes(4);
    unmount();
    expect(pause).toHaveBeenCalledTimes(4);
  });

  it('autoplays registered BGM, keeps the same track, switches tracks and stops on silence', () => {
    const playable: Scenario = {
      ...scenario,
      scenes: [
        { id: '0', text: '開始', bgm: 'forest', choices: [{ label: '次へ', to: ['1'] }] },
        { id: '1', text: '続き', choices: [{ label: '街へ', to: ['2'] }] },
        { id: '2', text: '街', bgm: '@town01', choices: [{ label: '無音へ', to: ['3'] }] },
        { id: '3', text: '静寂', bgm: '@none', choices: [] },
      ],
    };
    const { container, unmount } = render(
      <TestPlay {...playProps(playable)} resourceUrls={{ 'bgm/forest.mp3': 'blob:forest' }} />,
    );
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const audio = container.querySelector('audio')!;
    expect(audio.getAttribute('src')).toBe('blob:forest');
    expect(audio.loop).toBe(true);
    expect(audio.controls).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    expect(container.querySelector('audio')).toBe(audio);
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /街へ/ }));
    expect(audio.getAttribute('src')).toContain('/bgm/town01.mp3');
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /無音へ/ }));
    expect(container.querySelector('audio')).toBeNull();
    expect(pause).toHaveBeenCalledTimes(2);
    unmount();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('stops outside the preview tab and retains the BGM switch when returning', () => {
    render(<RetainedPreview />);
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent(document, new Event('visibilitychange'));
    expect(pause).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(pause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    expect(pause).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '音声を再生' }).checked).toBe(
      false,
    );
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    expect(play).toHaveBeenCalledTimes(3);
  });

  it.each(['click', 'keydown'])(
    'retries blocked autoplay on %s and clears its notice',
    async (event) => {
      const play = vi.mocked(HTMLMediaElement.prototype.play);
      play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
      const { container } = render(<TestPlay {...playProps(scenario)} />);
      fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
      await screen.findByText(/BGMの自動再生が制限/);
      fireEvent(container.querySelector('.pg-play')!, new Event(event, { bubbles: true }));
      await waitFor(() => expect(screen.queryByText(/BGMの自動再生が制限/)).toBeNull());
      expect(play).toHaveBeenCalledTimes(2);
      fireEvent(container.querySelector('.pg-play')!, new Event(event, { bubbles: true }));
      expect(play).toHaveBeenCalledTimes(2);
    },
  );

  it('cancels blocked autoplay retries on mute and unmount', async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValue(new DOMException('blocked', 'NotAllowedError'));
    render(<RetainedPreview />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    await screen.findByText(/BGMの自動再生が制限/);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox', { name: '音声を再生' }));
    await screen.findByText(/BGMの自動再生が制限/);
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('ignores a stale rejected request after leaving the preview', async () => {
    let rejectPlay: (error: unknown) => void = () => {};
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectPlay = reject;
        }),
    );
    const { unmount } = render(<TestPlay {...playProps(scenario)} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    unmount();
    rejectPlay(new DOMException('blocked', 'NotAllowedError'));
    await Promise.resolve();
    fireEvent.click(document);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('reports playback failures without scheduling autoplay retries', async () => {
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    play.mockRejectedValueOnce(new DOMException('missing audio', 'NotSupportedError'));
    render(<TestPlay {...playProps(scenario)} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    await screen.findByText(/BGMを再生できませんでした：.*missing audio/);
    fireEvent.click(document);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('disables the start BGM override in group mode and shows the selected source', async () => {
    const groupedScenario: Scenario = {
      ...progressScenario,
      groups: [{ title: '森', start: '0', end: '1', bgm: 'forest' }],
    };
    render(<TestPlay {...playProps(groupedScenario)} />);
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: '試遊の開始BGM' });
    expect(select.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    await waitFor(() => expect(screen.getByText(/現在のBGM：forest/)).toBeTruthy());
    expect(screen.getByText(/所属グループの指定/)).toBeTruthy();
  });

  it('offers referenced and registered BGM without effects or duplicate resource paths', () => {
    const configuredScenario: Scenario = {
      ...progressScenario,
      meta: { ...progressScenario.meta, bgm: { main: '@field01' } },
    };
    const { rerender } = render(
      <TestPlay
        {...playProps(configuredScenario)}
        resourceUrls={{
          'bgm/forest.mp3': 'blob:forest',
          'bgm/unused.ogg': 'blob:unused',
          'bgm/se/click.mp3': 'blob:effect',
          'capture/image.png': 'blob:image',
        }}
      />,
    );
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: '試遊の開始BGM' });
    expect(Array.from(select.options, (option) => option.value)).toEqual([
      '',
      '@none',
      '@field01',
      'forest',
      '@town01',
      'unused.ogg',
    ]);
    rerender(
      <TestPlay
        {...playProps(configuredScenario)}
        startOverrides={{ ...emptyPreviewStartOverrides(configuredScenario), bgm: 'previous' }}
      />,
    );
    expect(select.value).toBe('previous');
    expect(Array.from(select.options, (option) => option.value)).not.toContain('unused.ogg');
  });

  it('restores all progress and BGM without repeating scene effects or saving it', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { container } = render(<RetainedPreview startScene="2" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    const run = onRunChange.mock.lastCall![0];
    expect(run.state).toMatchObject({
      scene: '1',
      ellapsed_scene: 2,
      items: ['i01'],
      flags: ['f01'],
      params: { p01: 1 },
      stars: [2, 0, 0, 0, 0, 0, 0],
      bgm: 'forest',
    });
    onRunChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(screen.getByText('到着')).toBeTruthy();
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
    expect(onRunChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLInputElement>('試遊アイテム 鍵').checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('試遊フラグ f01').checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('1');
    expect(screen.getByLabelText<HTMLInputElement>('試遊の開始BGM').value).toBe('forest');
    fireEvent.click(screen.getByRole('button', { name: '状態をクリア' }));
    expect(screen.getByLabelText<HTMLInputElement>('試遊の開始BGM').value).toBe('');
    expect(screen.getByText('到着')).toBeTruthy();
    expect(onRunChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(screen.getByLabelText<HTMLSelectElement>('試遊の開始BGM').value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§2へ移動' }));
    expect(onRunChange.mock.lastCall![0]).toEqual({
      global: run.global,
      log: run.log,
      state: { ...run.state, scene: '2', ellapsed_scene: 3 },
      previous: { state: run.state, global: run.global, log: run.log },
    });
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBeNull();
    expect(localStorage.getItem('state-preview')).toBeNull();
  });

  it('automatically reflects ending effects and restores the entire pre-ending snapshot once', () => {
    const playable: Scenario = {
      ...progressScenario,
      results: [{ id: 'r01', name: '失敗', level: 1 }],
      scenes: [
        ...progressScenario.scenes.map((scene) =>
          scene.id === '1'
            ? {
                ...scene,
                choices: [
                  { label: '危険な道', to: ['5'] },
                  { label: '安全な道', to: ['2'] },
                ],
              }
            : scene,
        ),
        {
          id: '5',
          text: '失敗した',
          end: 'bad',
          effects: {
            items: ['-i01'],
            params: ['p01:3'],
            hp: -5,
            stars: [-1, 0, 0, 0, 0, 0, 0],
            result: 'r01',
          },
          choices: [],
        },
      ],
    };
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { container } = render(<RetainedPreview playable={playable} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(screen.queryByRole('button', { name: '直前のシーンからやり直す' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    const beforeEnding = onRunChange.mock.lastCall![0];
    fireEvent.click(screen.getByRole('button', { name: /危険な道/ }));
    expect(onRunChange.mock.lastCall![0].state.isEnded).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('試遊アイテム 鍵').checked).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('4');
    expect(screen.getByLabelText<HTMLSelectElement>('試遊の開始BGM').value).toBe('bad');
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
    const restored = onRunChange.mock.lastCall![0];
    expect(restored).toEqual({
      state: beforeEnding.state,
      global: beforeEnding.global,
      log: beforeEnding.log,
    });
    expect(screen.getByLabelText<HTMLInputElement>('試遊アイテム 鍵').checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('1');
    expect(screen.getByLabelText<HTMLSelectElement>('試遊の開始BGM').value).toBe('forest');
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
    expect(screen.queryByRole('button', { name: '直前のシーンからやり直す' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /危険な道/ }));
    fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
    expect(onRunChange.mock.lastCall![0]).toEqual(restored);
    fireEvent.click(screen.getByRole('button', { name: /安全な道/ }));
    expect(screen.getByText('寄り道')).toBeTruthy();
    expect(onRunChange.mock.lastCall![0].state.isEnded).toBe(false);
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBeNull();
  });

  it('uses manually edited start settings and resets retry history on a fresh start', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<RetainedPreview onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    fireEvent.change(screen.getByLabelText('試遊パラメーター p01'), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('7');
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(onRunChange.mock.lastCall![0].state.params.p01).toBe(7);
    expect(screen.queryByRole('button', { name: '直前のシーンからやり直す' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '状態をクリア' }));
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(onRunChange.mock.lastCall![0].state).toMatchObject({
      items: [],
      flags: [],
      params: {},
      bgm: '',
    });
  });

  it('does not overwrite manual settings or retry history after a rejected choice', () => {
    const playable: Scenario = {
      ...progressScenario,
      scenes: progressScenario.scenes.map((scene) =>
        scene.id === '1'
          ? { ...scene, choices: [{ label: '存在しない道', to: ['missing'] }] }
          : scene,
      ),
    };
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<RetainedPreview playable={playable} onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const start = onRunChange.mock.lastCall![0];
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    fireEvent.change(screen.getByLabelText('試遊パラメーター p01'), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: /存在しない道/ }));
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('7');
    expect(onRunChange.mock.lastCall![0].state.scene).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
    expect(onRunChange.mock.lastCall![0]).toEqual(start);
    expect(screen.getByLabelText<HTMLInputElement>('試遊パラメーター p01').value).toBe('0');
  });

  it('reports a deleted previous scene and preserves the current progress', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { rerender } = render(<RetainedPreview startScene="2" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§2へ移動' }));
    const current = onRunChange.mock.lastCall![0];
    rerender(
      <RetainedPreview
        startScene="2"
        onRunChange={onRunChange}
        playable={{
          ...progressScenario,
          scenes: progressScenario.scenes.filter((scene) => scene.id !== '1'),
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
    expect(screen.getByRole('alert').textContent).toContain('直前のシーン「1」がない');
    expect(screen.getByText('寄り道')).toBeTruthy();
    expect(onRunChange.mock.lastCall![0]).toBe(current);
  });

  it('can retry scene zero after starting directly at an intermediate scene', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    render(<RetainedPreview startScene="1" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '§1 から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: '直前のシーンからやり直す' }));
    expect(onRunChange.mock.lastCall![0].state).toMatchObject({
      scene: '0',
      ellapsed_scene: 1,
      items: [],
      flags: [],
      bgm: '',
    });
    expect(screen.queryByRole('button', { name: '直前のシーンからやり直す' })).toBeNull();
  });

  it('keeps character and BGM when moving with current state and honors destination BGM', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { container, rerender } = render(<RetainedPreview onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    const previous = onRunChange.mock.lastCall![0];
    rerender(<RetainedPreview startScene="2" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§2へ移動' }));
    const next = onRunChange.mock.lastCall![0];
    expect(next.state).toEqual({ ...previous.state, scene: '2', ellapsed_scene: 3 });
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
    rerender(<RetainedPreview startScene="3" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§3へ移動' }));
    expect(onRunChange.mock.lastCall![0].state.bgm).toBe('@town01');
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/town01.mp3');
    rerender(<RetainedPreview startScene="4" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§4へ移動' }));
    rerender(<RetainedPreview startScene="2" onRunChange={onRunChange} />);
    expect(screen.queryByRole('button', { name: '現在の状態で§2へ移動' })).toBeNull();
  });

  it('starts fresh using the configured BGM, including silence, and applies scene BGM', () => {
    const { container, rerender } = render(<RetainedPreview startScene="2" />);
    fireEvent.change(screen.getByLabelText('試遊の開始BGM'), {
      target: { value: 'forest' },
    });
    fireEvent.click(screen.getByRole('button', { name: '§2 から試遊' }));
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
    fireEvent.change(screen.getByLabelText('試遊の開始BGM'), {
      target: { value: '@none' },
    });
    fireEvent.click(screen.getByRole('button', { name: '§2 から試遊' }));
    expect(container.querySelector('audio')).toBeNull();
    rerender(<RetainedPreview startScene="1" />);
    fireEvent.click(screen.getByRole('button', { name: '§1 から試遊' }));
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/forest.mp3');
    fireEvent.click(screen.getByRole('button', { name: '状態をクリア' }));
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    expect(container.querySelector('audio')?.getAttribute('src')).toContain('/bgm/main.mp3');
  });

  it('reports invalid state-preserving destinations without losing the current run', () => {
    const onRunChange = vi.fn<(run: PreviewRun) => void>();
    const { rerender } = render(<RetainedPreview onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    const previous = onRunChange.mock.lastCall![0];
    rerender(<RetainedPreview startScene="missing" onRunChange={onRunChange} />);
    fireEvent.click(screen.getByRole('button', { name: '現在の状態で§missingへ移動' }));
    expect(screen.getByRole('alert').textContent).toContain('missing');
    expect(screen.getByText('開始')).toBeTruthy();
    expect(onRunChange.mock.lastCall![0]).toBe(previous);
  });

  it('uses saved player achievements without persisting preview progress', async () => {
    const savedGlobal = {
      ...emptyGlobalState(),
      results: { past: ['r01', 'r02'] },
    };
    const saved = JSON.stringify(savedGlobal);
    localStorage.setItem(GLOBAL_SAVE_KEY, saved);

    render(<TestPlay {...playProps(scenario)} scenarioResultTotals={new Map([['past', 4]])} />);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    await waitFor(() => expect(screen.getByText('2:50')).toBeTruthy());
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBe(saved);
  });

  it('adds selected external achievements only to the preview global state', async () => {
    const savedGlobal = { ...emptyGlobalState(), results: { past: ['r01'] } };
    const saved = JSON.stringify(savedGlobal);
    localStorage.setItem(GLOBAL_SAVE_KEY, saved);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(pastScenario), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <TestPlay
        {...playProps(scenario)}
        scenarioResultTotals={new Map([['past', 4]])}
        publishedScenarios={[{ id: 'past', title: '過去の作品' }]}
        otherScenarioResults={{ past: ['r02'] }}
      />,
    );
    await screen.findByText('過去の作品: 二つ目の実績');
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    await waitFor(() => expect(screen.getByText('2:50')).toBeTruthy());
    expect(localStorage.getItem(GLOBAL_SAVE_KEY)).toBe(saved);
  });

  it('loads achievement candidates and allows selecting and clearing them', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(pastScenario), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    function StatefulTestPlay() {
      const [selected, setSelected] = useState<Record<string, string[]>>({});
      const [callbacks] = useState(() => playProps(scenario));
      return (
        <TestPlay
          {...callbacks}
          publishedScenarios={[{ id: 'past', title: '過去の作品' }]}
          otherScenarioResults={selected}
          onOtherScenarioResultsChange={setSelected}
        />
      );
    }

    render(<StatefulTestPlay />);
    const otherAchievements = screen.getByRole('group', { name: '他シナリオの実績' });
    expect(otherAchievements.parentElement?.lastElementChild).toBe(otherAchievements);
    fireEvent.click(await screen.findByLabelText('他シナリオ実績 最初の実績（r01）'));
    expect(screen.getByText('選択中の実績 1 件')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '他シナリオ実績を全件クリア' }));
    expect(screen.queryByText('選択中の実績 1 件')).toBeNull();
  });

  it('keeps removed achievement definitions visible as unavailable until cleared', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(pastScenario), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    function StatefulTestPlay() {
      const [selected, setSelected] = useState<Record<string, string[]>>({
        past: ['removed'],
      });
      const [callbacks] = useState(() => playProps(scenario));
      return (
        <TestPlay
          {...callbacks}
          publishedScenarios={[{ id: 'past', title: '過去の作品' }]}
          otherScenarioResults={selected}
          onOtherScenarioResultsChange={setSelected}
        />
      );
    }

    render(<StatefulTestPlay />);
    expect(await screen.findByText('過去の作品: removed', { exact: false })).toBeTruthy();
    expect(screen.getByText('（利用できません）')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '過去の作品の実績 removed を解除' }));

    expect(screen.queryByText('選択中の実績 1 件')).toBeNull();
  });

  it('shows candidate loading failures and blocks applying unverified achievements', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }));

    render(
      <TestPlay
        {...playProps(scenario)}
        publishedScenarios={[{ id: 'past', title: '過去の作品' }]}
        otherScenarioResults={{ past: ['r01'] }}
      />,
    );
    await waitFor(() =>
      expect(
        screen.getAllByRole('alert').some((alert) => alert.textContent?.includes('HTTP 404')),
      ).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    expect(
      screen.getAllByRole('alert').some((alert) => alert.textContent?.includes('HTTP 404')),
    ).toBe(true);
    expect(screen.queryByText('1:25')).toBeNull();
  });

  it('edits the preview status without adding status fields to the start settings', () => {
    function StatefulTestPlay() {
      const [startOverrides, setStartOverrides] = useState(() =>
        emptyPreviewStartOverrides(stateScenario),
      );
      const [callbacks] = useState(() => playProps(stateScenario));
      return (
        <TestPlay
          {...callbacks}
          startOverrides={startOverrides}
          onStartOverridesChange={setStartOverrides}
          onClearStartOverrides={() => setStartOverrides(emptyPreviewStartOverrides(stateScenario))}
        />
      );
    }
    render(<StatefulTestPlay />);
    fireEvent.click(screen.getByLabelText('試遊アイテム 鍵'));
    fireEvent.click(screen.getByLabelText('試遊フラグ f01'));
    fireEvent.change(screen.getByLabelText('試遊パラメーター p01'), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    expect(screen.queryByRole('button', { name: /条件を満たした分岐/ })).toBeNull();
    const panel = within(screen.getByRole('region', { name: '試遊の状態と操作' }));
    fireEvent.click(panel.getByRole('button', { name: 'ステータスを編集' }));
    fireEvent.change(panel.getByLabelText('月'), { target: { value: '1' } });
    fireEvent.click(panel.getByRole('button', { name: '確定' }));

    expect(screen.getByRole('button', { name: /条件を満たした分岐/ })).toBeTruthy();
    fireEvent.click(screen.getByText('試遊の開始状態を指定'));
    expect(screen.queryByLabelText('試遊の星 月')).toBeNull();
  });

  it('keeps start overrides across preview unmounts and clears them on request', () => {
    function StatefulPreview() {
      const [startOverrides, setStartOverrides] = useState(() =>
        emptyPreviewStartOverrides(stateScenario),
      );
      const [visible, setVisible] = useState(true);
      const [callbacks] = useState(() => playProps(stateScenario));
      return (
        <>
          <button type="button" onClick={() => setVisible((current) => !current)}>
            試遊タブ切り替え
          </button>
          {visible && (
            <TestPlay
              {...callbacks}
              startOverrides={startOverrides}
              onStartOverridesChange={setStartOverrides}
              onClearStartOverrides={() =>
                setStartOverrides(emptyPreviewStartOverrides(stateScenario))
              }
            />
          )}
        </>
      );
    }

    render(<StatefulPreview />);
    fireEvent.click(screen.getByLabelText('試遊アイテム 鍵'));
    fireEvent.change(screen.getByLabelText('試遊パラメーター p01'), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));
    fireEvent.click(screen.getByRole('button', { name: '試遊タブ切り替え' }));

    expect((screen.getByLabelText('試遊アイテム 鍵') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('試遊パラメーター p01') as HTMLInputElement).value).toBe('7');

    fireEvent.click(screen.getByText('試遊の開始状態を指定'));
    fireEvent.click(screen.getByRole('button', { name: '状態をクリア' }));

    expect((screen.getByLabelText('試遊アイテム 鍵') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('試遊パラメーター p01') as HTMLInputElement).value).toBe('0');
  });

  it('shows scene summaries and custom character images in the preview', () => {
    const summaryScenario: Scenario = {
      ...scenario,
      meta: {
        ...scenario.meta,
        showSummary: true,
        imageSet: 'custom',
        constraint: { race: ['FIGHTER'], sex: 'MALE', age: ['ADULT'] },
      },
      scenes: [{ id: '0', summary: '冒険の始まり', text: '開始', choices: [] }],
    };
    const { container } = render(
      <TestPlay
        {...playProps(summaryScenario)}
        resourceUrls={{ 'chara/male_adult_fighter.png': 'blob:custom-portrait' }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));

    expect(screen.getByText('冒険の始まり')).toBeTruthy();
    expect(container.querySelector('img.portrait')?.getAttribute('src')).toBe(
      'blob:custom-portrait',
    );
  });

  it('keeps random destinations in cookies between preview runs', () => {
    const randomScenario: Scenario = {
      ...scenario,
      scenes: [
        {
          id: '0',
          text: '開始',
          choices: [{ label: '運試し', to: ['1', '2'], randomCacheDays: 7 }],
        },
        { id: '1', text: '分岐1', choices: [] },
        { id: '2', text: '分岐2', choices: [] },
      ],
    };
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    render(<TestPlay {...playProps(randomScenario)} />);

    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /運試し/ }));
    expect(screen.getByText('分岐2')).toBeTruthy();

    random.mockReturnValue(0);
    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    fireEvent.click(screen.getByRole('button', { name: /運試し/ }));
    expect(screen.getByText('分岐2')).toBeTruthy();
  });

  it('reports the current scene while playing', async () => {
    const onSceneChange = vi.fn();
    const playableScenario: Scenario = {
      ...stateScenario,
      scenes: [
        { id: '0', text: '開始', choices: [{ label: '次へ', to: ['1'] }] },
        { id: '1', text: '到着', choices: [] },
      ],
    };
    render(<TestPlay {...playProps(playableScenario)} onSceneChange={onSceneChange} />);

    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    await waitFor(() => expect(onSceneChange).toHaveBeenLastCalledWith('0'));

    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    await waitFor(() => expect(onSceneChange).toHaveBeenLastCalledWith('1'));
  });

  it('scrolls to the top after moving to the next scene', () => {
    const scrollTo = vi.mocked(window.scrollTo);
    const playableScenario: Scenario = {
      ...stateScenario,
      scenes: [
        { id: '0', text: '開始', choices: [{ label: '次へ', to: ['1'] }] },
        { id: '1', text: '到着', choices: [] },
      ],
    };
    const { container } = render(
      <div className="pg-side-body">
        <TestPlay {...playProps(playableScenario)} />
      </div>,
    );
    const panel = container.querySelector<HTMLElement>('.pg-side-body')!;
    panel.scrollTop = 120;

    fireEvent.click(screen.getByRole('button', { name: '最初から試遊' }));
    scrollTo.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(panel.scrollTop).toBe(0);
  });
});
