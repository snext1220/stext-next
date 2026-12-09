// @vitest-environment jsdom
import type { DraftScenario, Scenario } from '@stext/schema';
import { useState } from 'react';
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SceneEditor } from './SceneEditor.js';

afterEach(cleanup);

const scenario: Scenario = {
  format: 'stext/2',
  meta: { id: 'settings', title: '設定' },
  items: [],
  flags: [],
  params: [],
  enemies: [],
  results: [],
  groups: [],
  licence: [],
  scenes: [{ id: '0', text: '開始', choices: [] }],
};

function EditableSceneEditor({ text }: { text: string }) {
  const [current, setCurrent] = useState<DraftScenario>({
    ...scenario,
    scenes: [{ ...scenario.scenes[0]!, text }],
  });
  const scene = current.scenes[0]!;
  return (
    <SceneEditor
      scenario={current}
      scene={scene}
      onChange={setCurrent}
      onRenamed={vi.fn()}
      onNavigate={vi.fn()}
      onDelete={vi.fn()}
      onAddScene={vi.fn()}
    />
  );
}

function EditableChoiceSceneEditor({
  initial,
  onUpdate,
  onNavigate = vi.fn(),
}: {
  initial: DraftScenario;
  onUpdate?: (next: DraftScenario) => void;
  onNavigate?: (id: string) => void;
}) {
  const [current, setCurrent] = useState(initial);
  const scene = current.scenes[0]!;
  return (
    <SceneEditor
      scenario={current}
      scene={scene}
      onChange={(next) => {
        setCurrent(next);
        onUpdate?.(next);
      }}
      onRenamed={vi.fn()}
      onNavigate={onNavigate}
      onDelete={vi.fn()}
      onAddScene={vi.fn()}
    />
  );
}

