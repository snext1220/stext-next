// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEngine, emptyGlobalState } from '@stext/core';
import { validateScenario, type Scenario } from '@stext/schema';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioDirector } from '../audio.js';
import { loadGame, saveSlots } from '../storage.js';
import { Play } from './Play.js';

vi.mock('../data.js', () => ({
  loadIndex: () => Promise.resolve([{ id: 'past', results: 4 }]),
}));

const scenario: Scenario = {
  format: 'stext/2',
  meta: { id: 'scroll-test', title: 'Scroll test' },
  items: [],
  flags: [],
  params: [],
  enemies: [],
  results: [],
  groups: [],
  licence: [],
  scenes: [
    {
      id: '0',
      text: 'First scene',
      choices: [
        { label: 'Next', to: ['1'] },
        { label: 'Again', to: ['0'] },
        { label: 'Missing', to: ['404'] },
        { kind: 'jump', allow: ['1'] },
        { kind: 'answer', answer: 'yes', to: '1', else: '0' },
      ],
    },
    { id: '1', text: 'Second scene', choices: [{ label: 'Return', to: ['90000'] }] },
  ],
};

beforeEach(() => {
  localStorage.clear();
  const counterSource = document.createElement('span');
  counterSource.id = 'fc2-counter-source';
  document.body.append(counterSource);
  vi.spyOn(AudioDirector.prototype, 'playBgm').mockImplementation(() => {});
  vi.spyOn(AudioDirector.prototype, 'playSe').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  document.cookie =
    'stext_cache_random_player-random-cache-test0=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  document.getElementById('fc2-counter-source')?.remove();
  vi.restoreAllMocks();
});

function renderPlay() {
  const global = emptyGlobalState();
  const { state } = createEngine(scenario).start(global);
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const onSettings = vi.fn();
  const result = render(
    <Play
      id="scroll-test"
      scenario={scenario}
      initial={state}
      global={global}
      onGlobal={vi.fn()}
      audio={new AudioDirector(false)}
      settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
      onSettings={onSettings}
    />,
  );
  return { ...result, scroll, onSettings };
}

it('includes the counter in a hidden footer', () => {
  renderPlay();

  expect(document.querySelector('.fc2-hidden-footer .fc2-counter')).toBeTruthy();
});

