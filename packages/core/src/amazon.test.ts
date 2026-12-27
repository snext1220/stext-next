import { readFileSync } from 'node:fs';
import { checkScenario, validateScenario } from '@stext/schema';
import { describe, expect, it } from 'vitest';
import { createEngine, type Engine, type Step } from './engine.js';
import { emptyGlobalState, readLegacySave } from './state.js';

const data: unknown = JSON.parse(
  readFileSync(new URL('../../../scenarios/amazon/scenario.json', import.meta.url), 'utf8'),
);
const validated = validateScenario(data);
if (!validated.ok) throw new Error(JSON.stringify(validated.issues));
const scenario = validated.scenario;

function start() {
  const engine = createEngine(scenario, { random: () => 0.5 });
  return { engine, step: engine.start(emptyGlobalState()) };
}

const labels = (engine: Engine, step: Step) =>
  engine.view(step.state, step.global).choices.map((c) => c.label);

/** 選択肢を、文言の一部で順に選ぶ */
function play(engine: Engine, step: Step, path: string[]): Step {
  return path.reduce((current, label) => {
    const view = engine.view(current.state, current.global);
    const choice = view.choices.find((c) => c.label.includes(label));
    if (!choice)
      throw new Error(
        `シーン ${view.id} に「${label}」がありません: ${view.choices.map((c) => c.label).join(' / ')}`,
      );
    const result = engine.choose(current.state, current.global, choice.index);
    if (result.kind !== 'moved') throw new Error(result.kind);
    return result;
  }, step);
}

const PROLOGUE = ['椅子を見る', '女王の話を聞く', '椅子に座る', '二人に', '名簿を', '調べを始める'];
const MIDNIGHT = ['炎が', '手を置く', '灯がともる', '調べを続ける'];
const DAWN = ['廊下が', '耳を澄ます', '調べを続ける'];
const call = (messenger: string, witness: string, ...questions: string[]) => [
  '証人を呼ぶ',
  messenger,
  witness,
  ...questions,
];
const LEAVE = '下がってもらう';
const WIZARD = [...call('守備隊を出す', '魔法使い', '知っていますか'), '控えの間'];
const KEY = [...call('近衛を、城壁と牢へ', '番兵', '三つ目の鐘'), LEAVE];
const KING = [
  ...call('守備隊を出す', '老婆', '額の髪', '粉を、老婆に'),
  '衝立を立てて',
  '調べを続ける',
];
const GATHER = ['全員をここへ', '魔物が出て', '衝立を', '三つ目の問いへ'];
const CONFRONT = ['レニッサの名', '自白を聞く', 'ずぶ濡れ', '後ろに立つ者', '続きを聞く'];
const POWDER = ['振り向いた', '最後の粉', '尋ねた', 'レニッサの手'];