describe('SceneEditor settings', () => {
  it('keeps stars input editable while storing complete values and unfinished drafts', () => {
    const onUpdate = vi.fn();
    const initial: DraftScenario = {
      ...scenario,
      scenes: [{ ...scenario.scenes[0]!, effects: { hp: 5 } }],
    };
    const { unmount } = render(<EditableChoiceSceneEditor initial={initial} onUpdate={onUpdate} />);
    const input = screen.getByLabelText<HTMLInputElement>('星');
    let text = '';
    for (const character of '2,2,2,2,2,2,2') {
      text += character;
      fireEvent.change(input, { target: { value: text } });
      expect(input.value).toBe(text);
    }
    expect(onUpdate.mock.lastCall?.[0].scenes[0].effects).toEqual({
      hp: 5,
      stars: [2, 2, 2, 2, 2, 2, 2],
    });

    for (const value of ['-', '-2', '-2,', '-2,3']) {
      fireEvent.change(input, { target: { value } });
      expect(input.value).toBe(value);
    }
    expect(onUpdate.mock.lastCall?.[0].scenes[0].effects.stars).toEqual([-2, 3]);
    for (const value of ['d', 'di', 'div', 'div2']) {
      fireEvent.change(input, { target: { value } });
      expect(input.value).toBe(value);
      expect(onUpdate.mock.lastCall?.[0].scenes[0].effects.stars).toBe(value);
    }

    fireEvent.change(input, { target: { value: '2,' } });
    const unfinished: DraftScenario = onUpdate.mock.lastCall![0];
    expect(unfinished.scenes[0]!.effects?.stars).toBe('2,');
    unmount();
    render(<EditableChoiceSceneEditor initial={unfinished} onUpdate={onUpdate} />);
    expect(screen.getByLabelText<HTMLInputElement>('星').value).toBe('2,');
    fireEvent.change(screen.getByLabelText('星'), { target: { value: '' } });
    expect(onUpdate.mock.lastCall?.[0].scenes[0].effects).toEqual({ hp: 5 });
  });

  it('reflects externally restored stars values', () => {
    const scene = { ...scenario.scenes[0]!, effects: { stars: [1, 2] } };
    const props = {
      scenario: { ...scenario, scenes: [scene] },
      scene,
      onChange: vi.fn(),
      onRenamed: vi.fn(),
      onNavigate: vi.fn(),
      onDelete: vi.fn(),
      onAddScene: vi.fn(),
    };
    const { rerender } = render(<SceneEditor {...props} />);
    expect(screen.getByLabelText<HTMLInputElement>('星').value).toBe('1, 2');

    const restored = { ...scene, effects: { stars: [3, 4] } };
    rerender(
      <SceneEditor {...props} scenario={{ ...scenario, scenes: [restored] }} scene={restored} />,
    );
    expect(screen.getByLabelText<HTMLInputElement>('星').value).toBe('3, 4');
  });

  it('sets one selected achievement and still allows manual editing and clearing', () => {
    const initial: DraftScenario = {
      ...scenario,
      results: [
        { id: 'r01', name: '冒険者', text: '冒険を始めた' },
        { id: 'r02', name: '達成' },
        { id: '', name: '作成途中' },
      ],
      scenes: [{ ...scenario.scenes[0]!, effects: { result: 'r02', hp: 5 } }],
    };
    const onChange = vi.fn();
    const scene = initial.scenes[0]!;
    const { unmount } = render(
      <SceneEditor
        scenario={initial}
        scene={scene}
        onChange={onChange}
        onRenamed={vi.fn()}
        onNavigate={vi.fn()}
        onDelete={vi.fn()}
        onAddScene={vi.fn()}
      />,
    );
    const picker = screen.getByRole<HTMLSelectElement>('combobox', { name: '実績を効果に設定' });
    expect(screen.getByRole('option', { name: '冒険者（冒険を始めた）（r01）' })).toBeTruthy();
    expect(picker.options).toHaveLength(3);
    fireEvent.change(picker, { target: { value: 'r01' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        scenes: [expect.objectContaining({ effects: { result: 'r01', hp: 5 } })],
      }),
      '0:effects.result',
    );
    unmount();

    render(<EditableChoiceSceneEditor initial={initial} />);
    const input = screen.getByLabelText<HTMLInputElement>('実績');
    fireEvent.change(screen.getByRole('combobox', { name: '実績を効果に設定' }), {
      target: { value: 'r01' },
    });
    expect(input.value).toBe('r01');
    fireEvent.change(input, { target: { value: 'r99' } });
    expect(input.value).toBe('r99');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
  });

  it('disables the achievement picker when no achievement ID is defined', () => {
    render(
      <EditableChoiceSceneEditor
        initial={{ ...scenario, results: [{ id: '', name: '作成途中' }] }}
      />,
    );
    expect(
      screen.getByRole<HTMLSelectElement>('combobox', { name: '実績を効果に設定' }).disabled,
    ).toBe(true);
  });

  it('inserts basic item, flag and parameter effects without replacing existing effects', () => {
    const effectScenario: DraftScenario = {
      ...scenario,
      items: [{ id: 'i01', name: '鍵', text: '古い鍵' }],
      flags: [{ id: 'f01', text: '扉を開いた' }],
      params: [{ id: 'p01', text: '得点' }],
      scenes: [
        {
          ...scenario.scenes[0]!,
          effects: { items: ['-i02'], flags: ['-f02'], params: ['p02:@5'] },
        },
      ],
    };
    render(<EditableChoiceSceneEditor initial={effectScenario} />);

    for (const [label, selected, expected] of [
      ['アイテム', 'i01', '-i02, i01'],
      ['フラグ', 'f01', '-f02, f01'],
      ['パラメーター', 'p01:1', 'p02:@5, p01:1'],
    ] as const) {
      const picker = screen.getByRole<HTMLSelectElement>('combobox', {
        name: `${label}を効果に追加`,
      });
      fireEvent.change(picker, { target: { value: selected } });
      expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe(expected);
      expect(picker.value).toBe('');
    }

    expect(screen.getByRole('option', { name: 'p01（得点）（1増やす）' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('パラメーター'), {
      target: { value: 'p01:@10' },
    });
    expect(screen.getByLabelText<HTMLInputElement>('パラメーター').value).toBe('p01:@10');
  });

  it('disables effect pickers when definitions have no ID', () => {
    const draft: DraftScenario = {
      ...scenario,
      items: [{ id: '', name: '作成途中' }],
      flags: [{ id: '', text: '作成途中' }],
      params: [{ id: '', text: '作成途中' }],
    };
    render(<EditableChoiceSceneEditor initial={draft} />);

    for (const label of ['アイテム', 'フラグ', 'パラメーター']) {
      expect(
        screen.getByRole<HTMLSelectElement>('combobox', { name: `${label}を効果に追加` }).disabled,
      ).toBe(true);
    }
  });

  it('inserts selected enemy IDs while preserving existing and repeated enemies', () => {
    const enemyScenario: DraftScenario = {
      ...scenario,
      enemies: [{ id: 'm01', name: '森の狼', text: '森に住む狼' }],
      scenes: [{ ...scenario.scenes[0]!, enemies: ['m02'] }],
    };
    render(<EditableChoiceSceneEditor initial={enemyScenario} />);

    const enemyInput = screen.getByLabelText<HTMLInputElement>('敵');
    const enemyPicker = screen.getByRole<HTMLSelectElement>('combobox', { name: '敵を差し込む' });
    expect(Array.from(enemyPicker.options).map((option) => option.value)).toContain('m01');
    expect(screen.queryByText('定義済み：m01')).toBeNull();

    fireEvent.change(enemyPicker, { target: { value: 'm01' } });
    expect(enemyInput.value).toBe('m02, m01');

    fireEvent.change(enemyPicker, { target: { value: 'm01' } });
    expect(enemyInput.value).toBe('m02, m01, m01');
  });

  it('shows guidance when no enemies are defined', () => {
    render(<EditableChoiceSceneEditor initial={scenario} />);
    expect(screen.getByText('敵は「定義」の「敵」で作ります')).toBeTruthy();
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '敵を差し込む' }).disabled).toBe(
      true,
    );
  });

  it('distinguishes restoring the normal BGM from clearing a scene override', () => {
    const onChange = vi.fn();
    const scene = scenario.scenes[0]!;
    const props = {
      scenario,
      scene,
      onChange,
      onRenamed: vi.fn(),
      onNavigate: vi.fn(),
      onDelete: vi.fn(),
      onAddScene: vi.fn(),
    };
    const { rerender } = render(<SceneEditor {...props} />);
    const restore = screen.getByRole<HTMLInputElement>('checkbox', {
      name: 'シーンBGMを通常曲に戻す',
    });

    fireEvent.click(restore);
    expect(onChange.mock.lastCall?.[0].scenes[0]?.bgm).toBe('');

    const restoredScene = { ...scene, bgm: '' };
    rerender(
      <SceneEditor
        {...props}
        scenario={{ ...scenario, scenes: [restoredScene] }}
        scene={restoredScene}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'シーンBGMを通常曲に戻す' }));
    expect(onChange.mock.lastCall?.[0].scenes[0]?.bgm).toBeUndefined();
  });

  it('edits and clears maximum and initial stat effects', () => {
    const onChange = vi.fn();
    const scene = scenario.scenes[0]!;
    const { rerender } = render(
      <SceneEditor
        scenario={scenario}
        scene={scene}
        onChange={onChange}
        onRenamed={vi.fn()}
        onNavigate={vi.fn()}
        onDelete={vi.fn()}
        onAddScene={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('HP の最大値・初期値'), {
      target: { value: '10' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        scenes: [expect.objectContaining({ effects: { max: { hp: 10 } } })],
      }),
      '0:effects.max.hp',
    );

    const populatedScene = { ...scene, effects: { max: { hp: 10 } } };
    rerender(
      <SceneEditor
        scenario={{ ...scenario, scenes: [populatedScene] }}
        scene={populatedScene}
        onChange={onChange}
        onRenamed={vi.fn()}
        onNavigate={vi.fn()}
        onDelete={vi.fn()}
        onAddScene={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('HP の最大値・初期値'), { target: { value: '' } });
    expect(onChange.mock.lastCall?.[0].scenes[0]?.effects).toBeUndefined();
    expect(onChange.mock.lastCall?.[1]).toBe('0:effects.max.hp');
  });
});