describe('gods feature demonstrations', () => {
  function renderGods(sceneId: string, flags: string[] = [], hp?: number) {
    const data: unknown = JSON.parse(
      readFileSync(resolve('scenarios', 'gods', 'scenario.json'), 'utf8'),
    );
    const result = validateScenario(data);
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const global = emptyGlobalState();
    const engine = createEngine(result.scenario);
    const initial = engine.start(global);
    const step = engine.enterScene(initial.state, initial.global, sceneId);
    step.state.flags.push(...flags);
    if (hp !== undefined) step.state.chara.hp = hp;
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const mounted = render(
      <Play
        id="gods"
        scenario={result.scenario}
        initial={step.state}
        global={step.global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );
    return { ...mounted, scenario: result.scenario, global: step.global };
  }

  it('lets the player talk to a fish and return to the choice', () => {
    renderGods('820');
    fireEvent.click(screen.getByRole('button', { name: /岩の近くの魚に話しかける/ }));
    expect(screen.getByText(/儂は普通の魚ではないんじゃよ/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ほかの魚の話も聞く/ }));
    expect(screen.getByRole('button', { name: /水草の間の魚に話しかける/ })).toBeTruthy();
  });

  it('lets the player inspect a statue and return to the ridge', () => {
    renderGods('270');
    expect(screen.queryByLabelText('移動する番号')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /日輪を戴いた石像を調べる/ }));
    expect(screen.getByText(/フェリス。太陽の神にして/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /尾根に戻る/ }));
    expect(screen.getByRole('button', { name: /薔薇を手にした石像を調べる/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /日輪を戴いた石像を調べる/ })).toBeNull();
  });

  it('allows retrying the mural puzzle after a wrong answer', () => {
    renderGods('310');
    fireEvent.change(screen.getByLabelText('答え'), { target: { value: '2431' } });
    fireEvent.click(screen.getByRole('button', { name: '回答する' }));
    expect(screen.getByText(/四柱を巡る前に光は消えてしまった/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /もう一度壁画を読み解く/ }));
    fireEvent.change(screen.getByLabelText('答え'), { target: { value: '3124' } });
    fireEvent.click(screen.getByRole('button', { name: '回答する' }));
    expect(screen.getByText(/神々の証を受けたようだ/)).toBeTruthy();
  });

  it('lets the player read and perform the harp melody without audio', () => {
    renderGods('932');
    expect(screen.getByText(/書き写した歌を広げ/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('答え'), { target: { value: '138465' } });
    fireEvent.click(screen.getByRole('button', { name: '回答する' }));
    expect(screen.getByText(/調べが、乱れた/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '敵の攻撃' }));
    fireEvent.click(screen.getByRole('button', { name: /もう一度弾く/ }));
    fireEvent.change(screen.getByLabelText('答え'), { target: { value: '138413865' } });
    fireEvent.click(screen.getByRole('button', { name: '回答する' }));
    expect(screen.getByText(/なんと素晴らしい音色/)).toBeTruthy();
  });

  it('shows two eight-sided dice and the fortune choices', () => {
    renderGods('753');
    expect(screen.getByText(/二つの目の合計/)).toBeTruthy();
    expect(document.querySelectorAll('.dice .die')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /合計が12〜16/ }));
    expect(screen.getByText(/遠い星、だな/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /デュオンの部屋へ戻る/ }));
    expect(screen.getByRole('button', { name: /杯占いを頼む/ })).toBeTruthy();
  });

  it('keeps the mountain statue route after removing the guardian encounter', () => {
    renderGods('220');
    expect(screen.queryByRole('button', { name: /岩陰に残された道具/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /石像を調べる/ }));
    expect(screen.getByText(/ノーネーム。ユイターの居城を護る門の神/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /先へ進む/ })).toBeTruthy();
  });

  it('shows the fruit illustration and battle outcome choices during the insect battle', () => {
    renderGods('700');
    expect(screen.getByAltText('甲冑虫に囲まれた冒険者と赤い果実のイメージ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /左の枝へ/ }));
    fireEvent.click(screen.getByRole('button', { name: /枝の上を進む/ }));
    fireEvent.click(screen.getByRole('button', { name: /果実を奪おうとする/ }));
    expect(screen.getByRole('region', { name: '敵：左の甲冑虫' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /甲冑虫を撃退した/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /HPが0以下になった/ })).toBeTruthy();
  });

  it('introduces the insect elder after returning to the trunk', () => {
    renderGods('706', ['f102', 'f103']);
    expect(screen.queryByRole('button', { name: /長老の話を聞く/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /幹へ戻る/ }));
    expect(screen.getByText(/年を重ねた甲冑虫/)).toBeTruthy();
  });

  it.each([
    ['712', '棘を避けて進む', /危ういところで避けた/],
    ['715', '靄の先へ進む', /HPが10減った/],
  ])('offers a noncombat experience in %s before meeting the elder', (scene, label, outcome) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    renderGods(scene, scene === '712' ? ['f101', 'f103'] : ['f101', 'f102']);
    expect(screen.queryByRole('button', { name: '攻撃する' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
    expect(screen.getByText(outcome)).toBeTruthy();
    expect(screen.queryByText(/その頂点の虫王/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /幹へ戻る/ }));
    expect(screen.getByText(/その頂点の虫王/)).toBeTruthy();
  });

  it('keeps the one-time rescue consumed after a saved game is reloaded', () => {
    const { unmount, scenario: gods } = renderGods('701', [], 1);
    fireEvent.click(screen.getByRole('button', { name: '敵の攻撃' }));
    fireEvent.click(screen.getByRole('button', { name: /HPが0以下になった/ }));
    const saved = loadGame('gods');
    if (!saved) throw new Error('Recovery was not saved');
    expect(saved.flags).toContain('f101');
    expect(saved.chara.hp).toBe(Math.floor(saved.chara.hp_m / 2));
    expect(saved.chara.mp).toBe(Math.floor(saved.chara.mp_m / 2));
    unmount();
    render(
      <Play
        id="gods"
        scenario={gods}
        initial={saved}
        global={emptyGlobalState()}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );
    for (const label of ['幹へ戻る', '左の枝へ', '枝の上を進む']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
    }
    expect(screen.getByText(/幹へ押し戻された時の警告/)).toBeTruthy();
    expect(screen.queryByText(/今度こそ命を落とす/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /果実を奪おうとする/ }));
    fireEvent.click(screen.getByRole('button', { name: '敵の攻撃' }));
    fireEvent.click(screen.getByRole('button', { name: /HPが0以下になった/ }));
    expect(loadGame('gods')?.isEnded).toBe(true);
    expect(screen.getByText(/二度目の慈悲は、なかった/)).toBeTruthy();
  });

  it('saves armor damage and continues the insect battle after reloading', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { unmount, scenario: gods, global } = renderGods('711');
    fireEvent.click(screen.getByRole('button', { name: /果実を奪おうとする/ }));
    fireEvent.click(screen.getByRole('button', { name: 'ダイスを振る' }));
    fireEvent.click(screen.getByRole('button', { name: '攻撃する' }));
    const saved = loadGame('gods');
    if (!saved) throw new Error('Battle was not saved');
    expect(saved.scene).toBe('701');
    expect(saved.params.p08).toBe(2);
    unmount();
    render(
      <Play
        id="gods"
        scenario={gods}
        initial={saved}
        global={global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );
    const enemy = screen.getByRole('region', { name: '敵：左の甲冑虫' });
    expect(enemy.querySelector('.enemy-hp b')?.textContent).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'ダイスを振る' }));
    fireEvent.click(within(enemy).getByRole('button', { name: '攻撃する' }));
    expect(enemy.querySelector('.enemy-hp b')?.textContent).toBe('1');
    expect(screen.getByRole('button', { name: /甲冑虫を撃退した/ })).toBeTruthy();
    fireEvent.click(within(enemy).getByRole('button', { name: '攻撃する' }));
    expect(enemy.querySelector('.enemy-hp b')?.textContent).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: /甲冑虫を撃退した/ }));
    expect(loadGame('gods')?.items).toContain('i05');
  });

  it('shows the parameter name in the action panel for the final battle', () => {
    renderGods('1028');
    const action = within(screen.getByRole('region', { name: 'シーン操作' }));
    expect(action.getByText('アンナに届いた攻撃').tagName).toBe('LABEL');
    expect(action.queryByText('パラメーター p04')).toBeNull();
    const input = action.getByRole<HTMLInputElement>('textbox', { name: 'アンナに届いた攻撃' });
    expect(input.value).toBe('0');
    fireEvent.change(input, { target: { value: '3' } });
    expect(input.value).toBe('3');
    expect(screen.getByRole('button', { name: /アンナに届いた攻撃が3回になった/ })).toBeTruthy();
  });
});