describe('新・アマゾンの剣', () => {
  it('has no reference issues, spaced scene IDs, summaries, and groups', () => {
    expect(checkScenario(scenario)).toEqual([]);
    const ids = scenario.scenes.map((s) => Number(s.id));
    ids.slice(1).forEach((id, i) => expect(id - ids[i]!).toBeGreaterThanOrEqual(10));
    for (const scene of scenario.scenes) {
      expect(scene.summary?.trim()).toBeTruthy();
      expect(
        scenario.groups.filter(
          (g) => Number(g.start) <= Number(scene.id) && Number(scene.id) <= Number(g.end),
        ),
      ).toHaveLength(1);
    }
  });

  it('follows the designed night to the last candle and the first ending', () => {
    const { engine, step } = start();
    let s = play(engine, step, [
      ...PROLOGUE,
      ...call('守備隊を出す', 'エヴァン', '鎖を調べる', '傷を調べる'),
      LEAVE,
      ...call('近衛を、町へ', 'グリンダ', '顔は'),
      LEAVE,
      ...call('近衛を、町へ', 'マティナ', 'いつのこと'),
      LEAVE,
      ...call('侍女を、城の中へ', 'リオナ', '何が見えますか', '夢のはじめ'),
      LEAVE,
      ...MIDNIGHT,
      '部屋にいる者',
      'どうしたいのですか',
      '調べに戻る',
      ...KEY,
      ...WIZARD,
      ...KING,
      ...DAWN,
      ...call('侍女を、町や牢へ', '泥棒', '持って逃げた', 'どんな剣'),
      LEAVE,
      ...call('侍女を、城の中へ', '通路の兵士', '男王が、通りました', '昨夜'),
      LEAVE,
    ]);
    expect(s.state.chara).toMatchObject({ free1: 1, free2: 7, free3: 0 });
    s = play(engine, s, ['窓の下の', '魔物が先', '調べに戻る', '左の本棚', '調べに戻る']);
    expect(s.state.chara).toMatchObject({ free1: 0, free2: 5 });
    expect(labels(engine, s)).toEqual(['全員をここへ集める', '椅子から立つ']);
    s = play(engine, s, [...GATHER, ...CONFRONT, '誓約書を裏返して', ...POWDER]);
    expect(s.state.scene).toBe('1910');
    s = play(engine, s, ['夜が', 'いつ立てば', '広場は', '椅子を、返す', '帰り道']);
    expect(s.state).toMatchObject({ scene: '2000', isEnded: true });
    expect(s.state.items).toContain('i08');
    expect(s.state.items).not.toContain('i07');
    expect(s.global.results['amazon']).toEqual(['r09', 'r10', 'r01']);
  });

  it('lets a returning player who knows the truth finish without optional clues', () => {
    const { engine, step } = start();
    const s = play(engine, step, [
      ...PROLOGUE,
      ...WIZARD,
      ...KEY,
      ...KING,
      ...GATHER,
      ...CONFRONT,
      ...POWDER,
    ]);
    expect(s.state.scene).toBe('1920');
    const base = ['夜が'];
    expect(
      play(engine, s, [...base, 'いつ立てば', '広場は', '椅子を、返す', '帰り道']).state.scene,
    ).toBe('2000');
    expect(play(engine, s, [...base, '座面を上げる', '一年が']).state.scene).toBe('2020');
    expect(play(engine, s, [...base, '何も言わず']).state.scene).toBe('2030');
  });

  it('brings the king back even when only his identity was revealed', () => {
    const { engine, step } = start();
    const s = play(engine, step, [
      ...PROLOGUE,
      '全員をここへ',
      '魔物が出て',
      '老婆です',
      '三つ目の問いへ',
      ...CONFRONT,
      '振り向いた',
    ]);
    expect(labels(engine, s)).toEqual(['椅子を背にして、剣を抜く']);
    const won = play(engine, s, [
      '剣を抜く',
      '鈍った',
      '最後の一撃',
      '打ち伏せた',
      '尋ねた',
      'レニッサの手',
      '夜が',
    ]);
    expect(engine.view(won.state, won.global).markdown).toContain('魔法使いが進み出て');
    expect(won.global.results['amazon'] ?? []).not.toContain('r09');
    expect(play(engine, s, ['剣を抜く', '自分のHPが0']).state.scene).toBe('2070');
  });

  it('kills the king if the princess is cured while he is still in the cell', () => {
    const { engine, step } = start();
    const s = play(engine, step, [...PROLOGUE, ...WIZARD, '魔除けの粉', 'リオナ姫に']);
    expect(s.state.scene).toBe('1430');
    const saved = play(engine, s, ['兵を、走らせる', '衝立を', '調べを続ける']);
    expect(saved.state.chara.free3).toBe(1);
    expect(play(engine, saved, GATHER).state.scene).toBe('1600');
    const dead = play(engine, s, [
      '近衛を呼び',
      '調べを続ける',
      '全員をここへ',
      '魔物が出て',
      '牢で見つかった',
      '三つ目の問いへ',
      ...CONFRONT,
      ...POWDER,
      '夜が',
    ]);
    expect(dead.state.scene).toBe('1940');
    expect(play(engine, dead, ['ジョアンナに']).state.scene).toBe('2010');
    expect(play(engine, dead, ['もう一度、椅子']).state.scene).toBe('2090');
  });

  it('changes what the guards bring back', () => {
    const { engine, step } = start();
    const s = play(engine, step, PROLOGUE);
    const wizard = play(engine, s, call('近衛を、町へ', '魔法使い'));
    expect(wizard.state.scene).toBe('1150');
    expect(wizard.state.params['pi02']).toBe(1);
    expect(wizard.state.chara.free2).toBe(5);
    const body = play(engine, s, call('近衛を、城壁と牢へ', 'エヴァン'));
    expect(body.state.items).not.toContain('i04');
    const old = play(engine, s, [...call('近衛を、城壁と牢へ', '老婆'), '調べに戻る']);
    expect(labels(engine, play(engine, old, ['証人を呼ぶ', '近衛を、城壁']))).not.toContain(
      '物乞いの老婆',
    );
    const shop = play(engine, s, call('近衛を、町へ', 'グリンダ', '顔は'));
    expect(shop.state.scene).toBe('1180');
    expect(labels(engine, shop)).toEqual([LEAVE]);
  });

  it('loses the cross in the dark unless the player guards it, and finds it on Renissa', () => {
    const { engine, step } = start();
    const s = play(engine, step, [
      ...PROLOGUE,
      ...call('守備隊を出す', 'エヴァン'),
      LEAVE,
      ...['コック', '一階の侍女', '通路の兵士'].flatMap((w) => [
        ...call('近衛を、城の中へ', w),
        LEAVE,
      ]),
      '炎が',
    ]);
    expect(play(engine, s, ['手を置く']).state.items).toContain('i04');
    for (const label of ['しがみつく', '大声で']) {
      const lost = play(engine, s, [label, '灯がともる', '調べを続ける']);
      expect(lost.state.items).not.toContain('i04');
      const collar = play(engine, lost, [
        '全員をここへ',
        '魔物が出て',
        'まだ、分かりません',
        '三つ目の問いへ',
        ...CONFRONT.slice(0, 4),
      ]);
      expect(engine.view(collar.state, collar.global).markdown).toContain('二つ下がっている');
    }
  });

  it('murders the uncalled wizard near dawn and leaves her note', () => {
    const { engine, step } = start();
    const s = play(engine, step, [
      ...PROLOGUE,
      ...['コック', '一階の侍女', '通路の兵士', 'リオナ'].flatMap((w) => [
        ...call('近衛を、城の中へ', w),
        LEAVE,
      ]),
      ...MIDNIGHT.map((x) => (x === '手を置く' ? '両腕' : x)),
      ...['エヴァン', '傷ついた', '番兵', '喧嘩'].flatMap((w) => [
        ...call('近衛を、城壁と牢へ', w),
        LEAVE,
      ]),
      '廊下で、誰か',
    ]);
    expect(s.state.scene).toBe('1360');
    expect(s.state.params['pi02']).toBe(1);
    expect(play(engine, s, ['窓の下の声', '調べを続ける']).state.chara.free2).toBe(7);
  });

  it('reaches the bad endings from the choices that cause them', () => {
    const { engine, step } = start();
    const s = play(engine, step, PROLOGUE);
    expect(play(engine, s, ['椅子から立つ', '立ち上がり']).state.scene).toBe('2060');
    expect(play(engine, s, ['椅子から立つ', '座り直す']).state.scene).toBe('200');
    const q3 = play(engine, s, ['全員をここへ', '魔物が出て', '老婆です', '三つ目の問いへ']);
    expect(
      play(engine, q3, ['ジョアンナの名', '聞き終える', '受け入れる', '書いて']).state.scene,
    ).toBe('2040');
    let wrong = play(engine, q3, ['ジェニスの名']);
    expect(wrong.state.chara).toMatchObject({ free1: 10, free2: 5 });
    const again = ['考え直す', '全員をここへ', '三つ目の答え', 'ジェニスの名'];
    wrong = play(engine, wrong, again);
    wrong = play(engine, wrong, [
      '考え直す',
      ...MIDNIGHT.map((x) => (x === '手を置く' ? '両腕' : x)),
    ]);
    wrong = play(engine, wrong, again.slice(1));
    expect(wrong.state.chara.free2).toBe(10);
    expect(labels(engine, wrong)).toEqual(['扉が、破られる']);
    expect(play(engine, wrong, ['扉が']).state.scene).toBe('2080');
  });

  it('forces an answer when the last candle burns out', () => {
    const { engine, step } = start();
    const s = play(engine, step, [
      ...PROLOGUE,
      ...WIZARD,
      ...['コック', '一階の侍女', '通路の兵士'].flatMap((w) => [
        ...call('近衛を、城の中へ', w),
        LEAVE,
      ]),
      ...MIDNIGHT.map((x) => (x === '手を置く' ? '両腕' : x)),
      ...['エヴァン', '傷ついた', '番兵', '喧嘩'].flatMap((w) => [
        ...call('近衛を、城壁と牢へ', w),
        LEAVE,
      ]),
      ...DAWN,
      '左の本棚',
      '調べに戻る',
      '部屋にいる者',
      'ジョアンナに、昨夜',
      'ほかの者と話す',
      'ジェニスから',
      'ほかの者と話す',
      'レニッサに',
      '調べに戻る',
    ]);
    expect(s.state.chara.free1).toBe(0);
    expect(labels(engine, s)).toEqual(['全員をここへ集める', '椅子から立つ']);
    expect(play(engine, s, ['全員をここへ', '答えられない']).state.scene).toBe('2050');
  });

  it('keeps a saved night playable', () => {
    const { engine, step } = start();
    let s = play(engine, step, [
      ...PROLOGUE,
      ...WIZARD,
      '証人を呼ぶ',
      '近衛を、城壁と牢へ',
      '番兵',
      '三つ目の鐘',
    ]);
    s = { ...s, state: readLegacySave(JSON.stringify(s.state)) };
    s = play(engine, s, [LEAVE, ...KING]);
    expect(engine.view(s.state, s.global).markdown).toContain('衝立の陰から');
  });
});
