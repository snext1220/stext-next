import { existsSync, readFileSync, statSync } from 'node:fs';
import { checkScenario, validateScenario } from '@stext/schema';
import { describe, expect, it } from 'vitest';
import { applyDrop, computeDamage, dropFor, receiveAttack, rollDice } from './battle.js';
import { createEngine, type Engine, type Step } from './engine.js';
import { emptyGlobalState } from './state.js';

const data: unknown = JSON.parse(
  readFileSync(new URL('../../../scenarios/gods/scenario.json', import.meta.url), 'utf8'),
);
const validated = validateScenario(data);
if (!validated.ok) throw new Error(JSON.stringify(validated.issues));
const scenario = validated.scenario;

function choose(engine: Engine, step: Step, label: string, input?: string): Step {
  const choice = engine.view(step.state, step.global).choices.find((c) => c.label === label);
  if (!choice) throw new Error(`${step.state.scene}: 選択肢「${label}」がありません`);
  const next = engine.choose(step.state, step.global, choice.index, input);
  if (next.kind !== 'moved') throw new Error(`${step.state.scene}: ${next.kind}`);
  return next;
}

function setup(scene: string, flags: string[] = [], random: () => number = () => 0) {
  const engine = createEngine(scenario, { random });
  const initial = engine.start(emptyGlobalState());
  initial.state.flags.push(...flags);
  initial.state.chara.free1 = 2;
  return { engine, step: engine.enterScene(initial.state, initial.global, scene) };
}

function follow(engine: Engine, step: Step, labels: string[]): Step {
  return labels.reduce((current, label) => choose(engine, current, label), step);
}