describe('scene scrolling', () => {
  it('moves the inn 5100 controls into a single persistent action tab', () => {
    const data: unknown = JSON.parse(readFileSync(resolve('scenarios/inn/scenario.json'), 'utf8'));
    const checked = validateScenario(data);
    if (!checked.ok) throw new Error(JSON.stringify(checked.issues));
    const global = emptyGlobalState();
    const engine = createEngine(checked.scenario);
    const initial = engine.start(global);
    const entered = engine.enterScene(initial.state, initial.global, '5100');
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(
      <Play
        id="inn"
        scenario={checked.scenario}
        initial={entered.state}
        global={entered.global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );
    const article = within(screen.getByRole('article'));
    expect(article.queryByRole('button', { name: 'ダイスを振る' })).toBeNull();
    expect(article.queryByRole('button', { name: '敵の攻撃' })).toBeNull();
    const action = within(screen.getByRole('region', { name: 'シーン操作' }));
    expect(action.getByRole('button', { name: '敵の攻撃' })).toBeTruthy();
    expect(action.getByRole('group', { name: '簡易ステータス' }).textContent).toContain('HP');
    const memo = action.getByRole<HTMLInputElement>('textbox', { name: 'シーン内メモ' });
    expect(memo.value).toBe('0');
    fireEvent.change(memo, { target: { value: '7' } });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    fireEvent.click(action.getByRole('button', { name: 'ダイスを振る' }));
    expect(action.getByText('合計 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '魔法' }));
    fireEvent.click(article.getByRole('button', { name: 'シーン操作で入力' }));
    expect(document.activeElement).toBe(memo);
    expect(memo.value).toBe('7');
    expect(action.getByText('合計 2')).toBeTruthy();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('edits non-parameter input as a scene-local memo', () => {
    const memoScenario: Scenario = {
      ...scenario,
      meta: { ...scenario.meta, id: 'scene-memo-test', title: 'Scene memo test' },
      scenes: [
        {
          id: '0',
          text: '最初のメモ：${input?0}',
          choices: [{ label: '次へ', to: ['1'] }],
        },
        {
          id: '1',
          text: '次のメモ：${input?3}',
          choices: [{ label: '戻る', to: ['90000'] }],
        },
      ],
    };
    const global = emptyGlobalState();
    const { state } = createEngine(memoScenario).start(global);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(
      <Play
        id="scene-memo-test"
        scenario={memoScenario}
        initial={state}
        global={global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('値'), { target: { value: '8' } });
    expect((screen.getByLabelText('値') as HTMLInputElement).value).toBe('8');
    fireEvent.click(screen.getByRole('button', { name: /次へ/ }));
    expect((screen.getByLabelText('値') as HTMLInputElement).value).toBe('3');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: '選択肢' })).getByRole('button', {
        name: /戻る/,
      }),
    );
    expect((screen.getByLabelText('値') as HTMLInputElement).value).toBe('0');
  });

  it('shows configured dice without enemy controls in an enemyless scene', () => {
    const diceScenario: Scenario = {
      ...scenario,
      meta: { id: 'dice-only', title: 'Dice only' },
      scenes: [{ id: '0', text: '渡河', dice: '8:2', choices: [{ label: '次へ', to: ['0'] }] }],
    };
    const global = emptyGlobalState();
    const { state } = createEngine(diceScenario).start(global);
    render(
      <Play
        id="dice-only"
        scenario={diceScenario}
        initial={state}
        global={global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );

    expect(screen.getAllByRole('img', { name: /ダイス/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'ダイスを振る' })).toBeTruthy();
    expect(screen.queryByLabelText('ダメージ倍率')).toBeNull();
    expect(screen.queryByRole('button', { name: '敵の攻撃' })).toBeNull();
    const controls = within(screen.getByRole('region', { name: 'シーン操作' }));
    expect(controls.getByRole('button', { name: 'ダイスを振る' })).toBeTruthy();
    const article = within(screen.getByRole('article'));
    expect(article.queryByRole('button', { name: 'ダイスを振る' })).toBeNull();
    expect(article.getByRole('button', { name: /次へ/ })).toBeTruthy();
  });

  it('refuses a missing scene without replacing the current autosave', async () => {
    const global = emptyGlobalState();
    const { state } = createEngine(scenario).start(global);
    const missing = { ...state, scene: 'not-found' };
    saveSlots('scroll-test', [
      { savedAt: '2026-11-07T00:00:00Z', state: missing },
      null,
      null,
      null,
      null,
    ]);
    localStorage.setItem('scroll-test', JSON.stringify(state));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPlay();
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    const dialog = within(screen.getByRole('dialog', { name: 'セーブ／ロード' }));
    fireEvent.click(dialog.getByRole('button', { name: 'ロード', pressed: false }));
    fireEvent.click(
      within(dialog.getAllByRole('listitem')[0]!).getByRole('button', { name: 'ロード' }),
    );
    expect((await dialog.findByRole('alert')).textContent).toContain(
      '保存されたシーンがシナリオにありません',
    );
    expect(localStorage.getItem('scroll-test')).toBe(JSON.stringify(state));
    expect(screen.getByText('First scene')).toBeTruthy();
  });

  it('resets battle state even when loading the same scene', async () => {
    const battleScenario: Scenario = {
      ...scenario,
      enemies: [
        { id: 'enemy', name: '敵', text: '折りたたむ敵の説明' },
        { id: 'enemy2', name: '敵2' },
      ],
      scenes: [{ id: '0', text: '戦闘', enemies: ['enemy', 'enemy2'], choices: [] }],
    };
    const global = emptyGlobalState();
    const { state } = createEngine(battleScenario).start(global);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(
      <Play
        id="battle"
        scenario={battleScenario}
        initial={state}
        global={global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    let dialog = within(screen.getByRole('dialog', { name: 'セーブ／ロード' }));
    fireEvent.click(
      within(dialog.getAllByRole('listitem')[0]!).getByRole('button', { name: 'セーブ' }),
    );
    fireEvent.click(dialog.getByRole('button', { name: '閉じる' }));
    const checkbox = screen.getByRole('checkbox', { name: '敵を撃破した' }) as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    expect(screen.getByRole('button', { name: '敵の詳細を開く' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    dialog = within(screen.getByRole('dialog', { name: 'セーブ／ロード' }));
    fireEvent.click(dialog.getByRole('button', { name: 'ロード', pressed: false }));
    fireEvent.click(
      within(dialog.getAllByRole('listitem')[0]!).getByRole('button', { name: 'ロード' }),
    );
    await waitFor(() =>
      expect(
        (screen.getByRole('checkbox', { name: '敵を撃破した' }) as HTMLInputElement).checked,
      ).toBe(false),
    );
    expect(screen.queryByRole('button', { name: '敵の詳細を開く' })).toBeNull();
    expect(screen.getByText('折りたたむ敵の説明').closest('[hidden]')).toBeNull();
  });

  it('loads a manual slot without replaying scene effects and replaces autosave and history', async () => {
    renderPlay();
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    const dialog = within(screen.getByRole('dialog', { name: 'セーブ／ロード' }));
    fireEvent.click(
      within(dialog.getAllByRole('listitem')[0]!).getByRole('button', { name: 'セーブ' }),
    );
    fireEvent.click(dialog.getByRole('button', { name: '閉じる' }));
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByText('Second scene')).toBeTruthy();
    const shared = localStorage.getItem('sorcerian_text');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'セーブ／ロード' }));
    const loadDialog = within(screen.getByRole('dialog', { name: 'セーブ／ロード' }));
    fireEvent.click(loadDialog.getByRole('button', { name: 'ロード', pressed: false }));
    fireEvent.click(
      within(loadDialog.getAllByRole('listitem')[0]!).getByRole('button', { name: 'ロード' }),
    );
    await waitFor(() => expect(screen.getByText('First scene')).toBeTruthy());
    expect(screen.queryByRole('button', { name: '← 戻る' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('scroll-test')!).scene).toBe('0');
    expect(JSON.parse(localStorage.getItem('scroll-test')!).ellapsed_scene).toBe(1);
    expect(localStorage.getItem('sorcerian_text')).toBe(shared);
  });

  it('shows reading settings in the mobile adventurer sheet', () => {
    const { onSettings } = renderPlay();

    expect(
      within(screen.getByRole('navigation', { name: '冒険者メニュー' })).getAllByRole('button'),
    ).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: /HP/ }));
    const dialog = within(screen.getByRole('dialog', { name: '冒険者' }));
    fireEvent.click(dialog.getByRole('button', { name: '大' }));
    expect(onSettings).toHaveBeenCalledWith({
      theme: 'system',
      fontSize: 'large',
      fontFamily: 'mincho',
    });

    fireEvent.click(dialog.getByRole('button', { name: 'ゴシック' }));
    expect(onSettings).toHaveBeenLastCalledWith({
      theme: 'system',
      fontSize: 'medium',
      fontFamily: 'gothic',
    });
  });

  it('keeps random destinations in cookies during play', () => {
    const randomScenario: Scenario = {
      ...scenario,
      meta: { id: 'player-random-cache-test', title: 'Random cache test' },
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
    const global = emptyGlobalState();
    const { state } = createEngine(randomScenario).start(global);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    render(
      <Play
        id="player-random-cache-test"
        scenario={randomScenario}
        initial={state}
        global={global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /運試し/ }));
    expect(screen.getByText('分岐2')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '← 戻る' }));
    random.mockReturnValue(0);
    fireEvent.click(screen.getByRole('button', { name: /運試し/ }));
    expect(screen.getByText('分岐2')).toBeTruthy();
  });

  it('renders achievement macros from the saved global results', async () => {
    const withMacro: Scenario = {
      ...scenario,
      scenes: [{ ...scenario.scenes[0]!, text: '${result?past}:${result_rate?past}' }],
    };
    const global = { ...emptyGlobalState(), results: { past: ['r01', 'r02'] } };
    const { state } = createEngine(withMacro).start(global);
    render(
      <Play
        id="scroll-test"
        scenario={withMacro}
        initial={state}
        global={global}
        onGlobal={vi.fn()}
        audio={new AudioDirector(false)}
        settings={{ theme: 'system', fontSize: 'medium', fontFamily: 'mincho' }}
        onSettings={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText('2:50')).toBeTruthy());
  });

  it('scrolls instantly only after the new scene has been rendered', () => {
    const { scroll } = renderPlay();
    expect(scroll).not.toHaveBeenCalled();
    scroll.mockImplementation(() => {
      expect(screen.getByText('Second scene')).toBeTruthy();
      expect(screen.queryByText('First scene')).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
  });

  it('scrolls when a choice enters the same scene again', () => {
    const { scroll } = renderPlay();
    fireEvent.click(screen.getByRole('button', { name: /Again/ }));
    fireEvent.click(screen.getByRole('button', { name: /Again/ }));
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it.each(['button', 'keyboard', 'choice'])('scrolls after going back by %s', (method) => {
    const { scroll } = renderPlay();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    scroll.mockClear();
    scroll.mockImplementation(() => {
      expect(screen.getByText('First scene')).toBeTruthy();
    });
    if (method === 'button') fireEvent.click(screen.getByRole('button', { name: '← 戻る' }));
    else if (method === 'keyboard') fireEvent.keyDown(document.body, { key: 'Backspace' });
    else fireEvent.click(screen.getByRole('button', { name: /Return/ }));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
  });

  it('scrolls after selecting with a number key', () => {
    const { scroll } = renderPlay();
    fireEvent.keyDown(document.body, { key: '1' });
    expect(screen.getByText('Second scene')).toBeTruthy();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
  });

  it.each([
    ['移動する番号', '1', '移動する'],
    ['答え', 'yes', '回答する'],
  ])('scrolls after submitting %s', (label, value, button) => {
    const { scroll } = renderPlay();
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.getByText('Second scene')).toBeTruthy();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
  });

  it('keeps the reading position when navigation fails or the memo changes', () => {
    const { scroll } = renderPlay();
    fireEvent.click(screen.getByRole('button', { name: /Missing/ }));
    fireEvent.keyDown(document.body, { key: 'Backspace' });
    fireEvent.change(screen.getByLabelText('移動する番号'), { target: { value: '404' } });
    fireEvent.click(screen.getByRole('button', { name: '移動する' }));
    fireEvent.change(screen.getByLabelText('冒険メモ'), { target: { value: 'Keep reading' } });
    expect(screen.getByText('First scene')).toBeTruthy();
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
  });
});