describe('SceneEditor choice conditions', () => {
  it('offers the supported condition forms and inserts a valid expression', () => {
    const choice = { label: '次へ', to: ['0'], if: 'f01' };
    const scene = { ...scenario.scenes[0]!, choices: [choice] };
    const conditionScenario: Scenario = {
      ...scenario,
      params: [{ id: 'p01', text: 'ポイント' }],
      results: [{ id: 'r01', name: '達成' }],
      scenes: [scene],
    };
    render(<EditableChoiceSceneEditor initial={conditionScenario} />);

    const optionValues = (name: string) =>
      Array.from(screen.getByRole<HTMLSelectElement>('combobox', { name }).options).map(
        (option) => option.value,
      );
    expect(optionValues('実績を差し込む')).toContain('r01:settings');
    expect(optionValues('パラメーターを差し込む')).toEqual(
      expect.arrayContaining(['p01:@0', 'p01:0', 'p01:値']),
    );
    expect(optionValues('星を差し込む')).toEqual(expect.arrayContaining(['s10', 's1:0:0:0:0:0:0']));
    expect(optionValues('能力値を差し込む')).toEqual(
      expect.arrayContaining([
        'oHP10',
        'oHP10+',
        'oHP10-',
        'oHP11-',
        'oHP10&oHP11-',
        'oFREEII10',
        'oFREEIII10',
      ]),
    );
    expect(optionValues('基本情報を差し込む')).toEqual(
      expect.arrayContaining(['xFROZEN', 'xSTONE', 'xCURSE', 'xFORGET']),
    );
    expect(optionValues('経過シーン数を差し込む')).toContain('e30');
    expect(optionValues('その他を差し込む')).toContain('q01');

    fireEvent.change(screen.getByRole('combobox', { name: '能力値を差し込む' }), {
      target: { value: 'oFREEII10&oFREEII11-' },
    });
    const conditionInput = screen.getByLabelText<HTMLInputElement>('表示条件');
    expect(conditionInput.value).toBe('f01&oFREEII10&oFREEII11-');
    expect(screen.getByText('✓ 条件として読めます')).toBeTruthy();

    fireEvent.change(conditionInput, { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: '経過シーン数を差し込む' }), {
      target: { value: 'e30' },
    });
    expect(conditionInput.value).toBe('e30');
  });
});