describe('新・天の神々たち', () => {
  it('uses group-mode BGM while preserving the scenario music changes', () => {
    const { engine, step } = setup('10');
    expect(engine.bgmMode).toBe('group');

    const expected: [string, string, string][] = [
      ['10', 'village.m4a', 'group'],
      ['400', 'battle.m4a', 'group'],
      ['510', 'heaven.m4a', 'scene'],
      ['600', 'heaven.m4a', 'group'],
      ['1000', 'prefinal.m4a', 'scene'],
      ['1002', 'prefinal.m4a', 'group'],
      ['1022', 'evil.m4a', 'scene'],
      ['1024', 'evil.m4a', 'group'],
      ['1030', 'ending.mp3', 'scene'],
      ['1032', 'ending.mp3', 'group'],
      ['1100', 'heaven.m4a', 'group'],
      ['9100', 'village.m4a', 'main'],
      ['1070', 'ending.mp3', 'ending'],
      ['939', 'bad.m4a', 'ending'],
    ];

    for (const [id, bgm, bgmSource] of expected) {
      const current = engine.enterScene(step.state, step.global, id);
      expect(engine.view(current.state, current.global), id).toMatchObject({ bgm, bgmSource });
    }

    expect(scenario.groups.map(({ start, end }) => [start, end])).toEqual([
      ['0', '199'],
      ['200', '399'],
      ['400', '509'],
      ['510', '599'],
      ['600', '899'],
      ['900', '999'],
      ['1000', '1021'],
      ['1022', '1029'],
      ['1030', '1099'],
      ['1100', '1199'],
      ['9000', '9999'],
    ]);
  });

  it.each([
    ['205', '岩棚を使わず、風の強い岩壁を直登する', '206', '岩棚の分かれ道に戻る', 'battle.m4a'],
    ['240', '竜巻が来る前に走って抜ける', '242', '岩陰に戻る', 'battle.m4a'],
    ['113', '', '117', '考え直す', 'village.m4a'],
    ['1040', 'これまでの旅の記録を振り返る', '1041', '村の広場へ戻る', 'ending.mp3'],
  ])('keeps the correct BGM through the detour from %s', (source, label, target, back, bgm) => {
    const { engine, step: initial } = setup(source);
    initial.global.results.gods = ['r36'];
    expect(engine.view(initial.state, initial.global).bgm).toBe(bgm);
    let step = choose(engine, initial, label, label === '' ? 'wrong' : undefined);
    expect(step.state.scene).toBe(target);
    expect(engine.view(step.state, step.global)).toMatchObject({ bgm, bgmSource: 'group' });
    step = choose(engine, step, back);
    expect(step.state.scene).toBe(source);
    expect(engine.view(step.state, step.global).bgm).toBe(bgm);
  });

  it.each([
    ['1160', '253', 'battle.m4a'],
    ['1161', '254', 'bad.m4a'],
    ['1170', '206', 'battle.m4a'],
    ['1171', '207', 'bad.m4a'],
    ['1172', '242', 'battle.m4a'],
    ['1173', '245', 'bad.m4a'],
    ['1181', '113', 'village.m4a'],
    ['1182', '117', 'village.m4a'],
    ['1183', '114', 'village.m4a'],
    ['1184', '118', 'bad.m4a'],
    ['759', '1041', 'ending.mp3'],
  ])('restores legacy scene %s without replaying effects', (oldId, newId, bgm) => {
    const original = scenario.scenes.find((scene) => scene.id === newId);
    const legacy = scenario.scenes.find((scene) => scene.id === oldId);
    if (!original || !legacy) throw new Error(`Missing scene ${oldId} or ${newId}`);
    expect(legacy.text).toBe(original.text);
    expect(legacy.choices).toEqual(original.choices);
    expect(legacy.effects).toEqual(original.effects);
    expect(legacy.enemies).toEqual(original.enemies);
    expect(legacy.end).toBe(original.end);

    const { engine, step } = setup('10');
    step.state.scene = oldId;
    step.state.isEnded = legacy.end !== undefined;
    const stateBefore = structuredClone(step.state);
    const globalBefore = structuredClone(step.global);
    const view = engine.view(step.state, step.global);
    expect(view.bgm).toBe(bgm);
    expect(step.state).toEqual(stateBefore);
    expect(step.global).toEqual(globalBefore);
    if (!legacy.end) {
      const current = engine.view({ ...step.state, scene: newId }, step.global);
      expect(view.markdown).toBe(current.markdown);
      expect(view.choices).toEqual(current.choices);
    }
  });

  it.each([
    ['1160', '引き返して女の子を助ける', undefined, '252'],
    ['1170', '構わず岩壁を直登する', undefined, '207'],
    ['1172', 'それでも走り抜ける', undefined, '245'],
    ['1181', '', '巫女', '114'],
    ['1182', '考え直す', undefined, '113'],
    ['1183', '自分で神々の庭園へ届ける', undefined, '115'],
    ['759', '村の広場へ戻る', undefined, '1040'],
  ])('continues a saved legacy scene %s', (oldId, label, input, target) => {
    const { engine, step } = setup('10');
    step.state.scene = oldId;
    expect(choose(engine, step, label, input).state.scene).toBe(target);
  });

  it('displays scene illustrations with available assets and respects the final battle branches', () => {
    const illustrations: Record<string, string> = {
      '10': 'village.webp',
      '170': 'priestess.webp',
      '210': 'mountain-attack.webp',
      '252': 'mountain-journey.webp',
      '290': 'gate-god.webp',
      '510': 'celestial-garden.webp',
      '664': 'flame-seed.webp',
      '722': 'red-fruit.webp',
      '1131': 'magic-spring.webp',
      '940': 'anna-yuiter.webp',
      '1024': 'final-battle.webp',
      '1052': 'village-epilogue.webp',
    };
    for (const [id, file] of Object.entries(illustrations)) {
      const { engine, step } = setup(id, id === '1024' ? ['f61', 'f71'] : []);
      const markdown = engine.view(step.state, step.global).markdown;
      expect(markdown, id).toContain(`](${file})`);
      expect(markdown, id).not.toMatch(/!\[\?+\]/);
      const image = new URL(`../../../scenarios/gods/capture/${file}`, import.meta.url);
      expect(existsSync(image)).toBe(true);
      expect(statSync(image).size).toBeLessThanOrEqual(800_000);
    }

    for (const flags of [[], ['f61'], ['f71']]) {
      const { engine, step } = setup('1024', flags);
      expect(engine.view(step.state, step.global).markdown).not.toContain('final-battle.webp');
    }
  });

  it('has consistent scenario references and an achievement for every bad ending', () => {
    expect(checkScenario(scenario)).toEqual([]);
    expect(
      scenario.scenes
        .filter((scene) => scene.end === 'bad')
        .every((scene) => scene.effects?.result),
    ).toBe(true);
    expect(scenario.scenes.length).toBeLessThanOrEqual(350);
    for (const scene of scenario.scenes) {
      const visibleText = scene.text.replace(/\$\{[^}]*\}/g, '');
      expect(visibleText, scene.id).not.toMatch(/\bFREE(?:[123]|I{1,3})\b/i);
      for (const c of scene.choices) {
        if ('label' in c) expect(c.label, scene.id).not.toMatch(/\bFREE(?:[123]|I{1,3})\b/i);
      }
    }
  });

  it('lets either mountain route solve the mural and revisit without repeating rewards', () => {
    for (const [scene, exit] of [
      ['260', '岩棚を抜けた'],
      ['275', '尾根を抜けた'],
    ] as const) {
      const { engine, step: initial } = setup(scene);
      const summit = choose(engine, initial, exit);
      expect(summit.state.flags).not.toContain('f94');
      expect(choose(engine, summit, '触らぬ神に祟りなし。素通りする').state.scene).toBe('284');
      let step = follow(engine, initial, [exit, '岩陰の古い祠を調べる']);
      const puzzle = engine.view(step.state, step.global);
      expect(puzzle.markdown).toContain('offering-mural.webp');
      expect(puzzle.markdown).toContain(
        '1. 陽の御子が天地の美を見つめる\n2. 天の庭を造りし者\n3. 博学の王\n4. そして天地の美',
      );
      expect(puzzle.markdown).toContain('酒の神より始め');
      expect(puzzle.markdown).toContain('供物の真上');
      expect(puzzle.markdown).toContain('歌の行番号');
      expect(puzzle.choices.map((c) => c.label)).not.toContain('祠の記録を読む');
      step = choose(engine, step, '', '2431');
      expect(step.state.scene).toBe('313');
      expect(step.state.flags).not.toContain('f94');
      step = choose(engine, step, 'もう一度壁画を読み解く');
      step = choose(engine, step, '', '3124');
      expect(step.state.flags).toContain('f94');
      const stars = [...step.state.stars];
      step = follow(engine, step, [
        '壁画の前に戻る',
        'ユイターの石像へ戻る',
        '岩陰の古い祠を調べる',
      ]);
      expect(engine.view(step.state, step.global).markdown).toContain('神々の証');
      expect(engine.view(step.state, step.global).choices.some((c) => c.kind === 'answer')).toBe(
        false,
      );
      expect(step.state.stars).toEqual(stars);
    }
  });

  it('keeps old mural scenes playable without restoring the removed record', () => {
    for (const flags of [[], ['f94']]) {
      for (const scene of ['311', '312']) {
        const { engine, step: initial } = setup(scene, flags);
        const view = engine.view(initial.state, initial.global);
        expect(view.markdown).not.toContain('赤ら顔の博学の王');
        let step = scene === '312' ? choose(engine, initial, '壁画の前に戻る') : initial;
        if (flags.length === 0 && step.state.scene === '311') {
          step = choose(engine, step, '壁画を調べ直す');
        }
        expect(step.state.scene).toBe(flags.length === 0 ? '310' : '311');
        step = choose(engine, step, 'ユイターの石像へ戻る');
        expect(step.state.scene).toBe('280');
      }
    }

    const { engine, step: oldSolved } = setup('310', ['f94']);
    const stars = [...oldSolved.state.stars];
    const solvedAgain = choose(engine, oldSolved, '', '3124');
    expect(solvedAgain.state.flags.filter((flag) => flag === 'f94')).toHaveLength(1);
    expect(solvedAgain.state.stars).toEqual(stars);
    expect(choose(engine, solvedAgain, '壁画の前に戻る').state.scene).toBe('311');
  });

  it('shows the token automatically with one bottle and retains the choice with two', () => {
    const option = '神々の証を示し、供物を届ける使命を伝える';
    for (const wine of [1, 2]) {
      const { engine, step: initial } = setup('400', ['f94']);
      initial.state.chara.free1 = wine;
      const view = engine.view(initial.state, initial.global);
      expect(view.markdown.includes('君は手の甲の神々の証を示し')).toBe(wine === 1);
      expect(view.choices.map((c) => c.label).includes(option)).toBe(wine === 2);
      expect(view.choices.map((c) => c.label).includes('葡萄酒を見せる')).toBe(wine === 2);
      let step = choose(engine, initial, wine === 1 ? '門の神の返事を聞く' : option);
      expect(step.state.chara.free1).toBe(wine);
      expect(step.state.flags).not.toContain('f30');
      expect(engine.view(step.state, step.global).enemies.map((enemy) => enemy.id)).toEqual([
        'm62',
      ]);
      expect(step.global.results.gods ?? []).not.toEqual(
        expect.arrayContaining(['r09', 'r10', 'r11']),
      );
      step = choose(engine, step, '門の神に勝った');
      expect(step.state.flags).toContain('f30');
      expect(step.state.chara.free1).toBe(wine);
      expect(step.global.results.gods).toContain('r09');
      expect(step.global.results.gods).not.toContain('r11');
      step = choose(engine, step, '門をくぐる');
      expect(step.state.scene).toBe('450');
    }

    for (const wine of [0, -1]) {
      const { engine, step: initial } = setup('400', ['f94']);
      initial.state.chara.free1 = wine;
      const view = engine.view(initial.state, initial.global);
      expect(view.markdown).toContain('君は手の甲の神々の証を示し');
      expect(view.markdown).toContain('葡萄酒はもう残っていない');
      expect(view.choices.map((c) => c.label)).not.toContain(option);
      expect(view.choices.map((c) => c.label)).not.toContain('門の神の返事を聞く');
      let step = choose(engine, initial, '供物の事情を伝える');
      expect(step.state.scene).toBe('440');
      expect(step.state.flags).not.toContain('f30');
      step = choose(engine, step, '山を下りる');
      expect(step.state.scene).toBe('441');
      expect(step.state.isEnded).toBe(true);
      expect(step.global.results.gods).toContain('r12');
    }

    const withTwoBottles = setup('400', ['f94']);
    let trade = choose(withTwoBottles.engine, withTwoBottles.step, '葡萄酒を見せる');
    const regularFight = choose(withTwoBottles.engine, trade, '渡さない');
    expect(regularFight.state.scene).toBe('420');
    trade = choose(withTwoBottles.engine, trade, '渡す');
    expect(trade.state.chara.free1).toBe(1);
    expect(trade.state.flags).toContain('f30');
    expect(trade.global.results.gods).toContain('r11');

    for (const [wine, target] of [
      [0, '440'],
      [1, '420'],
      [2, '410'],
    ] as const) {
      const withoutToken = setup('400');
      withoutToken.step.state.chara.free1 = wine;
      const withoutView = withoutToken.engine.view(
        withoutToken.step.state,
        withoutToken.step.global,
      );
      expect(withoutView.markdown).not.toContain('君は手の甲の神々の証を示し');
      expect(withoutView.choices.map((c) => c.label)).not.toContain(option);
      expect(choose(withoutToken.engine, withoutToken.step, '葡萄酒を見せる').state.scene).toBe(
        target,
      );
    }
  });

  it('keeps gate branches usable for existing saves', () => {
    for (const [scene, label, target] of [
      ['410', '渡さない', '420'],
      ['413', 'HPが10を切った', '422'],
      ['420', '門の神に勝った', '421'],
      ['440', '山を下りる', '441'],
    ] as const) {
      const { engine, step } = setup(scene, ['f94']);
      expect(choose(engine, step, label).state.scene).toBe(target);
    }

    const { engine, step: initial } = setup('400', ['f94']);
    initial.state.chara.free1 = 1;
    let step = choose(engine, initial, '門の神の返事を聞く');
    step = choose(engine, step, 'HPが10を切った');
    expect(step.state.flags).toContain('f30');
    expect(step.state.chara.free1).toBe(1);
    expect(step.global.results.gods).toContain('r10');
    expect(step.global.results.gods).not.toContain('r11');
  });

  it('reduces gate combat damage across dice and adventurer strengths', () => {
    const regular = scenario.enemies.find((enemy) => enemy.id === 'm20');
    const weaker = scenario.enemies.find((enemy) => enemy.id === 'm62');
    if (!regular?.func || !weaker?.func) throw new Error('Missing gate combat formulas');
    expect(regular.hp).toBe(30);
    expect(weaker.hp).toBe(20);
    const { step } = setup('400');
    for (const [strength, normalMean, weakerMean] of [
      [2, 11.5, 9.5],
      [5, 8.5, 235 / 36],
      [8, 201 / 36, 139 / 36],
    ] as const) {
      const character = { ...step.state.chara, str: strength };
      let normal = 0;
      let reduced = 0;
      for (let left = 1; left <= 6; left++) {
        for (let right = 1; right <= 6; right++) {
          const dice = [left, right];
          const normalHit = Math.max(0, computeDamage(regular.func, dice, character));
          const reducedHit = Math.max(0, computeDamage(weaker.func, dice, character));
          expect(reducedHit).toBeLessThanOrEqual(normalHit);
          normal += normalHit;
          reduced += reducedHit;
        }
      }
      expect(normal / 36).toBeCloseTo(normalMean);
      expect(reduced / 36).toBeCloseTo(weakerMean);
      expect(reduced).toBeLessThan(normal);
    }
  });

  it('warns before each bridge attempt and covers all dice outcomes', () => {
    for (const [scene, enter, collapse, success, failures] of [
      ['1115', '危険を承知で古い橋を渡る', '合計が2〜10', '合計が11〜12', 33],
      ['1117', '危険を承知で支えられた橋を渡る', '合計が2〜4', '合計が5〜12', 6],
    ] as const) {
      let collapsed = 0;
      for (let left = 1; left <= 6; left++) {
        for (let right = 1; right <= 6; right++) {
          const { engine, step: initial } = setup(scene, ['f40']);
          initial.state.chara.hp = 30;
          expect(initial.state.flags).not.toContain('f48');
          expect(engine.view(initial.state, initial.global).markdown).toContain('崩');
          let step = choose(engine, initial, enter);
          const diceSpec = engine.view(step.state, step.global).dice;
          expect(diceSpec).toBe('6:2');
          const values = [(left - 0.5) / 6, (right - 0.5) / 6];
          const dice = rollDice(() => values.shift()!, diceSpec).values;
          const total = dice[0]! + dice[1]!;
          const failed = scene === '1115' ? total <= 10 : total <= 4;
          step = choose(engine, step, failed ? collapse : success);
          if (failed) {
            collapsed++;
            expect(step.state.scene).toBe('9610');
            expect(step.global.results.gods).toContain('r55');
            expect(step.state.flags).not.toContain('f48');
            expect(step.state.flags).not.toContain('f80');
          } else {
            if (scene === '1117') {
              expect(step.state.chara.hp).toBe(25);
              expect(step.state.flags).not.toContain('f48');
              step = choose(engine, step, '東の岸に渡り切る');
            } else {
              expect(step.state.chara.hp).toBe(30);
            }
            expect(step.state.flags).toEqual(expect.arrayContaining(['f48', 'f80']));
            expect(step.global.results.gods).toContain('r44');
          }
        }
      }
      expect(collapsed).toBe(failures);
    }
  });

  it('allows retreat before crossing and handles bridge injury at zero HP', () => {
    for (const [scene, retreat] of [
      ['1115', '橋のたもとへ引き返す'],
      ['1117', '控え室へ引き返す'],
    ] as const) {
      const { engine, step } = setup(scene, ['f40']);
      const returned = choose(engine, step, retreat);
      expect(returned.state.flags).not.toContain('f48');
      expect(returned.global.results.gods ?? []).not.toContain('r44');
    }
    for (const hp of [4, 5, 6]) {
      const { engine, step: initial } = setup('1117', ['f40', 'f95']);
      initial.state.chara.hp = hp;
      let step = follow(engine, initial, ['危険を承知で支えられた橋を渡る', '合計が5〜12']);
      expect(step.state.chara.hp).toBe(hp - 5);
      const choices = engine.view(step.state, step.global).choices.map((choice) => choice.label);
      if (hp <= 5) {
        expect(choices).not.toContain('東の岸に渡り切る');
        step = choose(engine, step, 'HPが0以下になった');
        expect(step.state.scene).toBe('9600');
        expect(step.state.flags).not.toContain('f48');
      } else {
        expect(choices).not.toContain('HPが0以下になった');
        step = choose(engine, step, '東の岸に渡り切る');
        expect(step.state.flags).toContain('f48');
      }
    }
  });

  it('keeps already crossed or repaired bridges safe when resuming older saves', () => {
    for (const [scene, flags] of [
      ['1113', ['f40', 'f48', 'f80']],
      ['1129', ['f40', 'f48', 'f80', 'f95']],
    ] as const) {
      const { engine, step } = setup(scene, [...flags]);
      const crossed = choose(engine, step, '東の岸へ渡る');
      expect(crossed.state.scene).toBe('800');
      expect(crossed.state.flags).toEqual(expect.arrayContaining(['f48', 'f80']));
    }
    const { engine, step: repaired } = setup('650', ['f40', 'f47']);
    expect(repaired.state.flags).toContain('f48');
    expect(repaired.state.flags).not.toContain('f80');
    const crossed = follow(engine, repaired, ['広間へ戻る', '東の架け橋']);
    expect(crossed.state.scene).toBe('800');
    expect(engine.view(crossed.state, crossed.global).markdown).toContain('修理されたばかり');

    const previousGate = setup('412', ['f94']);
    expect(previousGate.step.state.flags).toContain('f30');
    expect(choose(previousGate.engine, previousGate.step, '門をくぐる').state.scene).toBe('450');
  });

  it('opens the old bridge via the storeroom while allowing mistakes and retries', () => {
    const { engine, step: initial } = setup('1101', ['f40']);
    let step = follow(engine, initial, ['窓辺の装置を調べる', '橋守の覚え書きを読む']);
    expect(engine.view(step.state, step.global).markdown).toContain('逆回り');
    step = follow(engine, step, ['窓辺の装置に戻る', '遮光板を上へずらす', '窓辺の装置に戻る']);
    step = follow(engine, step, ['遮光板を下へずらす', '先に錠の留め金を外す']);
    expect(step.state.flags).not.toContain('f95');
    step = follow(engine, step, [
      'もう一度装置を調べる',
      '遮光板を下へずらす',
      '楔で爪を支える',
      '装置を元に戻して控え室を見回す',
      '窓辺の装置を調べる',
      '遮光板を下へずらす',
      '楔で爪を支える',
      'ハンドルでばねを巻く',
      '錠の留め金を外す',
    ]);
    expect(step.state.flags).toContain('f95');
    expect(step.state.flags).not.toContain('f48');
    step = choose(engine, step, '保守装置で古い橋を渡す');
    expect(step.state.flags).not.toContain('f48');
    expect(engine.view(step.state, step.global).markdown).toContain('HPが5減る');
    step = follow(engine, step, ['危険を承知で支えられた橋を渡る', '合計が5〜12']);
    step = choose(engine, step, '東の岸に渡り切る');
    expect(step.state.flags).toEqual(expect.arrayContaining(['f80', 'f48']));
    expect(step.global.results.gods).toContain('r44');
    step = follow(engine, step, ['広間へ戻る', '東の架け橋']);
    expect(step.state.scene).toBe('800');
    step = engine.enterScene(step.state, step.global, '1101');
    step = choose(engine, step, '開いた保管室を調べる');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '保守装置で古い橋を渡す',
    );
  });

  it('preserves fastener counts and existing bridge and mirror states in the storeroom', () => {
    const { engine, step: initial } = setup('750', ['f40', 'f48', 'f85']);
    let step = engine.enterScene(initial.state, initial.global, '1101');
    step = follow(engine, step, [
      '窓辺の装置を調べる',
      '遮光板を下へずらす',
      '小さな留め具を一つ使って爪を支える',
    ]);
    expect(step.state.params.pi13).toBe(1);
    step = follow(engine, step, [
      'ばねを巻く準備をする',
      'ハンドルでばねを巻く',
      '錠の留め金を外す',
    ]);
    expect(step.state.flags).toEqual(expect.arrayContaining(['f48', 'f85', 'f95']));
    expect(step.state.flags).not.toContain('f80');
    expect(step.global.results.gods ?? []).not.toContain('r44');
    expect(engine.view(step.state, step.global).markdown).toContain('橋はすでに修理');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '保守装置で古い橋を渡す',
    );
    step = engine.enterScene(step.state, step.global, '820');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).toContain(
      '控え室で読んだ方法を試す',
    );
  });

  it('keeps an existing old bridge and allows borrowing the mirror after the storeroom', () => {
    const { engine, step: initial } = setup('1101', ['f40', 'f48', 'f80', 'f83']);
    let step = follow(engine, initial, [
      '窓辺の装置を調べる',
      '遮光板を下へずらす',
      '楔で爪を支える',
      'ハンドルでばねを巻く',
      '錠の留め金を外す',
    ]);
    expect(step.state.flags).toEqual(expect.arrayContaining(['f48', 'f80', 'f95']));
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '保守装置で古い橋を渡す',
    );
    expect(step.global.results.gods ?? []).not.toContain('r44');
    step = follow(engine, step, ['控え室を見回す', '布の下を見る', '鏡を借りる']);
    expect(step.state.flags).toContain('f85');
  });

  it('lets the player read optional hints and combine only the clues they found', () => {
    const { engine, step: initial } = setup('1101');
    let step = choose(engine, initial, '石板を読む');
    step = choose(engine, step, '控え室を見回す');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '手掛かりを整理する',
    );
    step = choose(engine, step, '帳面を調べる');
    const book = engine.view(step.state, step.global).markdown;
    expect(book).toContain('stext-secret');
    expect(book).toContain('橋は重みに預け、魚には影を見せよ');
    step = follow(engine, step, ['控え室を見回す', '手掛かりを整理する']);
    const summary = engine.view(step.state, step.global).markdown;
    expect(summary).toContain('重りと留め具');
    expect(summary).toContain('魚が光を追い');
    expect(summary).not.toContain('博学の王');
    step = engine.enterScene(step.state, step.global, '1130');
    expect(engine.view(step.state, step.global).markdown).toContain(
      '橋は重みに預け、魚には影を見せよ',
    );
  });

  it('removes the ridge puzzle while retaining statues and exits for old saves', () => {
    const { engine, step: initial } = setup('270');
    const view = engine.view(initial.state, initial.global);
    expect(view.choices.map((c) => c.label)).toContain('先へ進む');
    expect(view.choices.map((c) => c.label)).not.toContain('二体の間の石板を調べる');
    expect(view.markdown).not.toContain('石板');
    expect(choose(engine, initial, '日輪を戴いた石像を調べる').state.scene).toBe('271');
    expect(choose(engine, initial, '薔薇を手にした石像を調べる').state.scene).toBe('272');
    expect(choose(engine, initial, '先へ進む').state.scene).toBe('275');
    for (const scene of ['300', '301', '302']) {
      const saved = setup(scene, ['f90']);
      expect(saved.step.state.flags).toContain('f90');
      expect(choose(saved.engine, saved.step, '尾根に戻る').state.scene).toBe('270');
    }

    let step = setup('902', ['f90']).step;
    step = choose(engine, step, '', 'wrong');
    step = choose(engine, step, 'もう一度弾く');
    expect(engine.view(step.state, step.global).markdown).toContain('日輪がフェリス');
  });

  it('uses the smith’s counted fasteners once at each optional mechanism', () => {
    const { engine, step: initial } = setup('635', ['f42']);
    let step = choose(engine, initial, '工房の小道具について尋ねる');
    expect(step.state.params.pi13).toBe(2);
    step = choose(engine, step, '広間へ戻る');
    step = choose(engine, step, '鍛冶の神ペトスの工房');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '工房の小道具について尋ねる',
    );
    step = engine.enterScene(step.state, step.global, '1104');
    step = choose(engine, step, '留め具で鎖を支え、重りを下ろす');
    expect(step.state.params.pi13).toBe(1);
    step = choose(engine, step, '重りを下ろす');
    expect(step.state.scene).toBe('1110');
    step.state.flags.push('f85');
    step = engine.enterScene(step.state, step.global, '1130');
    step = choose(engine, step, '留め具で東側の鏡を支える');
    expect(step.state.params.pi13).toBe(0);
    expect(step.state.items).not.toContain('i13');
    step = choose(engine, step, '鏡の向きを選ぶ');
    step = choose(engine, step, '鏡の表を東（日の方）に向ける');
    expect(step.state.scene).toBe('1134');
  });

  it('consumes fasteners from the inventory and retains the ordinary bridge route', () => {
    const { engine, step: initial } = setup('750');
    const used = engine.useItem(initial.state, initial.global, 'i13');
    expect(used.state.params.pi13).toBe(1);
    const usedAgain = engine.useItem(used.state, used.global, 'i13');
    expect(usedAgain.state.params.pi13).toBe(0);
    expect(usedAgain.state.items).not.toContain('i13');
    const bridge = engine.enterScene(usedAgain.state, usedAgain.global, '1104');
    expect(engine.view(bridge.state, bridge.global).choices.map((c) => c.label)).toContain(
      '重りを下ろす',
    );
  });

  it('allows avoiding the guardian and taking its item drop only after combat', () => {
    const { engine, step: initial } = setup('220');
    let step = follow(engine, initial, ['岩陰に残された道具を調べる', '道具は諦めて山道へ戻る']);
    expect(step.state.flags).not.toContain('f91');
    step = follow(engine, step, ['岩陰に残された道具を調べる', '妖と戦って道具を取り戻す']);
    const enemy = scenario.enemies.find((e) => e.id === 'm60');
    if (!enemy) throw new Error('Missing guardian');
    expect(step.state.items).not.toContain('i14');
    const drop = dropFor(() => 0, enemy);
    expect(drop?.drop).toBe('item/i14/旅人の薬草');
    applyDrop(engine.effectContext(step.state, step.global, []), drop!.drop);
    expect(step.state.items).toContain('i14');
    step = choose(engine, step, '妖を撃退して山道へ戻る');
    step = engine.enterScene(step.state, step.global, '220');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '岩陰に残された道具を調べる',
    );
  });

  it('uses two eight-sided dice for a harmless fortune with all sums covered', () => {
    const { engine, step: initial } = setup('690', ['f52']);
    const step = choose(engine, initial, '杯占いを頼む');
    const view = engine.view(step.state, step.global);
    expect(view.dice).toBe('8:2');
    expect(view.enemies.map((e) => e.id)).toEqual(['m61']);
    const counts = [0, 0, 0];
    for (let left = 0; left < 8; left++) {
      for (let right = 0; right < 8; right++) {
        const values = [left / 8, right / 8];
        const dice = rollDice(() => values.shift()!, view.dice).values;
        const sum = dice[0]! + dice[1]!;
        counts[sum <= 7 ? 0 : sum <= 11 ? 1 : 2]!++;
      }
    }
    expect(counts).toEqual([21, 28, 15]);
    for (const label of ['合計が2〜7', '合計が8〜11', '合計が12〜16']) {
      const result = choose(engine, step, label);
      expect(result.state.stars).toEqual(step.state.stars);
      expect(result.state.items).toEqual(step.state.items);
      expect(choose(engine, result, 'デュオンの部屋へ戻る').state.scene).toBe('690');
    }
  });

  it('adapts rest, greetings, previous achievements and the ending share text', () => {
    const { engine, step: initial } = setup('758');
    expect(engine.view(initial.state, initial.global).markdown).toContain('星はまだ遠い');
    expect(engine.view(initial.state, initial.global).choices.map((c) => c.label)).not.toContain(
      '星を眺める',
    );
    initial.state.stars[0] = 1;
    let step = choose(engine, initial, '星を眺める');
    step = choose(engine, step, '休息所へ戻る');
    expect(step.state.stars[0]).toBe(1);
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '星を眺める',
    );
    step = engine.enterScene(step.state, step.global, '119');
    expect(engine.view(step.state, step.global).markdown).not.toContain('${name}');
    step = engine.enterScene(step.state, step.global, '1040');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      'これまでの旅の記録を振り返る',
    );
    step.global.results.gods = ['r36'];
    step = choose(engine, step, 'これまでの旅の記録を振り返る');
    expect(step.state.scene).toBe('1041');
    const totalsEngine = createEngine(scenario, {
      random: () => 0,
      scenarioResults: () => ({ count: 1, all: 54 }),
    });
    expect(totalsEngine.view(step.state, step.global).markdown).toContain(
      '実績は 1 個、達成率は 1％',
    );
    const ending = engine.enterScene(step.state, step.global, '1080');
    expect(engine.view(ending.state, ending.global).tweet).toContain('麓の村に朝を取り戻した');
  });

  it('uses the original mountain monster and places rare meteors in heaven', () => {
    expect(scenario.enemies.find((enemy) => enemy.id === 'm14')?.name).toBe('ペリュトン');
    expect(scenario.enemies.find((enemy) => enemy.id === 'm15')?.name).toBe('ペリュトン（瓶狙い）');
    const scene = scenario.scenes.find((item) => item.id === '637');
    expect(scene?.enemies).toContain('m32');
    expect(scene?.text).toContain('流星');

    const meteor = scenario.enemies.find((enemy) => enemy.id === 'm32');
    if (!meteor?.func) throw new Error('Missing meteor damage formula');
    const chara = setup('637').step.state.chara;
    let hits = 0;
    for (let left = 1; left <= 6; left++)
      for (let right = 1; right <= 6; right++)
        if (computeDamage(meteor.func, [left, right], chara) > 0) hits++;
    expect(hits).toBe(3);
  });

  it('lets an aracora steal exactly one bottle and names the villagers', () => {
    const { engine, step } = setup('202');
    const aracora = scenario.enemies.find((enemy) => enemy.id === 'm19');
    if (!aracora?.attack || !aracora.func) throw new Error('Missing aracora attack');
    receiveAttack(
      engine.effectContext(step.state, step.global, []),
      aracora.attack,
      aracora.func,
      [1, 1],
    );
    expect(step.state.chara.free1).toBe(1);
    expect(engine.view(step.state, step.global).choices.map((choice) => choice.label)).toContain(
      '先へ進む',
    );
    expect(scenario.scenes.find((scene) => scene.id === '160')?.text).toContain('ノーマス');
    expect(scenario.scenes.find((scene) => scene.id === '1040')?.text).toContain('ギルデン');
  });

  it('initializes the wine and pot with the amounts described to the player', () => {
    const wine = setup('115').step;
    expect(wine.state.chara.free1).toBe(7);
    expect(scenario.scenes.find((s) => s.id === '440')?.text).toContain('最後の7本');
    const pot = setup('643').step;
    expect(pot.state.chara.free2).toBe(18);
  });

  it('lets the player infer the priest’s deceit from the villagers’ accounts', () => {
    const incomplete = setup('100', ['f01', 'f02']);
    const tavernBeforeMeetingThePriest = choose(incomplete.engine, incomplete.step, '酒場');
    expect(
      incomplete.engine
        .view(tavernBeforeMeetingThePriest.state, tavernBeforeMeetingThePriest.global)
        .choices.map((choice) => choice.label),
    ).not.toContain('聞いた話を整理する');

    const { engine, step: initial } = setup('100', ['f01', 'f02', 'f08']);
    let step = choose(engine, initial, '酒場');
    expect(step.state.scene).toBe('112');
    expect(engine.view(step.state, step.global).markdown).toContain('人形まで巫女に渡した');
    step = choose(engine, step, '聞いた話を整理する');
    expect(step.state.scene).toBe('113');

    const answerChoice = engine
      .view(step.state, step.global)
      .choices.find((choice) => 'kind' in choice && choice.kind === 'answer');
    if (!answerChoice) throw new Error('Missing village answer choice');
    const incorrect = engine.choose(step.state, step.global, answerChoice.index, '酒場');
    if (incorrect.kind !== 'moved') throw new Error(`Unexpected answer result: ${incorrect.kind}`);
    expect(incorrect.state.scene).toBe('117');

    step = choose(engine, incorrect, '考え直す');
    const retry = engine
      .view(step.state, step.global)
      .choices.find((choice) => 'kind' in choice && choice.kind === 'answer');
    if (!retry) throw new Error('Missing village answer retry');
    const correct = engine.choose(step.state, step.global, retry.index, '巫女');
    if (correct.kind !== 'moved') throw new Error(`Unexpected answer result: ${correct.kind}`);
    expect(correct.state.scene).toBe('114');

    const selfDelivery = choose(engine, correct, '自分で神々の庭園へ届ける');
    expect(selfDelivery.state.scene).toBe('115');
    expect(selfDelivery.state.chara.free1).toBe(7);
    expect(selfDelivery.state.flags).toContain('f10');

    const misplacedWine = choose(engine, correct, '巫女を信じて、葡萄酒を預ける');
    expect(misplacedWine.state.isEnded).toBe(true);
    expect(misplacedWine.global.results.gods).toContain('r05');
    expect(engine.view(misplacedWine.state, misplacedWine.global).bgm).toBe('bad.m4a');
  });

  it('rewards reading the fish and uses dice to resolve a poor maneuver', () => {
    const countEvades = (label: string) => {
      let evades = 0;
      for (let roll = 0; roll < 6; roll++) {
        const run = setup('822', [], () => roll / 6);
        if (choose(run.engine, run.step, label).state.scene === '824') evades++;
      }
      return evades;
    };
    expect(countEvades('魚影の反対へ、瓶を左に動かす')).toBe(5);
    expect(countEvades('魚影へ、瓶を右に引き寄せる')).toBe(2);

    const run = setup('820');
    const step = follow(run.engine, run.step, [
      '瓶を沈める',
      '魚影の反対へ、瓶を左に動かす',
      '次の魚に備える',
      '魚影の反対へ、瓶を上に引く',
      '次の魚に備える',
      '魚影の反対へ、瓶を右に動かす',
      '次の魚に備える',
      '瓶を泉から引き上げる',
    ]);
    expect(step.state.scene).toBe('830');
    expect(step.state.chara.free1).toBe(1);
    expect(step.global.results.gods).toContain('r21');
  });

  it('makes bottle damage more likely on the exposed mountain route', () => {
    const { step } = setup('205');
    const chara = { ...step.state.chara, dex: 6 };
    const enemy = (id: string) => {
      const found = scenario.enemies.find((e) => e.id === id);
      if (!found?.func) throw new Error(`Missing formula ${id}`);
      return found.func;
    };
    const average = (id: string) => {
      let total = 0;
      for (let l = 1; l <= 6; l++)
        for (let r = 1; r <= 6; r++) total += Math.max(0, computeDamage(enemy(id), [l, r], chara));
      return total / 36;
    };
    expect(average('m10')).toBeGreaterThan(1.5);
    expect(average('m15')).toBeGreaterThan(0.9);
    expect(average('m11')).toBeGreaterThan(2);
    expect(average('m59')).toBeLessThan(average('m11'));
    expect(average('m18')).toBeGreaterThan(0.5);
  });

  it('raises ordinary enemy damage and adds star rewards throughout the journey', () => {
    const { step } = setup('205');
    const chara = { ...step.state.chara, str: 6, dex: 6, int: 6 };
    for (const id of ['m14', 'm30', 'm36', 'm50', 'm54']) {
      const enemy = scenario.enemies.find((e) => e.id === id);
      if (!enemy?.func) throw new Error(`Missing formula ${id}`);
      expect(computeDamage(enemy.func, [3, 4], chara), id).toBeGreaterThanOrEqual(5);
    }
    const rewards = scenario.scenes.filter(
      (s) => Array.isArray(s.effects?.stars) && s.effects.stars.some((count) => count > 0),
    );
    expect(rewards.length).toBeGreaterThanOrEqual(12);
  });

  it('makes hurried fire transport riskier than careful transport', () => {
    const { step } = setup('643');
    const large = scenario.enemies.find((e) => e.id === 'm33')?.func;
    const small = scenario.enemies.find((e) => e.id === 'm34')?.func;
    if (!large || !small) throw new Error('Missing fire transport formulas');
    for (const dex of [4, 6, 8]) {
      const chara = { ...step.state.chara, dex };
      const rolls = Array.from({ length: 36 }, (_, i) => [Math.floor(i / 6) + 1, (i % 6) + 1]);
      const damage = (formula: string, dice: number[]) =>
        Math.max(0, computeDamage(formula, dice, chara));
      let hurried = 0;
      let careful = 0;
      for (const a of rolls)
        for (const b of rolls)
          for (const c of rolls) {
            if (damage(large, a) + damage(large, b) + damage(small, c) >= 18) hurried++;
            if (damage(small, a) + damage(small, b) + damage(small, c) >= 18) careful++;
          }
      const total = 36 ** 3;
      expect(hurried / total).toBeGreaterThan(0.05);
      expect(hurried).toBeGreaterThan(careful);
      expect(careful / total).toBeLessThan(0.3);
    }
  });

  it('applies transport damage and prevents continuing when the pot is destroyed', () => {
    const { engine, step } = setup('663');
    const state = structuredClone(step.state);
    state.chara.dex = 6;
    state.chara.free2 = 4;
    const large = scenario.enemies.find((e) => e.id === 'm33');
    if (!large?.func || !large.attack) throw new Error('Missing fire transport enemy');
    receiveAttack(engine.effectContext(state, step.global, []), large.attack, large.func, [6, 6]);
    expect(state.chara.free2).toBeLessThanOrEqual(0);
    const choices = engine.view(state, step.global).choices.map((c) => c.label);
    expect(choices).toContain('鍋が燃え尽きた（鍋の耐久が0以下）');
    expect(choices).not.toContain('回廊を抜けた');
  });

  it('opens the old bridge and uses the mirror without completing the forge quest', () => {
    const { engine, step: initial } = setup('600', ['f40']);
    let step = follow(engine, initial, [
      '東の架け橋',
      '橋のたもとを調べる',
      '控え室に入る',
      '石板を読む',
      '控え室を見回す',
      '帳面を調べる',
      '控え室を見回す',
      '布の下を見る',
      '鏡を借りる',
      '控え室を見回す',
      '橋のたもとへ戻る',
      '橋の仕掛けを調べる',
      '留め具を外す',
      'もう一度仕掛けを調べる',
      '重りを下ろす',
      '留め具を外す',
      '留め具を戻して橋を固定する',
      '危険を承知で古い橋を渡る',
      '合計が11〜12',
      '東の岸へ渡る',
      '東屋へ向かう',
      '泉へ向かう',
      '控え室で読んだ方法を試す',
      '東側の留め金に掛ける',
      '鏡の表を東（日の方）に向ける',
      '静かに瓶を沈める',
      '黄金の酒を確かめる',
      '東屋へ戻る',
      'デュオンのもとへ急ぐ',
      '駆け出す',
      '回廊を回る',
      '扉を開ける',
      '女の子の様子を見守る',
    ]);
    expect(step.state.scene).toBe('876');
    expect(step.state.flags).toEqual(expect.arrayContaining(['f48', 'f52', 'f80']));
    expect(step.state.flags).not.toContain('f85');
    expect(step.state.flags).not.toContain('f47');
    expect(step.state.chara.free1).toBe(1);
    expect(step.global.results.gods).toEqual(expect.arrayContaining(['r44', 'r45', 'r23']));

    step = follow(engine, step, ['広間へ戻る', '東の架け橋', '東屋へ向かう', '竪琴を構える']);
    step = choose(engine, step, '', '452');
    step = choose(engine, step, 'ビヌスの話を聞く');
    expect(step.state.scene).toBe('908');
    expect(engine.view(step.state, step.global).markdown).not.toContain(
      'さっき、フェリスがこれを持ってきた',
    );
    step = follow(engine, step, ['庭園へ戻る', 'ユイターの声がした断崖', '竪琴を構える']);
    step = choose(engine, step, '', '138465');
    step = follow(engine, step, [
      'なぜすぐに取り返そうとしなかったのか',
      'はい',
      '麓の村へ',
      '…………',
      '村の家々を見て回る',
      '酒場に入る',
      '……',
      'おやじを気絶させた',
      '身構える',
      '村人たちを退けた',
      'アンナが竪琴を構える',
      '戦闘開始！',
      'エビルシャーマンを斃した',
      '夜空を見上げる',
      '夜が明ける',
      '村を歩く',
      '村を発つ',
      '旅立つ',
    ]);
    expect(step.state.scene).toBe('1080');
    expect(step.state.isEnded).toBe(true);
    expect(step.global.results.gods).toContain('r33');
  });

  it('keeps the original fire-and-fruit route available', () => {
    const { engine, step: initial } = setup('600', ['f40', 'f41']);
    let step = follow(engine, initial, [
      '鍛冶の神ペトスの工房',
      'はい',
      '広間へ戻る',
      '最上層（太陽の神の宮）',
      '最上層に辿り着いた',
      '＜炎の種＞を受け取る',
      'フェリスに暇を告げる',
      '鍛冶の神のもとへ急ぐ',
      '出発する',
      '一気に走り抜ける',
      '回廊を抜けた',
      '鍋を傾けて、揺れを打ち消しながら降りる',
      '階段を降り切った',
      '中庭を抜けた',
      'フェリスの頼みを思い出す',
      '広間へ戻る',
      '大樹＜ユイターの杖＞の梢',
      '左の枝へ',
      '茂みに潜り込む',
      '先へ進む',
      '＜赤い果実＞を採る',
      '逃げろ！',
      '葉の茂みに身を隠す',
      '木の洞をくぐり抜ける',
      '虫の隙間を縫って全力疾走',
      '広間へ戻る',
      '最上層（太陽の神の宮）',
      '広間へ戻る',
      '鍛冶の神ペトスの工房',
    ]);
    expect(step.state.scene).toBe('650');
    expect(step.state.flags).toEqual(expect.arrayContaining(['f45', 'f47', 'f48']));
    expect(step.state.flags).not.toContain('f80');
    step = follow(engine, step, ['広間へ戻る', '東の架け橋']);
    expect(step.state.scene).toBe('800');
    expect(engine.view(step.state, step.global).markdown).toContain('真新しい鋼の釘');
  });

  it('rewards observing the insects with a safe fruit route', () => {
    const { engine, step: initial } = setup('700', ['f45']);
    const step = follow(engine, initial, [
      '虫たちの様子を観察する',
      '落ちた実を追う',
      '窪みを調べる',
      '虫の反応を待つ',
      '虫たちに礼を言い、広間へ戻る',
    ]);
    expect(step.state.scene).toBe('600');
    expect(step.state.items).toContain('i05');
    expect(step.global.results.gods).toContain('r46');
  });

  it('improves escape odds when the player follows clues or uses high dexterity', () => {
    const countEscapes = (scene: string, label: string, dex?: number) => {
      let escapes = 0;
      for (let roll = 0; roll < 6; roll++) {
        const run = setup(scene, [], () => roll / 6);
        if (dex !== undefined) run.step.state.chara.dex = dex;
        const result = choose(run.engine, run.step, label);
        if (result.state.scene === '732' || result.state.scene === '738') {
          escapes++;
        }
      }
      return escapes;
    };

    expect(countEscapes('730', '葉の茂みに身を隠す')).toBe(5);
    expect(countEscapes('730', '見通しのよい傾斜を駆け下りる')).toBe(3);
    expect(countEscapes('734', '枝の裏側にぶら下がって、手繰って進む', 8)).toBe(6);
    expect(countEscapes('734', '枝の裏側にぶら下がって、手繰って進む', 7)).toBe(2);
  });

  it('lets the player borrow the mirror again after returning it', () => {
    const { engine, step: initial } = setup('820', ['f40', 'f48', 'f83']);
    const step = follow(engine, initial, [
      '橋守の控え室へ鏡を借りに戻る',
      '布の下を見る',
      '鏡を借りる',
      '控え室を見回す',
      '橋のたもとへ戻る',
      '広間へ戻る',
      '東の架け橋',
      '東屋へ向かう',
      '泉へ向かう',
      '控え室で読んだ方法を試す',
      '東側の留め金に掛ける',
      '鏡の表を東（日の方）に向ける',
      '静かに瓶を沈める',
      '黄金の酒を確かめる',
    ]);
    expect(step.state.scene).toBe('830');
    expect(step.state.flags).not.toContain('f85');
    expect(step.state.items).toContain('i06');
  });

  it('lets the player discover both mirror errors and retry without losing the wine', () => {
    const { engine, step: initial } = setup('1130', ['f83', 'f85']);
    const step = follow(engine, initial, [
      '西側の留め金に掛ける',
      '鏡の表を東（日の方）に向ける',
      '掛ける場所を選び直す',
      '東側の留め金に掛ける',
      '鏡の表を西（泉の方）に向ける',
      '鏡の向きを変える',
      '鏡の表を東（日の方）に向ける',
      '静かに瓶を沈める',
      '黄金の酒を確かめる',
    ]);
    expect(step.state.scene).toBe('830');
    expect(step.state.chara.free1).toBe(1);
    expect(step.global.results.gods).toContain('r45');
  });

  it('changes the gods’ reactions when the player returns', () => {
    const { engine, step: initial } = setup('600');
    let step = choose(engine, initial, '鍛冶の神ペトスの工房');
    expect(step.state.scene).toBe('1178');
    expect(engine.view(step.state, step.global).markdown).toContain('誰じゃ');
    step = follow(engine, step, ['広間へ戻る', '鍛冶の神ペトスの工房']);
    expect(step.state.scene).toBe('630');
    expect(engine.view(step.state, step.global).markdown).toContain('また来たのか');
    step = follow(engine, step, ['広間へ戻る', '東の架け橋', '広間へ戻る', '鍛冶の神ペトスの工房']);
    expect(step.state.scene).toBe('1179');
    step = follow(engine, step, ['いいえ', '広間へ戻る', '鍛冶の神ペトスの工房']);
    expect(step.state.scene).toBe('632');
    expect(engine.view(step.state, step.global).markdown).toContain('聞く気になったか');
    step = follow(engine, step, [
      'いいえ',
      '広間へ戻る',
      '最上層（太陽の神の宮）',
      '最上層に辿り着いた',
    ]);
    expect(step.state.scene).toBe('1180');
    step = follow(engine, step, ['広間へ戻る', '最上層（太陽の神の宮）', '最上層に辿り着いた']);
    expect(step.state.scene).toBe('640');
    expect(engine.view(step.state, step.global).markdown).toContain('またそなたか');
  });

  it('keeps the forge quest coherent after the old bridge has been opened', () => {
    const { engine, step: initial } = setup('600', ['f40', 'f41', 'f48', 'f80']);
    let step = choose(engine, initial, '鍛冶の神ペトスの工房');
    expect(step.state.scene).toBe('1179');
    expect(engine.view(step.state, step.global).markdown).toContain('古い天秤橋');
    step = choose(engine, step, 'はい');
    expect(engine.view(step.state, step.global).markdown).toContain('古い橋を動かした');
    step = choose(engine, step, '広間へ戻る');
    expect(
      engine
        .view(step.state, step.global)
        .choices.filter((c) => c.label === '鍛冶の神ペトスの工房'),
    ).toHaveLength(1);
    step = choose(engine, step, '鍛冶の神ペトスの工房');
    expect(step.state.scene).toBe('635');
    expect(engine.view(step.state, step.global).markdown).toContain('炎の種');
  });

  it('gives progressive hints for both harp puzzles', () => {
    const { engine, step: initial } = setup('902');
    let step = choose(engine, initial, '', '4852');
    expect(step.state.scene).toBe('904');
    step = choose(engine, step, 'もう一度弾く');
    expect(engine.view(step.state, step.global).markdown).toContain('人の子の弦は弾かない');
    step = choose(engine, step, '', '8524');
    expect(step.state.scene).toBe('904');
    step = choose(engine, step, 'もう一度弾く');
    expect(engine.view(step.state, step.global).markdown).toContain('山道の石像');
    step = choose(engine, step, '', '452');
    expect(step.state.scene).toBe('906');
    const finale = setup('932', ['f20', 'f21', 'f22', 'f23', 'f24', 'f25']);
    step = choose(finale.engine, finale.step, '', '138456');
    expect(step.state.scene).toBe('934');
    step = choose(finale.engine, step, 'もう一度弾く');
    expect(finale.engine.view(step.state, step.global).markdown).toContain(
      '各行の主語から神を見つける',
    );
    step = choose(finale.engine, step, '', '138456');
    expect(step.state.scene).toBe('934');
    step = choose(finale.engine, step, 'もう一度弾く');
    expect(finale.engine.view(step.state, step.global).markdown).toContain('呼び名と紋章');
    expect(finale.engine.view(step.state, step.global).markdown).not.toContain('ノーネーム');
    step = choose(finale.engine, step, '', '138456');
    expect(step.state.scene).toBe('934');
    step = choose(finale.engine, step, 'もう一度弾く');
    expect(finale.engine.view(step.state, step.global).markdown).toContain('ノーネーム');
    step = choose(finale.engine, step, '', '138456');
    expect(step.state.scene).toBe('934');
    step = choose(finale.engine, step, 'もう一度弾く');
    expect(finale.engine.view(step.state, step.global).markdown).toContain('138465');
    step = choose(finale.engine, step, '', '138465');
    expect(step.state.scene).toBe('940');
  });

  it('lets the pot reduce bottle risks on the mountain routes', () => {
    const rocky = setup('205');
    rocky.step.state.items.push('i01');
    const protectedRoute = choose(rocky.engine, rocky.step, '大鍋で瓶を包み、岩棚を慎重に進む');
    expect(protectedRoute.state.scene).toBe('211');
    expect(scenario.scenes.find((scene) => scene.id === '211')?.enemies).toEqual(['m15']);

    const lizard = setup('225');
    lizard.step.state.items.push('i01');
    const lure = choose(lizard.engine, lizard.step, '大鍋で音を立て、岩トカゲを誘い出す');
    expect(lure.state.scene).toBe('226');
    expect(scenario.scenes.find((scene) => scene.id === '226')?.enemies).toEqual(['m14']);

    const tornado = setup('240');
    tornado.step.state.items.push('i01');
    const deflected = choose(tornado.engine, tornado.step, '大鍋で背負い袋を覆い、風を受け流す');
    expect(deflected.state.scene).toBe('244');
    expect(scenario.scenes.find((scene) => scene.id === '244')?.enemies).toEqual(['m59']);
  });

  it('gives stars at optional encounters only once', () => {
    const { engine, step: initial } = setup('230');
    let step = follow(engine, initial, ['杯を掲げた石像を調べる']);
    const stars = [...step.state.stars];
    expect(stars[0]).toBe(1);
    expect(stars[2]).toBe(1);
    step = choose(engine, step, 'テラスに戻る');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '杯を掲げた石像を調べる',
    );
    expect(step.state.stars).toEqual(stars);
  });

  it.each([
    ['251', 'それでも振り返らずに進む', '構わず山を登る', '254', 'r47'],
    ['615', '女の子を連れて行くよう迫る', '力ずくで女の子を奪い返す', '1163', 'r49'],
    ['620', '壊れた橋を跳び越えようとする', '構わず跳ぶ', '1165', 'r48'],
    ['1108', '鎖を引きちぎって鏡を奪う', '', '1109', 'r50'],
    ['205', '岩棚を使わず、風の強い岩壁を直登する', '構わず岩壁を直登する', '207', 'r51'],
    ['240', '竜巻が来る前に走って抜ける', 'それでも走り抜ける', '245', 'r52'],
    ['662', '炎の種を鍋から出し、走り抜ける', '炎を手に持ったまま駆け出す', '1175', 'r53'],
    ['666', '糸を切り、炎の種を鍋底に置く', '糸を切って鍋底に置く', '1177', 'r54'],
  ])('records the warned bad ending from %s', (scene, first, second, ending, result) => {
    const { engine, step: initial } = setup(scene, ['f40']);
    let step = choose(engine, initial, first);
    if (second) step = choose(engine, step, second);
    expect(step.state.scene).toBe(ending);
    expect(step.state.isEnded).toBe(true);
    expect(step.global.results.gods).toContain(result);
    expect(engine.view(step.state, step.global).bgm).toBe('bad.m4a');
  });

  it.each(['1026', '1028'])('records Anna’s attacks on the battle screen %s', (scene) => {
    const { engine, step: initial } = setup(scene);
    expect(engine.view(initial.state, initial.global).markdown).toContain('param="p04"');
    expect(engine.view(initial.state, initial.global).choices.map((c) => c.label)).not.toContain(
      'アンナに届いた攻撃が3回になった',
    );
    const state = engine.setParam(initial.state, 'p04', '3');
    const choices = engine.view(state, initial.global).choices.map((c) => c.label);
    expect(choices).toContain('アンナに届いた攻撃が3回になった');
    expect(choices).not.toContain('エビルシャーマンを斃した');
    const step = choose(engine, { ...initial, state }, 'アンナに届いた攻撃が3回になった');
    expect(step.state.scene).toBe('9910');
    expect(step.global.results.gods).toContain('r31');
  });
});