describe('SceneEditor choice folding', () => {
  const dragAt = (
    type: 'dragOver' | 'drop',
    target: HTMLElement,
    clientY: number,
    dataTransfer: { setData: () => void; effectAllowed: string; dropEffect: string },
  ) => {
    const event = createEvent[type](target, { dataTransfer });
    Object.defineProperty(event, 'clientY', { value: clientY });
    fireEvent(target, event);
  };

  const initial: DraftScenario = {
    ...scenario,
    scenes: [
      {
        ...scenario.scenes[0]!,
        choices: [
          { label: '扉を開く', to: ['1'], if: 'f01' },
          { label: '進む', to: ['2', '3'], if: { flag: 'f02' } },
          { kind: 'jump', allow: ['4', '5'] },
          { kind: 'answer', answer: '秘密', to: '6', else: '7' },
        ],
      },
    ],
  };

  it('folds all kinds into summaries and reopens them without changing the scenario', () => {
    const onUpdate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={initial} onUpdate={onUpdate} />,
    );
    expect(screen.getAllByRole('button', { name: '折り畳み' })).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    const cards = container.querySelectorAll('.pg-choice');
    expect(cards).toHaveLength(4);
    expect(cards[0]!.textContent).toContain('通常文言: 扉を開く遷移先: 1条件: f01');
    expect(cards[1]!.textContent).toContain('ランダム文言: 進む遷移先: 2, 3条件: {"flag":"f02"}');
    expect(cards[2]!.textContent).toContain('番号入力文言: —遷移先: 4, 5条件: —');
    expect(cards[3]!.textContent).toContain('文字入力文言: —遷移先: 正解: 6 / 不正解: 7条件: —');
    expect(cards[3]!.textContent).not.toContain('秘密');
    expect(within(cards[0] as HTMLElement).queryByRole('textbox')).toBeNull();
    expect(within(cards[0] as HTMLElement).getAllByRole('button')).toHaveLength(5);
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.click(within(cards[1] as HTMLElement).getByRole('button', { name: '開く' }));
    expect(within(cards[1] as HTMLElement).getByLabelText<HTMLInputElement>('文言').value).toBe(
      '進む',
    );
    fireEvent.click(within(cards[1] as HTMLElement).getByRole('button', { name: '折り畳み' }));
    fireEvent.click(screen.getByRole('button', { name: 'すべて展開' }));
    expect(screen.getAllByRole('button', { name: '折り畳み' })).toHaveLength(4);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('keeps folding with the choice when moving or removing, and expands new choices', () => {
    const onUpdate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={initial} onUpdate={onUpdate} />,
    );
    let cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    fireEvent.click(within(cards[0]!).getByRole('button', { name: '折り畳み' }));
    fireEvent.click(within(cards[0]!).getByRole('button', { name: '上へ' }));
    expect(onUpdate).not.toHaveBeenCalled();
    fireEvent.click(within(cards[0]!).getByRole('button', { name: '下へ' }));
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(within(cards[0]!).getByLabelText<HTMLInputElement>('文言').value).toBe('進む');
    expect(within(cards[1]!).getByText('文言: 扉を開く')).toBeTruthy();
    expect(onUpdate.mock.lastCall?.[0].scenes[0].choices[1].label).toBe('扉を開く');

    fireEvent.click(within(cards[1]!).getByRole('button', { name: '上へ' }));
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(within(cards[0]!).getByText('文言: 扉を開く')).toBeTruthy();
    fireEvent.click(within(cards[0]!).getByRole('button', { name: '下へ' }));
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    fireEvent.click(within(cards[0]!).getByRole('button', { name: 'この選択肢を削除' }));
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(within(cards[0]!).getByText('文言: 扉を開く')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '＋ 選択肢' }));
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(within(cards[3]!).getByLabelText<HTMLInputElement>('文言').value).toBe('次へ');
    fireEvent.click(within(cards[0]!).getByRole('button', { name: '開く' }));
    expect(within(cards[0]!).getByLabelText<HTMLInputElement>('文言').value).toBe('扉を開く');
  });

  it('drags a collapsed choice before or after other choices and preserves folding', () => {
    const onUpdate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={initial} onUpdate={onUpdate} />,
    );
    let cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(container.querySelector('.pg-choice-drag')).toBeNull();
    fireEvent.click(within(cards[0]!).getByRole('button', { name: '折り畳み' }));
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cards[0]!.querySelector('.pg-choice-drag')!, { dataTransfer });
    dragAt('dragOver', cards[3]!, 1, dataTransfer);
    expect(cards[3]!.classList.contains('is-drop-after')).toBe(true);
    dragAt('drop', cards[3]!, 1, dataTransfer);
    expect(onUpdate.mock.lastCall?.[0].scenes[0].choices).toEqual([
      initial.scenes[0]!.choices[1],
      initial.scenes[0]!.choices[2],
      initial.scenes[0]!.choices[3],
      initial.scenes[0]!.choices[0],
    ]);
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(within(cards[0]!).getByLabelText<HTMLInputElement>('文言').value).toBe('進む');
    expect(within(cards[3]!).getByText('文言: 扉を開く')).toBeTruthy();

    fireEvent.dragStart(cards[3]!.querySelector('.pg-choice-drag')!, { dataTransfer });
    dragAt('dragOver', cards[0]!, -1, dataTransfer);
    expect(cards[0]!.classList.contains('is-drop-before')).toBe(true);
    dragAt('drop', cards[0]!, -1, dataTransfer);
    expect(onUpdate.mock.lastCall?.[0].scenes[0].choices).toEqual(initial.scenes[0]!.choices);
    cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    expect(within(cards[0]!).getByText('文言: 扉を開く')).toBeTruthy();
  });

  it('ignores external, cancelled and no-op drops', () => {
    const onUpdate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={initial} onUpdate={onUpdate} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    const cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    const handle = cards[0]!.querySelector('.pg-choice-drag')!;
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    dragAt('drop', cards[1]!, 1, dataTransfer);
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.dragStart(handle, { dataTransfer });
    dragAt('drop', cards[0]!, 1, dataTransfer);
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.dragStart(handle, { dataTransfer });
    dragAt('dragOver', cards[1]!, -1, dataTransfer);
    expect(cards[1]!.classList.contains('is-drop-before')).toBe(true);
    fireEvent.dragEnd(handle, { dataTransfer });
    expect(cards[1]!.classList.contains('is-drop-before')).toBe(false);
    dragAt('drop', cards[1]!, 1, dataTransfer);
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe('SceneEditor choice destination navigation', () => {
  const base: DraftScenario = {
    ...scenario,
    scenes: [
      {
        ...scenario.scenes[0]!,
        choices: [
          { label: '森へ', to: ['1'] },
          { label: '同じ先', to: ['1', '1'] },
          { kind: 'answer', answer: '答え', to: '2', else: '2' },
          { label: '分岐', to: ['2', '2', 'missing', '90000', ''] },
          { kind: 'jump', allow: ['1', '2'] },
          { kind: 'answer', answer: '答え', to: '1', else: '2' },
          { label: 'なし', to: [] },
          { label: '未入力', to: [''] },
          { label: '不明', to: ['missing'] },
          { label: '戻る', to: ['90000'] },
        ],
      },
      { id: '1', text: '森', summary: '森の入口', choices: [] },
      { id: '2', text: '先', summary: '森の奥', choices: [] },
      { id: '90000', text: '予約 ID', choices: [] },
    ],
  };

  it('navigates directly to a single distinct target without changing the scenario', () => {
    const onNavigate = vi.fn();
    const onUpdate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={base} onNavigate={onNavigate} onUpdate={onUpdate} />,
    );
    const cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    fireEvent.doubleClick(within(cards[0]!).getByLabelText('文言'));
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    fireEvent.doubleClick(within(cards[0]!).getByRole('button', { name: /森へ/ }));
    fireEvent.keyDown(within(cards[1]!).getByRole('button', { name: /同じ先/ }), {
      key: 'Enter',
    });
    fireEvent.keyDown(within(cards[2]!).getByRole('button', { name: /文字入力/ }), { key: ' ' });
    expect(onNavigate.mock.calls).toEqual([['1'], ['1'], ['2']]);
    fireEvent.doubleClick(within(cards[0]!).getByRole('button', { name: '上へ' }));
    fireEvent.doubleClick(cards[0]!.querySelector('.pg-choice-drag')!);
    expect(onNavigate).toHaveBeenCalledTimes(3);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('lists distinct destinations and explains invalid entries, with cancellation and focus return', () => {
    const onNavigate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={base} onNavigate={onNavigate} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    const cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    const summary = within(cards[3]!).getByRole('button', { name: /分岐/ });
    summary.focus();
    const focus = vi.spyOn(summary, 'focus');
    fireEvent.keyDown(summary, { key: 'Enter' });
    let dialog = screen.getByRole('dialog', { name: '移動先を選択' });
    const candidates = within(dialog).getAllByRole<HTMLButtonElement>('button').slice(1);
    expect(candidates).toHaveLength(4);
    expect(candidates[0]!.textContent).toContain('§2：森の奥');
    expect(candidates[0]!.disabled).toBe(false);
    expect(candidates[1]!.textContent).toContain('シーン「missing」がありません');
    expect(candidates[2]!.textContent).toContain('プレイ中に移動先が決まる');
    expect(candidates[3]!.textContent).toContain('入力されていません');
    expect(candidates.slice(1).every((candidate) => candidate.disabled)).toBe(true);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(summary);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(onNavigate).not.toHaveBeenCalled();

    fireEvent.doubleClick(summary);
    dialog = screen.getByRole('dialog', { name: '移動先を選択' });
    fireEvent.click(within(dialog).getByRole('button', { name: /§2：森の奥/ }));
    expect(onNavigate).toHaveBeenCalledWith('2');
  });

  it('shows jump and answer destinations in order, and reports unavailable single targets', () => {
    const onNavigate = vi.fn();
    const { container } = render(
      <EditableChoiceSceneEditor initial={base} onNavigate={onNavigate} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    const cards = container.querySelectorAll<HTMLElement>('.pg-choice');
    fireEvent.doubleClick(within(cards[4]!).getByRole('button', { name: /番号入力/ }));
    let dialog = screen.getByRole('dialog', { name: '移動先を選択' });
    expect(
      within(dialog)
        .getAllByRole('button')
        .slice(1)
        .map((button) => button.textContent),
    ).toEqual(['§1：森の入口', '§2：森の奥']);
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));
    fireEvent.doubleClick(within(cards[5]!).getByRole('button', { name: /文字入力/ }));
    dialog = screen.getByRole('dialog', { name: '移動先を選択' });
    expect(within(dialog).getByRole('button', { name: /正解：§1/ })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: /不正解：§2/ })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));

    for (const [index, notice] of [
      [6, '入力されていません'],
      [7, '入力されていません'],
      [8, 'シーン「missing」がありません'],
      [9, 'プレイ中に移動先が決まる'],
    ] as const) {
      fireEvent.doubleClick(cards[index]!.querySelector('.pg-choice-summary')!);
      expect(within(cards[index]!).getByRole('status').textContent).toContain(notice);
    }
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('updates candidate availability if the scenario changes while the dialog is open', () => {
    const onNavigate = vi.fn();
    const props = {
      scenario: base,
      scene: base.scenes[0]!,
      onChange: vi.fn(),
      onRenamed: vi.fn(),
      onNavigate,
      onDelete: vi.fn(),
      onAddScene: vi.fn(),
    };
    const { rerender, container } = render(<SceneEditor {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    fireEvent.doubleClick(container.querySelectorAll('.pg-choice-summary')[4]!);
    const dialog = screen.getByRole('dialog', { name: '移動先を選択' });
    expect(
      within(dialog).getByRole<HTMLButtonElement>('button', { name: /§2：森の奥/ }).disabled,
    ).toBe(false);
    rerender(
      <SceneEditor
        {...props}
        scenario={{ ...base, scenes: base.scenes.filter((s) => s.id !== '2') }}
      />,
    );
    expect(
      within(dialog).getByRole<HTMLButtonElement>('button', { name: /§2.*ありません/ }).disabled,
    ).toBe(true);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('uses the first matching scene and refuses navigation if the source choice was removed', () => {
    const onNavigate = vi.fn();
    const draft = {
      ...base,
      scenes: [...base.scenes, { id: '1', summary: '重複', text: '', choices: [] }],
    };
    const props = {
      scenario: draft,
      scene: draft.scenes[0]!,
      onChange: vi.fn(),
      onRenamed: vi.fn(),
      onNavigate,
      onDelete: vi.fn(),
      onAddScene: vi.fn(),
    };
    const { rerender, container } = render(<SceneEditor {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'すべて折り畳み' }));
    fireEvent.doubleClick(container.querySelectorAll('.pg-choice-summary')[4]!);
    const dialog = screen.getByRole('dialog', { name: '移動先を選択' });
    const first = within(dialog).getByRole('button', { name: '§1：森の入口' });
    const changedScene = { ...draft.scenes[0]!, choices: [] };
    rerender(<SceneEditor {...props} scene={changedScene} />);
    fireEvent.click(first);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('選択肢が変更された');
  });
});

describe('SceneEditor ID-order navigation', () => {
  it('navigates through existing scenes in ID order across groups without editing', () => {
    const initial: DraftScenario = {
      ...scenario,
      groups: [
        { title: '後半', start: '10', end: '20' },
        { title: '前半', start: '0', end: '2' },
      ],
      scenes: ['20', '2', '0', '10'].map((id) => ({ id, text: '', choices: [] })),
    };
    const onNavigate = vi.fn();
    const onChange = vi.fn();
    const props = {
      scenario: initial,
      scene: initial.scenes[1]!,
      onChange,
      onRenamed: vi.fn(),
      onNavigate,
      onDelete: vi.fn(),
      onAddScene: vi.fn(),
    };
    const { rerender } = render(<SceneEditor {...props} />);
    const previous = () =>
      screen.getByRole<HTMLButtonElement>('button', { name: 'ID順で前のシーン' });
    const next = () => screen.getByRole<HTMLButtonElement>('button', { name: 'ID順で次のシーン' });

    fireEvent.click(previous());
    fireEvent.click(next());
    expect(onNavigate.mock.calls).toEqual([['0'], ['10']]);
    expect(onChange).not.toHaveBeenCalled();

    rerender(<SceneEditor {...props} scene={initial.scenes[2]!} />);
    expect(previous().disabled).toBe(true);
    expect(next().disabled).toBe(false);
    rerender(<SceneEditor {...props} scene={initial.scenes[0]!} />);
    expect(previous().disabled).toBe(false);
    expect(next().disabled).toBe(true);
    rerender(<SceneEditor {...props} scenario={scenario} scene={scenario.scenes[0]!} />);
    expect(previous().disabled).toBe(true);
    expect(next().disabled).toBe(true);
  });
});

describe('SceneEditor previous scene navigation', () => {
  it('disables previous-scene navigation when no other scene links here', () => {
    render(
      <SceneEditor
        scenario={scenario}
        scene={scenario.scenes[0]!}
        onChange={vi.fn()}
        onRenamed={vi.fn()}
        onNavigate={vi.fn()}
        onDelete={vi.fn()}
        onAddScene={vi.fn()}
      />,
    );

    expect(screen.getByRole<HTMLButtonElement>('button', { name: '前のシーンへ' }).disabled).toBe(
      true,
    );
  });

  it('navigates directly when there is one previous scene', () => {
    const initial: DraftScenario = {
      ...scenario,
      scenes: [
        { ...scenario.scenes[0]!, choices: [{ label: '進む', to: ['1'] }] },
        { id: '1', summary: '到着', text: '', choices: [] },
      ],
    };
    const onNavigate = vi.fn();
    const onChange = vi.fn();

    render(
      <SceneEditor
        scenario={initial}
        scene={initial.scenes[1]!}
        onChange={onChange}
        onRenamed={vi.fn()}
        onNavigate={onNavigate}
        onDelete={vi.fn()}
        onAddScene={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '前のシーンへ' }));

    expect(onNavigate).toHaveBeenCalledWith('0');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('lists distinct predecessors from all choice types and navigates to the selected scene', () => {
    const initial: DraftScenario = {
      ...scenario,
      scenes: [
        {
          ...scenario.scenes[0]!,
          summary: '森の入口',
          choices: [
            { label: '進む', to: ['1', '1'] },
            { kind: 'jump', allow: ['1'] },
          ],
        },
        {
          id: '2',
          summary: '森の奥',
          text: '',
          choices: [{ kind: 'answer', answer: '答え', to: '1', else: '1' }],
        },
        {
          id: '3',
          summary: '広場',
          text: '',
          choices: [{ kind: 'answer', answer: '答え', to: '4', else: '1' }],
        },
        { id: '1', summary: '到着', text: '', choices: [{ label: '自分自身', to: ['1'] }] },
        { id: '4', summary: '別の場所', text: '', choices: [] },
      ],
    };
    const onNavigate = vi.fn();
    const props = {
      scenario: initial,
      scene: initial.scenes[3]!,
      onChange: vi.fn(),
      onRenamed: vi.fn(),
      onNavigate,
      onDelete: vi.fn(),
      onAddScene: vi.fn(),
    };
    render(<SceneEditor {...props} />);

    const previousButton = screen.getByRole('button', { name: '前のシーンへ' });
    previousButton.focus();
    fireEvent.click(previousButton);
    const dialog = screen.getByRole('dialog', { name: '前のシーンを選択' });
    expect(
      within(dialog)
        .getAllByRole('button')
        .slice(1)
        .map((button) => button.textContent),
    ).toEqual(['§0：森の入口', '§2：森の奥', '§3：広場']);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(previousButton);
    expect(onNavigate).not.toHaveBeenCalled();

    fireEvent.click(previousButton);
    fireEvent.click(screen.getByRole('button', { name: '§2：森の奥' }));
    expect(onNavigate).toHaveBeenCalledWith('2');
  });
});

describe('SceneEditor Markdown toolbar', () => {
  it('prefixes selected lines without changing an unselected next line', async () => {
    render(
      <EditableSceneEditor
        text={`森
道
帰る`}
      />,
    );
    const textarea = screen.getByLabelText<HTMLTextAreaElement>('本文');
    textarea.focus();
    textarea.setSelectionRange(0, 4);

    fireEvent.click(screen.getByRole('button', { name: '箇条書き' }));

    await waitFor(() => {
      expect(textarea.value).toBe(`- 森
- 道
帰る`);
      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe(2);
      expect(textarea.selectionEnd).toBe(8);
    });
  });

  it('wraps selected text in italics and places an empty insertion between markers', async () => {
    const { unmount } = render(<EditableSceneEditor text="abcdef" />);
    let textarea = screen.getByLabelText<HTMLTextAreaElement>('本文');
    textarea.setSelectionRange(1, 4);
    fireEvent.click(screen.getByRole('button', { name: '斜体' }));

    await waitFor(() => {
      expect(textarea.value).toBe('a*bcd*ef');
      expect(textarea.selectionStart).toBe(2);
      expect(textarea.selectionEnd).toBe(5);
    });

    unmount();
    render(<EditableSceneEditor text="abcdef" />);
    textarea = screen.getByLabelText<HTMLTextAreaElement>('本文');
    textarea.setSelectionRange(3, 3);
    fireEvent.click(screen.getByRole('button', { name: '斜体' }));

    await waitFor(() => {
      expect(textarea.value).toBe('abc**def');
      expect(textarea.selectionStart).toBe(4);
      expect(textarea.selectionEnd).toBe(4);
    });
  });

  it('creates a link and selects placeholder text when there is no selection', async () => {
    render(<EditableSceneEditor text="前後" />);
    const textarea = screen.getByLabelText<HTMLTextAreaElement>('本文');
    textarea.setSelectionRange(1, 1);

    fireEvent.click(screen.getByRole('button', { name: 'リンク' }));

    await waitFor(() => {
      expect(textarea.value).toBe('前[リンク文字列](URL)後');
      expect(textarea.selectionStart).toBe(2);
      expect(textarea.selectionEnd).toBe(8);
    });
  });

  it('uses selected text as link text and keeps macro insertion available', async () => {
    const { unmount } = render(<EditableSceneEditor text="森の道" />);
    let textarea = screen.getByLabelText<HTMLTextAreaElement>('本文');
    textarea.setSelectionRange(0, 3);

    fireEvent.click(screen.getByRole('button', { name: 'リンク' }));

    await waitFor(() => {
      expect(textarea.value).toBe('[森の道](URL)');
      expect(textarea.selectionStart).toBe(1);
      expect(textarea.selectionEnd).toBe(4);
    });

    unmount();
    render(<EditableSceneEditor text="abc" />);
    textarea = screen.getByLabelText<HTMLTextAreaElement>('本文');
    textarea.setSelectionRange(1, 2);

    fireEvent.click(screen.getByRole('button', { name: '名前' }));

    await waitFor(() => {
      expect(textarea.value).toBe('a${name}bc');
      expect(textarea.selectionStart).toBe(8);
      expect(textarea.selectionEnd).toBe(9);
    });
  });
});
