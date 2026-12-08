import { existsSync, readFileSync, statSync } from 'node:fs';
import { checkScenario, validateScenario } from '@stext/schema';
import { describe, expect, it } from 'vitest';
import { attackEnemy, computeDamage, receiveAttack, rollDice } from './battle.js';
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

function loseInsectFight(engine: Engine, current: Step): Step {
  const step = current;
  while (step.state.chara.hp > 0) {
    const enemy = engine.view(step.state, step.global).enemies[0];
    if (!enemy?.attack || !enemy.func) throw new Error('Missing insect attack');
    receiveAttack(
      engine.effectContext(step.state, step.global, []),
      enemy.attack,
      enemy.func,
      [6, 6],
    );
  }
  return choose(engine, step, 'HPが0以下になった');
}

function fruitFromInsectKing(engine: Engine, initial: Step): Step {
  let step = loseInsectFight(
    engine,
    follow(engine, initial, ['左の枝へ', '枝の上を進む', '果実を奪おうとする']),
  );
  step = follow(engine, step, [
    '幹へ戻る',
    '左の枝へ',
    '茂みに潜り込む',
    '棘を避けて進む',
    '幹へ戻る',
    '右の枝へ',
    '靄の先へ進む',
    '幹へ戻る',
  ]);
  return follow(engine, step, [
    '虫たちの話を聞く',
    '虫王を選ぶ',
    'カムシ',
    '虫たちに礼を言い、広間へ戻る',
  ]);
}

describe('新・天の神々たち', () => {
  it('uses group-mode BGM while preserving the scenario music changes', () => {
    const { engine, step } = setup('10');
    expect(engine.bgmMode).toBe('group');
    expect(existsSync(new URL('../../../scenarios/gods/bgm/evil_pre.m4a', import.meta.url))).toBe(
      true,
    );
    expect(existsSync(new URL('../../../scenarios/gods/bgm/heaven_pre.m4a', import.meta.url))).toBe(
      true,
    );

    const expected: [string, string, string][] = [
      ['10', 'village.m4a', 'group'],
      ['200', 'battle.m4a', 'scene'],
      ['400', 'heaven_pre.m4a', 'group'],
      ['455', 'bad.m4a', 'ending'],
      ['506', 'heaven_pre.m4a', 'group'],
      ['510', 'heaven.m4a', 'scene'],
      ['600', 'heaven.m4a', 'group'],
      ['1000', 'prefinal.m4a', 'scene'],
      ['1002', 'prefinal.m4a', 'group'],
      ['1010', 'prefinal.m4a', 'group'],
      ['1012', 'evil_pre.m4a', 'group'],
      ['1016', 'evil_pre.m4a', 'group'],
      ['1018', 'evil_pre.m4a', 'group'],
      ['1020', 'evil_pre.m4a', 'group'],
      ['1022', 'evil.m4a', 'scene'],
      ['1024', 'evil.m4a', 'group'],
      ['1030', 'ending.mp3', 'scene'],
      ['1032', 'ending.mp3', 'group'],
      ['828', 'heaven.m4a', 'group'],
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
      ['1000', '1011'],
      ['1012', '1021'],
      ['1022', '1029'],
      ['1030', '1099'],
      ['1100', '1199'],
      ['9000', '9999'],
    ]);
  });

  it.each([
    { flags: [], battle: '1020' },
    { flags: ['f13'], battle: '1018' },
  ])('changes music between the villagers and the shaman battle', ({ flags, battle }) => {
    const { engine, step: initial } = setup('1010', flags);
    expect(engine.view(initial.state, initial.global).bgm).toBe('prefinal.m4a');
    let step = choose(engine, initial, '……');
    for (const label of ['おやじを気絶させた', '身構える']) {
      expect(engine.view(step.state, step.global).bgm).toBe('evil_pre.m4a');
      step = choose(engine, step, label);
    }
    expect(step.state.scene).toBe(battle);
    expect(engine.view(step.state, step.global).bgm).toBe('evil_pre.m4a');
    step = choose(engine, step, '村人たちを退けた');
    expect(engine.view(step.state, step.global).bgm).toBe('evil.m4a');
  });

  it('lets Anna discuss her song after joining without changing resources or music', () => {
    const before = setup('600');
    expect(
      before.engine.view(before.step.state, before.step.global).choices.map((c) => c.label),
    ).not.toContain('アンナと話す');

    for (const flags of [
      ['f40', 'f48'],
      ['f40', 'f42', 'f43', 'f45', 'f47', 'f48'],
      ['f40', 'f48', 'f53'],
      ['f40', 'f42', 'f43', 'f45', 'f47', 'f48', 'f53'],
    ]) {
      const { engine, step: reunion } = setup('876', flags);
      if (flags.includes('f53')) reunion.state.items.push('i07');
      const reunionText = engine.view(reunion.state, reunion.global).markdown;
      expect(reunionText).toContain('ペトスさまが橋を直してくれた');
      let step = choose(engine, reunion, '広間へ戻る');
      const original = structuredClone(step);

      for (let visit = 0; visit < 2; visit++) {
        step = choose(engine, step, 'アンナと話す');
        expect(step.state.scene).toBe('691');
        const view = engine.view(step.state, step.global);
        expect(view.markdown).toContain('あなたが出会った人たち');
        expect(view.markdown.includes('フェリスさま、そんなに照れていたの')).toBe(
          flags.includes('f47'),
        );
        expect(view).toMatchObject({ bgm: 'heaven.m4a', bgmSource: 'group' });
        step = choose(engine, step, '広間へ戻る');
        expect(engine.view(step.state, step.global).bgm).toBe('heaven.m4a');
      }

      expect(step.state.chara).toEqual(original.state.chara);
      expect(step.state.items).toEqual(original.state.items);
      expect(step.state.flags).toEqual(original.state.flags);
      expect(step.state.params).toEqual(original.state.params);
      expect(step.state.stars).toEqual(original.state.stars);
      expect(step.global).toEqual(original.global);
    }
  });

  it('describes the bridge options according to the actual progress', () => {
    const cases = [
      { flags: [], present: '＜魔法の泉＞へは', absent: 'デュオンの言っていた' },
      { flags: ['f40'], present: 'ペトスに相談', absent: 'フェリスを訪ねる' },
      { flags: ['f40', 'f42'], present: 'フェリスを訪ねよう', absent: '部品を鍛え直している' },
      {
        flags: ['f40', 'f42', 'f43'],
        present: '炎の種をペトスへ届けなければ',
        absent: 'フェリスを訪ねる',
      },
      {
        flags: ['f40', 'f42', 'f43', 'f45'],
        present: '部品を鍛え直している',
        absent: '炎の種をペトスへ届けなければ',
      },
    ];
    for (const { flags, present, absent } of cases) {
      const { engine, step } = setup('620', flags);
      const text = engine.view(step.state, step.global).markdown;
      expect(text).toContain(present);
      expect(text).not.toContain(absent);
    }

    const saved = setup('876');
    const text = saved.engine.view(saved.step.state, saved.step.global).markdown;
    expect(text).not.toContain('古い橋を渡ってきた');
    expect(text).not.toContain('ペトスさまが橋を直してくれた');
  });

  it('lets Petos respond to Anna and the harp according to progress', () => {
    const ordinary = setup('655', ['f40', 'f42', 'f43', 'f45', 'f47', 'f48']);
    const ordinaryText = ordinary.engine.view(ordinary.step.state, ordinary.step.global).markdown;
    expect(ordinaryText).not.toContain('娘は助かった');
    expect(ordinaryText).not.toContain('美しい竪琴の音');

    const { engine, step } = setup('655', ['f40', 'f42', 'f43', 'f45', 'f48', 'f52', 'f53']);
    const text = engine.view(step.state, step.global).markdown;
    expect(text).toContain('アンナが元気になったことも伝えた');
    expect(text).toContain('美しい竪琴の音');
    expect(choose(engine, step, '広間へ戻る').state.flags).toContain('f52');
  });

  it('reflects fruit given before or after the harp without inventing a gift', () => {
    for (const received of [false, true]) {
      const flags = received ? ['f47', 'f53'] : ['f53'];
      const earlier = setup('908', flags);
      const earlierText = earlier.engine.view(earlier.step.state, earlier.step.global).markdown;
      expect(earlierText.includes('フェリスがこれを持ってきた')).toBe(received);
      const revisit = setup('909', flags);
      const revisitText = revisit.engine.view(revisit.step.state, revisit.step.global).markdown;
      expect(revisitText.includes('フェリスから贈られた赤い果実')).toBe(received);
    }

    const { engine, step: initial } = setup('600', [
      'f40',
      'f41',
      'f42',
      'f43',
      'f45',
      'f48',
      'f50',
      'f51',
      'f52',
      'f53',
    ]);
    initial.state.items.push('i05', 'i07', 'i12');
    let step = choose(engine, initial, '最上層（太陽の神の宮）');
    expect(step.state.scene).toBe('760');
    expect(step.state.flags).toContain('f47');
    expect(step.state.items).not.toContain('i05');
    expect(step.global.results.gods).toContain('r18');
    step = follow(engine, step, ['広間へ戻る', '最上層（太陽の神の宮）']);
    expect(step.state.scene).toBe('649');
    expect(engine.view(step.state, step.global).markdown).not.toContain('まだ渡していない');
    step = follow(engine, step, ['広間へ戻る', '東の架け橋', '東屋へ向かう']);
    expect(step.state.scene).toBe('909');
    expect(engine.view(step.state, step.global).markdown).toContain('フェリスから贈られた赤い果実');
    step = follow(engine, step, ['庭園へ戻る', 'アンナと話す']);
    expect(engine.view(step.state, step.global).markdown).toContain('歌に入れたら怒られるかな');
  });

  it('preserves both final battle routes while revealing the priestess’s fears', () => {
    const { engine, step } = setup('1012');
    expect(engine.view(step.state, step.global).markdown).toContain('いつ見捨てられるかと怯える');

    for (const flags of [[], ['f61']]) {
      const { engine, step: initial } = setup('1022', flags);
      const view = engine.view(initial.state, initial.global);
      expect(view.markdown).toContain('神々を従わせてやる');
      expect(view.markdown.includes('老婆の魂だ')).toBe(flags.includes('f61'));
      const battle = choose(engine, initial, 'アンナが竪琴を構える');
      const battleView = engine.view(battle.state, battle.global);
      expect(battleView.markdown).toContain('村の人たちも助けないと');
      expect(battleView.markdown).toContain('敵の攻撃');
      expect(choose(engine, battle, '戦闘開始！').state.scene).toBe(
        flags.includes('f61') ? '1026' : '1028',
      );
    }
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

  it('displays scene illustrations with available assets across the final battle branches', () => {
    const illustrations: Record<string, string> = {
      '10': 'village.webp',
      '170': 'priestess.webp',
      '210': 'mountain-attack.webp',
      '211': 'mountain-attack.webp',
      '252': 'mountain-journey.webp',
      '290': 'gate-god.webp',
      '510': 'celestial-garden.webp',
      '644': 'felis-bashful.webp',
      '650': 'petos-bridge.webp',
      '660': 'flame-seed.webp',
      '700': 'red-fruit.webp',
      '758': 'celestial-rest.webp',
      '810': 'vinus-lyre.webp',
      '828': 'magic-spring.webp',
      '831': 'magic-spring.webp',
      '832': 'magic-spring.webp',
      '876': 'anna-awakening.webp',
      '940': 'anna-yuiter.webp',
      '1024': 'final-battle.webp',
      '1040': 'village-epilogue.webp',
      '9910': 'anna-fallen.webp',
    };
    for (const [id, file] of Object.entries(illustrations)) {
      const { engine, step } = setup(id);
      const markdown = engine.view(step.state, step.global).markdown;
      expect(markdown, id).toContain(`](${file})`);
      expect(markdown, id).not.toMatch(/!\[\?+\]/);
      const image = new URL(`../../../scenarios/gods/capture/${file}`, import.meta.url);
      expect(existsSync(image)).toBe(true);
      expect(statSync(image).size).toBeLessThanOrEqual(800_000);
    }

    for (const flags of [[], ['f61'], ['f71'], ['f61', 'f71']]) {
      const { engine, step } = setup('1024', flags);
      expect(engine.view(step.state, step.global).markdown).toContain('](final-battle.webp)');
    }
    const springChoice = setup('820');
    expect(
      springChoice.engine.view(springChoice.step.state, springChoice.step.global).markdown,
    ).not.toContain('magic-spring.webp');
    const substitute = setup('664');
    substitute.step.state.items.push('i15');
    expect(
      substitute.engine.view(substitute.step.state, substitute.step.global).markdown,
    ).not.toContain('flame-seed.webp');
  });

  it.each(['左の枝へ', '右の枝へ'])('shows the fruit illustration before entering %s', (branch) => {
    const { engine, step } = setup('600', ['f45']);
    const tree = choose(engine, step, '大樹＜ユイターの杖＞の梢');
    expect(tree.state.scene).toBe('700');
    expect(engine.view(tree.state, tree.global).markdown).toContain('](red-fruit.webp)');
    expect(choose(engine, tree, branch).state.scene).toBe(branch === '左の枝へ' ? '710' : '715');
  });

  it('has consistent scenario references and an achievement for every bad ending', () => {
    expect(checkScenario(scenario)).toEqual([]);
    expect(JSON.stringify(scenario)).not.toMatch(/\bf(?:80|90)\b/);
    expect(scenario.scenes.map((scene) => scene.text).join('\n')).not.toMatch(
      /古い天秤橋|応急の橋|古い橋/,
    );
    for (const id of [
      '300',
      '301',
      '302',
      '312',
      '412',
      '676',
      '759',
      '1160',
      '1161',
      '1170',
      '1171',
      '1172',
      '1173',
      '1181',
      '1182',
      '1183',
      '1184',
    ]) {
      expect(
        scenario.scenes.some((scene) => scene.id === id),
        id,
      ).toBe(false);
    }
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

  it('keeps library counts in sync with the scenario', () => {
    const entries = JSON.parse(
      readFileSync(new URL('../../../scenarios/index.json', import.meta.url), 'utf8'),
    ) as { id: string; scenes: number; results: number }[];
    expect(entries.find((entry) => entry.id === 'gods')).toMatchObject({
      scenes: scenario.scenes.length,
      results: scenario.results.length,
    });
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
        '1. 陽の御子が天地の美を見つめる\n2. 天の庭を造りし者\n3. 博学の王\n4. 嗚呼、天地の美',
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
      expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
        '壁画を調べ直す',
      );
      expect(step.state.stars).toEqual(stars);
    }
  });

  it('does not repeat shrine rewards when solving the mural again', () => {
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

  it('solves the four speaking beams uniquely across all 24 permutations', () => {
    const { engine, step } = setup('651', ['f40', 'f42', 'f45', 'f47']);
    const text = engine.view(step.state, step.global).markdown;
    expect(text).toContain('本当のことを言うのは一本だけ');
    expect(text).toContain('**雲渡り（A）**');
    expect(text).toContain('わしは星継ぎより手前、または手前から二番目だ');
    expect(text).toContain('泉結びまたは天駆けは、僕より手前にいるよ');
    expect(text).toContain('星継ぎは私より手前にいるぞ');
    expect(text).toContain('天駆けまたは星継ぎは、俺より手前さ');
    expect(text).toContain('「または」は、両方当てはまる場合も含む。');
    const letters = ['A', 'B', 'C', 'D'];
    const solutions: string[] = [];
    for (const a of letters)
      for (const b of letters)
        for (const c of letters)
          for (const d of letters) {
            const order = [a, b, c, d];
            if (new Set(order).size !== 4) continue;
            const position = (beam: string) => order.indexOf(beam);
            const truth = [
              position('A') < position('B') || position('A') === 1,
              position('D') < position('B') || position('C') < position('B'),
              position('B') < position('C'),
              position('C') < position('D') || position('B') < position('D'),
            ];
            const answer = order.join('');
            const result = choose(engine, step, '', answer);
            if (truth.filter(Boolean).length === 1) solutions.push(answer);
            expect(result.state.scene, answer).toBe(
              truth.filter(Boolean).length === 1 ? '653' : '652',
            );
          }
    expect(solutions).toEqual(['DCBA']);
  });

  it('provides progressive hints and allows leaving and resuming bridge assembly', () => {
    const { engine, step: initial } = setup('650', ['f40', 'f42', 'f45', 'f47']);
    expect(initial.state.flags).not.toContain('f48');
    let step = choose(engine, initial, '橋のたもとへ向かう');
    const hp = step.state.chara.hp;
    const items = [...step.state.items];
    for (const hint of [
      '一本だけが本当を言っていると仮定してみるのじゃ',
      '一本だけ、とはいかぬのう',
      'どちらかの発言は必ず本当になるはずじゃぞ',
      '星継ぎだけが本当だと仮定して',
    ]) {
      step = choose(engine, step, '', 'ABCD');
      expect(step.state.scene).toBe('652');
      expect(step.state.flags).not.toContain('f48');
      expect(step.state.chara.hp).toBe(hp);
      expect(step.state.items).toEqual(items);
      step = choose(engine, step, 'もう一度考える');
      expect(engine.view(step.state, step.global).markdown).toContain(hint);
    }
    step = follow(engine, step, ['広間へ戻る', '鍛冶の神ペトスの工房', '橋のたもとへ向かう']);
    expect(step.state.params.p06).toBe(4);
    step = choose(engine, step, '', 'DCBA');
    expect(step.state.scene).toBe('653');
    expect(step.state.flags).toContain('f48');
    expect(step.global.results.gods).toContain('r44');
    const results = [...step.global.results.gods!];
    step = follow(engine, step, ['広間へ戻る', '東の架け橋']);
    expect(step.state.scene).toBe('800');
    expect(step.global.results.gods).toEqual(results);
  });

  it('keeps an already opened bridge usable', () => {
    const { engine, step } = setup('600', ['f40', 'f48']);
    const bridge = choose(engine, step, '東の架け橋');
    expect(bridge.state.scene).toBe('800');
    expect(engine.view(bridge.state, bridge.global).markdown).toContain('真新しい鋼の釘');
  });

  it('removes the old bridge routes and the mirror room', () => {
    const { engine, step: initial } = setup('600', ['f40']);
    const bridge = choose(engine, initial, '東の架け橋');
    expect(engine.view(bridge.state, bridge.global).choices.map((c) => c.label)).not.toContain(
      '橋のたもとを調べる',
    );
    const repaired = setup('600', ['f40', 'f48']);
    expect(
      repaired.engine.view(repaired.step.state, repaired.step.global).choices.map((c) => c.label),
    ).not.toContain('橋のたもとを調べる');
  });

  it('removes the ridge puzzle while retaining statues and the exit', () => {
    const { engine, step: initial } = setup('270');
    const view = engine.view(initial.state, initial.global);
    expect(view.choices.map((c) => c.label)).toContain('先へ進む');
    expect(view.choices.map((c) => c.label)).not.toContain('二体の間の石板を調べる');
    expect(view.markdown).not.toContain('石板');
    expect(choose(engine, initial, '日輪を戴いた石像を調べる').state.scene).toBe('271');
    expect(choose(engine, initial, '薔薇を手にした石像を調べる').state.scene).toBe('272');
    expect(choose(engine, initial, '先へ進む').state.scene).toBe('275');
  });

  it('removes the mountain tool event but retains the statue and mountain route', () => {
    const { engine, step: initial } = setup('220');
    const labels = engine.view(initial.state, initial.global).choices.map((choice) => choice.label);
    expect(labels).toEqual(['石像を調べる', '先を急ぐ']);
    expect(choose(engine, initial, '石像を調べる').state.scene).toBe('221');
    expect(choose(engine, initial, '先を急ぐ').state.scene).toBe('225');
    for (const id of ['304', '305', '702', '703', '704', '705']) {
      expect(scenario.scenes.some((scene) => scene.id === id)).toBe(false);
    }
    expect(scenario.items.some((item) => item.id === 'i14')).toBe(false);
    expect(scenario.flags.some((flag) => flag.id === 'f91')).toBe(false);
    expect(scenario.enemies.some((enemy) => enemy.id === 'm60')).toBe(false);
  });

  it('separates mountain statue rewards and prevents repeat collection', () => {
    const enter = (scene: string) => {
      const engine = createEngine(scenario);
      const initial = engine.start(emptyGlobalState());
      initial.state.chara.hp_m = 100;
      initial.state.chara.hp = 40;
      initial.state.chara.mp_m = 60;
      initial.state.chara.mp = 25;
      initial.state.chara.free1 = 0;
      const before = {
        hp: initial.state.chara.hp,
        mp: initial.state.chara.mp,
        wine: initial.state.chara.free1,
        stars: [...initial.state.stars],
      };
      return {
        before,
        engine,
        step: engine.enterScene(initial.state, initial.global, scene),
      };
    };

    const noName = enter('221');
    expect(noName.step.state.stars).toEqual(
      noName.before.stars.map((value, index) => value + [0, 0, 0, 0, 0, 2, 1][index]!),
    );
    expect(noName.step.state.chara).toMatchObject({ hp: 40, mp: 25, free1: 0 });

    const duon = enter('231');
    expect(duon.step.state.chara).toMatchObject({ hp: 40, mp: 25, free1: 1 });
    expect(duon.step.state.stars).toEqual(duon.before.stars);
    const duonReturn = choose(duon.engine, duon.step, 'テラスに戻る');
    expect(
      duon.engine.view(duonReturn.state, duonReturn.global).choices.map((choice) => choice.label),
    ).not.toContain('杯を掲げた石像を調べる');

    const petos = enter('232');
    expect(petos.step.state.stars).toEqual(
      petos.before.stars.map((value, index) => value + [0, 2, 0, 1, 0, 0, 0][index]!),
    );
    expect(petos.step.state.chara).toMatchObject({ hp: 40, mp: 25, free1: 0 });
    const petosReturn = choose(petos.engine, petos.step, 'テラスに戻る');
    expect(
      petos.engine
        .view(petosReturn.state, petosReturn.global)
        .choices.map((choice) => choice.label),
    ).not.toContain('鎚を担いだ石像を調べる');

    const felis = enter('271');
    expect(felis.step.state.chara).toMatchObject({ hp: 55, mp: 25, free1: 0 });
    expect(felis.step.state.stars).toEqual(felis.before.stars);
    const felisReturn = choose(felis.engine, felis.step, '尾根に戻る');
    expect(
      felis.engine
        .view(felisReturn.state, felisReturn.global)
        .choices.map((choice) => choice.label),
    ).not.toContain('日輪を戴いた石像を調べる');

    const vinus = enter('272');
    expect(vinus.step.state.chara).toMatchObject({ hp: 40, mp: 40, free1: 0 });
    expect(vinus.step.state.stars).toEqual(vinus.before.stars);
    const vinusReturn = choose(vinus.engine, vinus.step, '尾根に戻る');
    expect(
      vinus.engine
        .view(vinusReturn.state, vinusReturn.global)
        .choices.map((choice) => choice.label),
    ).not.toContain('薔薇を手にした石像を調べる');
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
    const { engine, step: initial } = setup('758', [], () => 0.95);
    expect(engine.view(initial.state, initial.global).markdown).toContain('星はまだ遠い');
    expect(engine.view(initial.state, initial.global).choices.map((c) => c.label)).not.toContain(
      '星を眺める',
    );
    initial.state.stars[0] = 1;
    let step = choose(engine, initial, '星を眺める');
    step = choose(engine, step, '休息所へ戻る');
    expect(step.state.stars[0]).toBe(1);
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).toContain(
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

  it('resolves each stargazing outcome with the requested odds and effects', () => {
    const expected = [
      { scene: '761', stars: [6, 3, 5, 7, 9, 1, 2], hp: 40, mp: 4 },
      { scene: '762', stars: [5, 3, 5, 7, 10, 1, 2], hp: 40, mp: 4 },
      { scene: '763', stars: [5, 3, 5, 8, 9, 1, 2], hp: 40, mp: 4 },
      { scene: '764', stars: [5, 3, 5, 7, 9, 1, 2], hp: 37, mp: 4 },
      { scene: '765', stars: [5, 3, 5, 7, 9, 1, 2], hp: 32, mp: 4 },
      { scene: '766', stars: [5, 3, 5, 7, 9, 1, 2], hp: 20, mp: 4 },
      { scene: '767', stars: [5, 3, 5, 7, 9, 1, 2], hp: 40, mp: 9 },
      { scene: '768', stars: [2, 1, 2, 3, 4, 0, 1], hp: 50, mp: 20 },
      { scene: '1191', stars: [5, 3, 5, 7, 9, 1, 2], hp: 40, mp: 4 },
      { scene: '1191', stars: [5, 3, 5, 7, 9, 1, 2], hp: 40, mp: 4 },
    ];
    for (const [index, outcome] of expected.entries()) {
      for (const random of [index / 10 + 0.000001, (index + 1) / 10 - 0.000001]) {
        const { engine, step: initial } = setup('758', [], () => random);
        initial.state.stars = [5, 3, 5, 7, 9, 1, 2];
        Object.assign(initial.state.chara, { hp: 40, hp_m: 50, mp: 4, mp_m: 20 });
        const step = choose(engine, initial, '星を眺める');
        expect(step.state.scene).toBe(outcome.scene);
        expect(step.state.stars).toEqual(outcome.stars);
        expect(step.state.chara).toMatchObject({ hp: outcome.hp, mp: outcome.mp });
        expect(step.state.params.p09).toBe(1);
        const saved = structuredClone(step);
        expect(engine.view(saved.state, saved.global).markdown).toBe(
          engine.view(step.state, step.global).markdown,
        );
        const returned = choose(engine, saved, '休息所へ戻る');
        expect(returned.state.stars).toEqual(outcome.stars);
        expect(returned.state.params.p09).toBe(1);
        expect(engine.view(returned.state, returned.global).choices.map((c) => c.label)).toContain(
          '星を眺める',
        );
      }
    }
  });

  it('allows five stargazing events across visits and saved games', () => {
    let random = 0.95;
    const { engine, step: initial } = setup('758', [], () => random);
    initial.state.stars = [8, 0, 0, 0, 0, 0, 0];
    initial.state.chara.mp_m = 20;
    initial.state.chara.mp = 10;
    let step = initial;
    for (const [index, value] of [0.05, 0.15, 0.25, 0.65, 0.75].entries()) {
      random = value;
      step = choose(engine, step, '星を眺める');
      expect(step.state.params.p09).toBe(index + 1);
      const saved = structuredClone(step);
      const savedStars = [...saved.state.stars];
      engine.view(saved.state, saved.global);
      expect(saved.state.params.p09).toBe(index + 1);
      expect(saved.state.stars).toEqual(savedStars);
      step = choose(engine, saved, '休息所へ戻る');
      step = follow(engine, step, ['広間へ戻る', '回廊の休息所に立ち寄る']);
      const labels = engine.view(step.state, step.global).choices.map((c) => c.label);
      if (index < 4) expect(labels).toContain('星を眺める');
      else expect(labels).not.toContain('星を眺める');
    }
    expect(step.state.params.p09).toBe(5);
  });

  it('requires a star again if the wish consumes the last fragment', () => {
    const { engine, step: initial } = setup('758', [], () => 0.75);
    initial.state.stars[0] = 1;
    const wish = choose(engine, initial, '星を眺める');
    const returned = choose(engine, structuredClone(wish), '休息所へ戻る');
    expect(returned.state.params.p09).toBe(1);
    expect(engine.view(returned.state, returned.global).choices.map((c) => c.label)).not.toContain(
      '星を眺める',
    );
    returned.state.stars[0] = 1;
    expect(engine.view(returned.state, returned.global).choices.map((c) => c.label)).toContain(
      '星を眺める',
    );
  });

  it('prevents returning from fatal stargazing damage and caps MP recovery', () => {
    for (const [random, damage] of [
      [0.35, 3],
      [0.45, 8],
      [0.55, 20],
    ] as const) {
      for (const hp of [damage, damage - 1]) {
        const { engine, step: initial } = setup('758', [], () => random);
        initial.state.stars[0] = 1;
        initial.state.chara.hp = hp;
        const step = choose(engine, initial, '星を眺める');
        expect(step.state.chara.hp).toBe(hp - damage);
        expect(engine.view(step.state, step.global).choices.map((c) => c.label)).toEqual([
          'HPが0以下になった',
        ]);
        const ending = choose(engine, step, 'HPが0以下になった');
        expect(ending.state.scene).toBe('9600');
        expect(ending.global.results.gods).toContain('r41');
      }
    }
    const { engine, step: initial } = setup('758', [], () => 0.65);
    initial.state.stars[0] = 1;
    initial.state.chara.mp_m = 20;
    initial.state.chara.mp = 18;
    expect(choose(engine, initial, '星を眺める').state.chara.mp).toBe(20);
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
    expect(engine.view(step.state, step.global).markdown).toContain('村で聞いた話を');
    step = choose(engine, step, '聞いた話を整理する');
    expect(step.state.scene).toBe('113');
    const clues = engine.view(step.state, step.global).markdown;
    expect(clues).toContain('人形まで神に捧げた');
    expect(clues).toContain('真新しい白い家');
    expect(clues).not.toContain('巫女');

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

  it('adds a ruby to the first appearance of the fish in the spring', () => {
    const { engine, step } = setup('820');
    expect(engine.view(step.state, step.global).markdown).toContain(
      '<ruby>魚<rp>（</rp><rt>ガル</rt><rp>）</rp></ruby>',
    );
  });

  it('lets the player hear the three fish and deduce their unique identities', () => {
    const { engine, step: initial } = setup('820');
    let step = initial;
    for (const [label, speech] of [
      ['岩の近くの魚に話しかける', '儂は普通の魚ではないんじゃよ'],
      ['水草の間の魚に話しかける', '僕は神ではないよ'],
      ['泉の底の魚に話しかける', '私は悪魔ではありませんよ'],
    ]) {
      step = choose(engine, step, label!);
      expect(engine.view(step.state, step.global).markdown).toContain(speech);
      step = choose(engine, step, 'ほかの魚の話も聞く');
    }

    const roles = ['god', 'normal', 'devil'] as const;
    const solutions = roles.flatMap((first) =>
      roles.flatMap((second) =>
        roles.flatMap((third) => {
          if (new Set([first, second, third]).size !== 3) return [];
          const statements = [first !== 'normal', second !== 'god', third !== 'devil'];
          const matches = [first, second, third].every(
            (role, i) => role === 'normal' || statements[i] === (role === 'god'),
          );
          return matches ? [[first, second, third]] : [];
        }),
      ),
    );
    expect(solutions).toEqual([['god', 'normal', 'devil']]);
    expect(step.state.chara.free1).toBe(2);
  });

  it.each([
    ['岩の近くの魚に話しかける', 4, '神の魚'],
    ['水草の間の魚に話しかける', 3, '普通の魚'],
  ])('preserves the fish’s shine through delivery: %s', (label, shine, fish) => {
    const { engine, step: initial } = setup('820');
    let step = follow(engine, initial, [label, 'この魚のそばに瓶を浸す']);
    expect(engine.view(step.state, step.global).markdown).toContain(fish);
    step = choose(engine, step, '黄金の酒を引き上げる');
    expect(step.state.chara.free1).toBe(1);
    expect(step.state.items).toContain('i06');
    expect(step.state.chara.free3).toBe(shine);
    expect(step.global.results.gods).toContain('r21');
    step = follow(engine, step, ['東屋へ戻る', 'デュオンのもとへ急ぐ']);
    expect(step.state.chara.free3).toBe(shine);
    expect(engine.view(step.state, step.global).markdown).toContain(`いまの耀きは${shine}だ`);
    const saved = structuredClone(step);
    const road = choose(engine, saved, '駆け出す');
    const safe = choose(engine, road, '回廊を回る');
    expect(choose(engine, safe, '扉を開ける').state.scene).toBe(shine === 4 ? '870' : '862');

    for (let die = 1; die <= 6; die++) {
      const shortcut = choose(engine, structuredClone(road), '中庭を突っ切る');
      const delay = engine
        .view(shortcut.state, shortcut.global)
        .enemies.find((e) => e.id === 'm35');
      if (!delay?.attack || !delay.func) throw new Error('Missing delay attack');
      receiveAttack(
        engine.effectContext(shortcut.state, shortcut.global, []),
        delay.attack,
        delay.func,
        [die, 1],
      );
      const door = choose(engine, shortcut, '中庭を抜けた');
      const result = choose(engine, door, '扉を開ける');
      expect(result.state.scene, `shine ${shine}, die ${die}`).toBe(
        shine - 2 - Math.max(0, die - 4) >= 1 ? '870' : '862',
      );
    }
  });

  it('recovers the stolen bottle and can retry the same fish or choose another', () => {
    const { engine, step: initial } = setup('820');
    let step = follow(engine, initial, ['泉の底の魚に話しかける', 'この魚のそばに瓶を浸す']);
    expect(step.state.scene).toBe('828');
    expect(engine.view(step.state, step.global).enemies[0]?.id).toBe('m36');
    const saved = structuredClone(step);
    step = choose(engine, saved, '瓶を取り返した');
    expect(step.state.chara.free1).toBe(2);
    expect(step.state.items).not.toContain('i06');
    step = follow(engine, step, ['泉の底の魚に話しかける', 'この魚のそばに瓶を浸す']);
    expect(step.state.scene).toBe('828');
    step = follow(engine, step, [
      '瓶を取り返した',
      '岩の近くの魚に話しかける',
      'この魚のそばに瓶を浸す',
      '黄金の酒を引き上げる',
    ]);
    expect(step.state.chara.free1).toBe(1);
    expect(step.state.items.filter((item) => item === 'i06')).toHaveLength(1);
    expect((step.global.results.gods ?? []).filter((id) => id === 'r21')).toHaveLength(1);
  });

  it('retries after weak wine expires without duplicating wine or achievements', () => {
    const { engine, step: initial } = setup('820');
    let step = follow(engine, initial, [
      '水草の間の魚に話しかける',
      'この魚のそばに瓶を浸す',
      '黄金の酒を引き上げる',
      '東屋へ戻る',
      'デュオンのもとへ急ぐ',
      '駆け出す',
      '回廊を回る',
      '扉を開ける',
    ]);
    expect(step.state.scene).toBe('862');
    expect(step.state.chara.free1).toBe(2);
    expect(step.state.items).not.toContain('i06');
    const saved = structuredClone(step);
    step = follow(engine, saved, [
      '泉へ戻る',
      '岩の近くの魚に話しかける',
      'この魚のそばに瓶を浸す',
      '黄金の酒を引き上げる',
    ]);
    expect(step.state.chara.free1).toBe(1);
    expect(step.state.chara.free3).toBe(4);
    expect(step.state.items.filter((item) => item === 'i06')).toHaveLength(1);
    expect((step.global.results.gods ?? []).filter((id) => id === 'r21')).toHaveLength(1);
  });

  it('cannot immerse a bottle without wine and sends a defeated player to the bad ending', () => {
    const withoutWine = setup('820');
    withoutWine.step.state.chara.free1 = 0;
    for (const label of [
      '岩の近くの魚に話しかける',
      '水草の間の魚に話しかける',
      '泉の底の魚に話しかける',
    ]) {
      const fish = choose(withoutWine.engine, withoutWine.step, label);
      expect(
        withoutWine.engine.view(fish.state, fish.global).choices.map((c) => c.label),
      ).not.toContain('この魚のそばに瓶を浸す');
    }

    const battle = setup('828');
    battle.step.state.chara.hp = 0;
    const choices = battle.engine.view(battle.step.state, battle.step.global).choices;
    expect(choices.map((choice) => choice.label)).not.toContain('瓶を取り返した');
    const ending = choose(battle.engine, battle.step, 'HPが0以下になった');
    expect(ending.state.isEnded).toBe(true);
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

  it('prepares the fire with the actual pot, including an old save without one', () => {
    const withPot = setup('642', ['f42']);
    expect(withPot.engine.view(withPot.step.state, withPot.step.global).markdown).toContain(
      'なんだそなたは',
    );
    withPot.step.state.items.push('i01');
    const original = choose(withPot.engine, withPot.step, '＜炎の種＞を受け取る');
    expect(original.state.scene).toBe('643');
    expect(original.state.chara.free2).toBe(18);
    expect(original.state.items).toContain('i01');
    expect(original.state.items).not.toContain('i15');

    const withoutPot = setup('642', ['f42']);
    let substitute = choose(withoutPot.engine, withoutPot.step, '＜炎の種＞を受け取る');
    expect(substitute.state.scene).toBe('641');
    expect(substitute.state.chara.free2).toBe(14);
    expect(substitute.state.items).toEqual(expect.arrayContaining(['i04', 'i15']));
    expect(substitute.state.items).not.toContain('i01');
    const firstFarewell = choose(withoutPot.engine, substitute, 'フェリスに暇を告げる');
    expect(withoutPot.engine.view(firstFarewell.state, firstFarewell.global).markdown).toContain(
      'わたしは美の女神ビヌスに惚れておってな',
    );
    substitute = choose(withoutPot.engine, firstFarewell, '鍛冶の神のもとへ急ぐ');
    expect(withoutPot.engine.view(substitute.state, substitute.global).markdown).toContain('14');
    substitute = follow(withoutPot.engine, substitute, [
      '出発する',
      'Cの石を鳴らす',
      '階段へ進む',
      'BとCを鳴らす',
      '中庭へ進む',
    ]);
    substitute = choose(withoutPot.engine, substitute, 'A・B・Cを鳴らす');
    expect(substitute.state.chara.free2).toBe(9);
    substitute = choose(withoutPot.engine, substitute, '工房へ進む');
    expect(substitute.state.scene).toBe('672');
    expect(withoutPot.engine.view(substitute.state, substitute.global).markdown).not.toContain(
      '宿屋のリーザ',
    );
    substitute = choose(withoutPot.engine, substitute, 'フェリスの頼みを思い出す');
    expect(substitute.state.items).not.toContain('i15');
    expect(substitute.state.flags).toContain('f45');

    const legacy = setup('643', ['f42']);
    const prepared = choose(legacy.engine, legacy.step, '運ぶ道具をフェリスに相談する');
    expect(prepared.state.chara.free2).toBe(14);
    expect(prepared.state.items.filter((item) => item === 'i04')).toHaveLength(1);
    expect(prepared.state.items).toContain('i15');
  });

  it('explains how the stones open the route through the fire transport', () => {
    const { engine, step: initial } = setup('662');
    initial.state.chara.free2 = 18;
    expect(engine.view(initial.state, initial.global).markdown).toContain('欠けた床に光の足場');

    let step = choose(engine, initial, 'Cの石を鳴らす');
    expect(engine.view(step.state, step.global).markdown).toContain('光の足場が現れた');
    step = choose(engine, step, '階段へ進む');
    expect(engine.view(step.state, step.global).markdown).toContain('足場の両端を支える');
    step = choose(engine, step, 'BとCを鳴らす');
    expect(engine.view(step.state, step.global).markdown).toContain('光の足場が現れた');
    step = choose(engine, step, '中庭へ進む');
    expect(engine.view(step.state, step.global).markdown).toContain('三つの留め金');
    step = choose(engine, step, 'A・B・Cを鳴らす');
    expect(engine.view(step.state, step.global).markdown).toContain('出口の扉が開いた');
    expect(step.state.chara.free2).toBe(13);
  });

  it('calculates every two-stone resonance loss from the puzzle rules', () => {
    const outcomes = [
      ['AとBを鳴らす', '667', 2],
      ['AとCを鳴らす', '668', 3],
      ['AとDを鳴らす', '671', 4],
      ['BとCを鳴らす', '669', 1],
      ['BとDを鳴らす', '667', 2],
      ['CとDを鳴らす', '668', 3],
    ] as const;

    for (const [label, scene, loss] of outcomes) {
      const { engine, step } = setup('666');
      step.state.chara.free2 = 18;
      const result = choose(engine, step, label);
      expect(result.state.scene).toBe(scene);
      expect(result.state.chara.free2).toBe(18 - loss);
      expect(engine.view(result.state, result.global).markdown).toContain(
        `残りの鍋の耐久：${18 - loss}`,
      );
      expect(engine.view(result.state, result.global).markdown).toContain('光の足場が現れた');
    }
  });

  it('uses parity for the first puzzle and makes the staircase clue free', () => {
    const outcomes = [
      ['Aの石を鳴らす', 17],
      ['Bの石を鳴らす', 17],
      ['Cの石を鳴らす', 18],
      ['Dの石を鳴らす', 17],
    ] as const;
    for (const [label, remaining] of outcomes) {
      const { engine, step } = setup('662');
      step.state.chara.free2 = 18;
      const result = choose(engine, step, label);
      expect(result.state.chara.free2).toBe(remaining);
    }

    for (const scene of ['662', '670']) {
      const { engine, step } = setup(scene);
      expect(
        engine.view(step.state, step.global).choices.map((choice) => choice.label),
      ).not.toContain('考える手掛かりを読む');
    }

    const { engine, step } = setup('666');
    step.state.chara.free2 = 14;
    const hint = choose(engine, step, '考える手掛かりを読む');
    expect(hint.state.chara.free2).toBe(14);
    const returned = choose(engine, hint, '石の組を選び直す');
    expect(returned.state.chara.free2).toBe(14);
  });

  it('accepts both minimum-loss three-stone sets and applies the complete-resonance penalty', () => {
    const outcomes = [
      ['A・B・Cを鳴らす', '673', 4],
      ['A・B・Dを鳴らす', '675', 5],
      ['A・C・Dを鳴らす', '677', 11],
      ['B・C・Dを鳴らす', '673', 4],
    ] as const;

    for (const [label, scene, loss] of outcomes) {
      const { engine, step } = setup('670');
      step.state.chara.free2 = 18;
      const result = choose(engine, step, label);
      expect(result.state.scene).toBe(scene);
      expect(result.state.chara.free2).toBe(18 - loss);
      expect(engine.view(result.state, result.global).markdown).toContain(
        `残りの鍋の耐久：${18 - loss}`,
      );
      expect(engine.view(result.state, result.global).markdown).toContain('出口の扉が開いた');
      expect(choose(engine, result, '工房へ進む').state.scene).toBe('672');
    }
  });

  it('destroys the thin pot when maximum cumulative puzzle damage exceeds its durability', () => {
    const largePot = setup('662');
    largePot.step.state.chara.free2 = 18;
    let largeResult = choose(largePot.engine, largePot.step, 'Aの石を鳴らす');
    largeResult = choose(largePot.engine, largeResult, '階段へ進む');
    largeResult = choose(largePot.engine, largeResult, 'AとDを鳴らす');
    largeResult = choose(largePot.engine, largeResult, '中庭へ進む');
    largeResult = choose(largePot.engine, largeResult, 'A・C・Dを鳴らす');
    expect(largeResult.state.chara.free2).toBe(2);
    expect(choose(largePot.engine, largeResult, '工房へ進む').state.scene).toBe('672');

    const { engine, step } = setup('662');
    step.state.chara.free2 = 14;
    let result = choose(engine, step, 'Aの石を鳴らす');
    expect(result.state.chara.free2).toBe(13);
    result = choose(engine, result, '階段へ進む');
    result = choose(engine, result, 'AとDを鳴らす');
    expect(result.state.chara.free2).toBe(9);
    result = choose(engine, result, '中庭へ進む');
    result = choose(engine, result, 'A・C・Dを鳴らす');
    expect(result.state.chara.free2).toBe(-2);
    expect(engine.view(result.state, result.global).choices.map((choice) => choice.label)).toEqual([
      '鍋が燃え尽きた（鍋の耐久が0以下）',
    ]);
  });

  it('does not repeat puzzle damage when viewing or resuming an outcome scene', () => {
    const { engine, step } = setup('662');
    step.state.chara.free2 = 1;
    const result = choose(engine, step, 'Aの石を鳴らす');
    expect(result.state.scene).toBe('663');
    expect(result.state.chara.free2).toBe(0);
    const saved = structuredClone(result);
    expect(engine.view(saved.state, saved.global).markdown).toContain('残りの鍋の耐久：0');
    expect(saved.state.chara.free2).toBe(0);
    expect(choose(engine, saved, '鍋が燃え尽きた（鍋の耐久が0以下）').state.scene).toBe('679');
  });

  it('allows retrying after the fire pot is destroyed at any transport stage', () => {
    for (const scene of ['663', '667', '668', '669', '671', '673', '675', '677']) {
      for (const remaining of [1, 0, -1]) {
        const { engine, step } = setup(scene, ['f40', 'f41', 'f42', 'f43', 'f04']);
        step.state.items.push('i01', 'i04');
        step.state.chara.free2 = remaining;
        const failure = '鍋が燃え尽きた（鍋の耐久が0以下）';
        expect(
          engine
            .view(step.state, step.global)
            .choices.map((c) => c.label)
            .includes(failure),
        ).toBe(remaining <= 0);
        if (remaining > 0) continue;
        const result = choose(engine, step, failure);
        expect(result.state.scene).toBe('679');
        expect(result.state.isEnded).toBe(false);
        expect(result.state.items).not.toContain('i01');
        expect(result.state.items).not.toContain('i04');
        expect(result.state.flags).toEqual(expect.arrayContaining(['f97', 'f99']));
        expect(result.global.results.gods).toContain('r17');
        expect(choose(engine, result, '広間へ戻る').state.scene).toBe('600');
      }
    }
  });

  it('lets the player retry after cutting the thread while keeping the fatal hand-carry choice', () => {
    const { engine, step } = setup('1176');
    step.state.items.push('i04', 'i15');
    const result = choose(engine, step, '糸を切って鍋底に置く');
    expect(result.state.scene).toBe('1177');
    expect(result.state.items).not.toContain('i15');
    expect(result.state.isEnded).toBe(false);
    expect(result.state.flags).toEqual(expect.arrayContaining(['f97', 'f99']));
    expect(result.global.results.gods).toContain('r54');
    expect(choose(engine, result, '広間へ戻る').state.scene).toBe('600');
    const hands = setup('1174');
    const fatal = choose(hands.engine, hands.step, '炎を手に持ったまま駆け出す');
    expect(fatal.state.isEnded).toBe(true);
    expect(fatal.global.results.gods).toContain('r53');
  });

  it.each([
    ['663', '鍋が燃え尽きた（鍋の耐久が0以下）', 'r17'],
    ['1176', '糸を切って鍋底に置く', 'r54'],
  ])('retries fire failure at %s and completes the bridge', (scene, label, result) => {
    const { engine, step: initial } = setup(scene, ['f04', 'f40', 'f41', 'f42', 'f43']);
    initial.state.items.push('i01', 'i04');
    initial.state.chara.free2 = 0;
    let step = choose(engine, initial, label);
    expect(step.global.results.gods).toContain(result);
    step = follow(engine, step, ['広間へ戻る', '最上層（太陽の神の宮）', '最上層に辿り着いた']);
    let text = engine.view(step.state, step.global).markdown;
    expect(text).toContain('炎を届けられなかったのか');
    expect(text).not.toContain('なんだそなたは');
    step = structuredClone(step);
    step = choose(engine, step, '＜炎の種＞を受け取る');
    expect(step.state.chara.free2).toBe(14);
    expect(step.state.items).toContain('i15');
    expect(step.state.flags).toContain('f99');
    text = engine.view(step.state, step.global).markdown;
    expect(text).toContain('鍋も失ったのだな');
    expect(text).not.toContain('運ぶ鍋も持っておらぬのか');
    step = choose(engine, step, 'フェリスに暇を告げる');
    text = engine.view(step.state, step.global).markdown;
    expect(text).toContain('今度は慌てずに運ぶのだぞ');
    expect(text).not.toContain('わたしは美の女神ビヌスに惚れておってな');
    step = choose(engine, step, '鍛冶の神のもとへ急ぐ');
    expect(step.state.flags).not.toContain('f99');
    step = follow(engine, step, [
      '出発する',
      'Cの石を鳴らす',
      '階段へ進む',
      'BとCを鳴らす',
      '中庭へ進む',
      'A・B・Cを鳴らす',
      '工房へ進む',
      'フェリスの頼みを思い出す',
      '広間へ戻る',
      '大樹＜ユイターの杖＞の梢',
    ]);
    step = fruitFromInsectKing(engine, step);
    step = follow(engine, step, [
      '最上層（太陽の神の宮）',
      '広間へ戻る',
      '鍛冶の神ペトスの工房',
      '橋のたもとへ向かう',
    ]);
    expect(step.state.flags).not.toContain('f48');
    step = choose(engine, step, '', 'DCBA');
    expect(step.state.flags).toEqual(expect.arrayContaining(['f45', 'f47', 'f48']));
    expect(step.global.results.gods).toEqual(expect.arrayContaining([result, 'r44']));
  });

  it('uses a large pot brought to Felis after a failed delivery', () => {
    const { engine, step: initial } = setup('642', ['f42', 'f43', 'f97', 'f99']);
    initial.state.items.push('i01');
    let step = choose(engine, initial, '＜炎の種＞を受け取る');
    expect(step.state.scene).toBe('643');
    expect(step.state.chara.free2).toBe(18);
    expect(engine.view(step.state, step.global).markdown).toContain('今度も糸で吊るしてやろう');
    step = follow(engine, structuredClone(step), ['フェリスに暇を告げる', '鍛冶の神のもとへ急ぐ']);
    expect(step.state.flags).not.toContain('f99');
    expect(step.state.items).toEqual(expect.arrayContaining(['i01', 'i04']));
    expect(step.state.items).not.toContain('i15');
  });

  it('lets the player visit the inn once for its reward, with or without the pot', () => {
    for (const lisa of [false, true]) {
      for (const pot of ['present', 'never', 'burned'] as const) {
        const flags = lisa ? ['f63'] : [];
        if (pot !== 'never') flags.push('f04');
        if (pot === 'burned') flags.push('f97');
        const { engine, step: initial } = setup('1040', flags);
        if (pot === 'present') initial.state.items.push('i01');
        const originalStars = initial.state.stars[1]!;
        expect(
          engine
            .view(initial.state, initial.global)
            .choices.filter((choice) => choice.label === '宿屋'),
        ).toHaveLength(1);
        let step = choose(engine, initial, '宿屋');
        expect(step.state.scene).toBe(
          pot === 'present' ? (lisa ? '1048' : '1049') : lisa ? '1043' : '1045',
        );
        expect(step.state.stars[1]).toBe(originalStars + 1);
        expect(step.state.flags).toContain('f98');
        expect(step.state.items).not.toContain('i01');
        const text = engine.view(step.state, step.global).markdown;
        expect(text.includes('大鍋を返')).toBe(pot === 'present');
        expect(text).not.toContain('黒焦げ');
        expect((step.global.results.gods ?? []).includes('r34')).toBe(lisa);

        step = follow(engine, step, ['広場へ戻る', '宿屋']);
        expect(step.state.scene).toBe('1047');
        expect(step.state.stars[1]).toBe(originalStars + 1);
      }
    }

    const usedPot = setup('1040', ['f04', 'f45']);
    usedPot.step.state.items.push('i01');
    const returned = choose(usedPot.engine, usedPot.step, '宿屋');
    expect(usedPot.engine.view(returned.state, returned.global).markdown).toContain('焦げ跡');
  });

  it('recognizes an old save that already returned the pot without duplicating the inn reward', () => {
    for (const lisa of [false, true]) {
      const { engine, step: initial } = setup('1040', lisa ? ['f04', 'f63'] : ['f04']);
      initial.state.stars[1] = 5;
      if (lisa) initial.global.results.gods = ['r34'];
      let step = choose(engine, initial, '宿屋');
      expect(step.state.scene).toBe('1047');
      expect(step.state.stars[1]).toBe(5);
      step = follow(engine, step, ['広場へ戻る', '宿屋']);
      expect(step.state.stars[1]).toBe(5);
      expect((step.global.results.gods ?? []).includes('r34')).toBe(lisa);
    }
  });

  it('resumes old saves inside the inn without granting the reward again', () => {
    for (const [scene, lisa] of [
      ['1048', true],
      ['1049', false],
    ] as const) {
      const { engine, step } = setup('1040', lisa ? ['f04', 'f63'] : ['f04']);
      step.state.scene = scene;
      step.state.stars[1] = 5;
      if (lisa) step.global.results.gods = ['r34'];
      expect(engine.view(step.state, step.global).markdown).toContain('大鍋を返');
      const returned = follow(engine, step, ['広場へ戻る', '宿屋']);
      expect(returned.state.scene).toBe('1047');
      expect(returned.state.stars[1]).toBe(5);
      expect((returned.global.results.gods ?? []).includes('r34')).toBe(lisa);
    }
  });

  it('shows no battle during the three fire transport puzzles', () => {
    const { engine, step } = setup('662');
    for (const scene of ['662', '666', '670']) {
      const current = engine.enterScene(step.state, step.global, scene);
      expect(scenario.scenes.find((item) => item.id === scene)?.enemies).toBeUndefined();
      expect(engine.view(current.state, current.global).enemies).toHaveLength(0);
    }
  });

  it('opens the repaired bridge and takes the god fish’s wine through to the ending', () => {
    const { engine, step: initial } = setup('600', ['f40', 'f41', 'f42', 'f43', 'f45', 'f47']);
    let step = follow(engine, initial, ['鍛冶の神ペトスの工房', '橋のたもとへ向かう']);
    step = choose(engine, step, '', 'DCBA');
    step = follow(engine, step, [
      '東の岸へ渡る',
      '東屋へ向かう',
      '泉へ向かう',
      '岩の近くの魚に話しかける',
      'この魚のそばに瓶を浸す',
      '黄金の酒を引き上げる',
      '東屋へ戻る',
      'デュオンのもとへ急ぐ',
      '駆け出す',
      '回廊を回る',
      '扉を開ける',
      '女の子の様子を見守る',
    ]);
    expect(step.state.scene).toBe('876');
    expect(step.state.flags).toEqual(expect.arrayContaining(['f48', 'f52', 'f47']));
    expect(step.global.results.gods).toEqual(expect.arrayContaining(['r44', 'r23']));
    step = follow(engine, step, ['広間へ戻る', '東の架け橋', '東屋へ向かう', '竪琴を受け取る']);
    step = choose(engine, step, 'ビヌスの話を聞く');
    expect(engine.view(step.state, step.global).markdown).toContain(
      'さっき、フェリスがこれを持ってきた',
    );
    step = choose(engine, step, 'メモを並べてみる');
    step = choose(engine, step, '', 'CFBEAD');
    expect(step.state.scene).toBe('916');
    expect(step.state.flags).toContain('f55');
    step = follow(engine, step, ['庭園へ戻る', 'ユイターの声がした断崖']);
    expect(step.state.scene).toBe('930');
    step = choose(engine, step, '竪琴を構える');
    expect(step.state.scene).toBe('932');
    step = choose(engine, step, '', '138413865');
    step = follow(engine, step, [
      'なぜすぐに取り返そうとしなかったのか',
      'はい',
      '村から預かった葡萄酒のことを話す',
      '葡萄酒を1本献上する',
      'ユイターとの話に戻る',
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

  it('resolves the wine offering according to the remaining bottles', () => {
    for (const wine of [-1, 0, 1, 2, 7]) {
      const { engine, step: initial } = setup('946', ['f51', 'f52']);
      initial.state.chara.free1 = wine;
      const discussion = choose(engine, initial, '村から預かった葡萄酒のことを話す');
      const view = engine.view(discussion.state, discussion.global);
      expect(view.markdown).toContain('アンナの治療に使った');
      expect(discussion.state.flags).toContain('f56');
      if (wine <= 0) {
        expect(view.choices.map((choice) => choice.label)).not.toContain('葡萄酒を1本献上する');
        const next = choose(engine, discussion, '話を終える');
        expect(next.state.scene).toBe('953');
        expect(next.state.chara.free1).toBe(wine);
        expect(
          engine.view(next.state, next.global).choices.map((choice) => choice.label),
        ).not.toContain('村から預かった葡萄酒のことを話す');
        continue;
      }

      expect(view.markdown).toContain(`残り：${wine}本`);
      for (const [label, expected, target] of [
        ['葡萄酒を1本献上する', wine - 1, '942'],
        ['残りの葡萄酒をすべて献上する', 0, '943'],
        ['葡萄酒を村へ持ち帰る', wine, '953'],
      ] as const) {
        const { engine: branchEngine, step: branchInitial } = setup('946', ['f51', 'f52']);
        branchInitial.state.chara.free1 = wine;
        let step = choose(branchEngine, branchInitial, '村から預かった葡萄酒のことを話す');
        step = choose(branchEngine, step, label);
        expect(step.state.scene).toBe(target);
        expect(step.state.chara.free1).toBe(expected);
        expect(step.global.results.gods ?? []).not.toContain('r11');
        const savedState = structuredClone(step.state);
        branchEngine.view(savedState, structuredClone(step.global));
        expect(savedState.chara.free1).toBe(expected);
        if (target !== '953') {
          step = choose(branchEngine, step, 'ユイターとの話に戻る');
        }
        expect(step.state.scene).toBe('953');
        expect(branchEngine.view(step.state, step.global).choices.map((c) => c.label)).toEqual([
          '麓の村へ',
        ]);
      }
    }

    const legacy = setup('941');
    legacy.step.state.chara.free1 = 0;
    expect(legacy.engine.view(legacy.step.state, legacy.step.global).markdown).not.toContain(
      'アンナの治療に使った',
    );
  });

  it('returns or keeps wine after either ending route without repeating effects', () => {
    for (const wine of [1, 2, 7]) {
      for (const [label, expected] of [
        ['残りの葡萄酒をおやじに返す', 0],
        ['残りの葡萄酒を手元に残す', wine],
      ] as const) {
        const happy = setup('1034');
        happy.step.state.chara.free1 = wine;
        let step = choose(happy.engine, happy.step, label);
        expect(step.state.chara.free1).toBe(expected);
        const savedState = structuredClone(step.state);
        happy.engine.view(savedState, structuredClone(step.global));
        expect(savedState.chara.free1).toBe(expected);
        step = choose(happy.engine, step, '村を歩く');
        expect(step.state.scene).toBe('1040');

        const declined = setup('944');
        declined.step.state.chara.free1 = wine;
        step = follow(declined.engine, declined.step, ['いいえ', '麓の村へ戻る', label]);
        expect(step.state.chara.free1).toBe(expected);
        expect(declined.engine.view(step.state, step.global)).toMatchObject({
          bgm: 'village.m4a',
          bgmSource: 'scene',
        });
        const declinedSave = structuredClone(step.state);
        declined.engine.view(declinedSave, structuredClone(step.global));
        expect(declinedSave.chara.free1).toBe(expected);
        step = choose(declined.engine, step, '村を後にする');
        expect(step.state.scene).toBe('945');
        expect(step.state.isEnded).toBe(true);
        expect(step.global.results.gods).toContain('r27');
        expect(declined.engine.view(step.state, step.global).markdown).not.toContain(
          '君とアンナは、天上界を後にした',
        );
      }
    }

    for (const wine of [-1, 0]) {
      const happy = setup('1034');
      happy.step.state.chara.free1 = wine;
      expect(choose(happy.engine, happy.step, '村を歩く').state.chara.free1).toBe(wine);
      const declined = setup('944');
      declined.step.state.chara.free1 = wine;
      const ending = choose(declined.engine, declined.step, 'いいえ');
      expect(ending.state.scene).toBe('945');
      expect(ending.state.chara.free1).toBe(wine);
      expect(declined.engine.view(ending.state, ending.global).markdown).toContain(
        '君とアンナは、天上界を後にした',
      );
    }

    const savedBeforeDecline = setup('945');
    expect(
      savedBeforeDecline.engine.view(savedBeforeDecline.step.state, savedBeforeDecline.step.global)
        .markdown,
    ).toContain('君とアンナは、天上界を後にした');
  });

  it('allows the wine and Lisa conversations in either order without repeating them', () => {
    for (const label of [
      '葡萄酒を1本献上する',
      '残りの葡萄酒をすべて献上する',
      '葡萄酒を村へ持ち帰る',
    ]) {
      for (const lisaFirst of [false, true]) {
        const { engine, step: initial } = setup('940', ['f51', 'f52', 'f62']);
        initial.state.chara.free1 = 2;
        let step = follow(engine, initial, ['なぜすぐに取り返そうとしなかったのか', 'はい']);
        expect(step.state.scene).toBe('946');
        const lisa = 'ついでに、ガマにされた娘のことを頼む';
        const wine = '村から預かった葡萄酒のことを話す';
        if (lisaFirst) {
          step = follow(engine, step, [lisa, 'ユイターとの話に戻る']);
          expect(step.state.flags).toContain('f63');
          const choices = engine.view(step.state, step.global).choices.map((c) => c.label);
          expect(choices).not.toContain(lisa);
          expect(choices).toContain(wine);
        }
        step = follow(engine, step, [wine, label]);
        if (step.state.scene !== '953') step = choose(engine, step, 'ユイターとの話に戻る');
        expect(step.state.chara.free1).toBe(
          label === '葡萄酒を1本献上する' ? 1 : label === '残りの葡萄酒をすべて献上する' ? 0 : 2,
        );
        expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
          wine,
        );
        if (!lisaFirst) step = follow(engine, step, [lisa, 'ユイターとの話に戻る']);
        expect(step.state.flags).toEqual(expect.arrayContaining(['f54', 'f56', 'f63']));
        expect(engine.view(step.state, step.global)).toMatchObject({
          bgm: 'heaven.m4a',
          bgmSource: 'group',
        });
        expect(engine.view(step.state, step.global).choices.map((c) => c.label)).toEqual([
          '麓の村へ',
        ]);
        expect(step.global.results.gods?.filter((result) => result === 'r26')).toHaveLength(1);
        step = choose(engine, step, '麓の村へ');
        expect(step.state.scene).toBe('950');
      }
    }
  });

  it('lets the player leave without either optional conversation', () => {
    for (const topic of ['neither', 'wine', 'lisa', 'no-lisa'] as const) {
      const { engine, step: initial } = setup('940', topic === 'no-lisa' ? [] : ['f62']);
      let step = follow(engine, initial, ['なぜすぐに取り返そうとしなかったのか', 'はい']);
      const initialChoices = engine
        .view(step.state, step.global)
        .choices.map((choice) => choice.label);
      expect(initialChoices.includes('ついでに、ガマにされた娘のことを頼む')).toBe(
        topic !== 'no-lisa',
      );
      if (topic === 'wine') {
        step = follow(engine, step, ['村から預かった葡萄酒のことを話す', '葡萄酒を村へ持ち帰る']);
      } else if (topic === 'lisa') {
        step = follow(engine, step, [
          'ついでに、ガマにされた娘のことを頼む',
          'ユイターとの話に戻る',
        ]);
      }
      const departure = choose(engine, step, '麓の村へ');
      expect(departure.state.scene).toBe('950');
      expect(departure.state.chara.free1).toBe(2);
      expect(departure.state.flags.includes('f56')).toBe(topic === 'wine');
      expect(departure.state.flags.includes('f63')).toBe(topic === 'lisa');
    }
  });

  it('keeps the wine for the village when the player declines the request', () => {
    for (const wine of [0, 2]) {
      const { engine, step: initial } = setup('940', ['f62']);
      initial.state.chara.free1 = wine;
      const refused = follow(engine, initial, ['なぜすぐに取り返そうとしなかったのか', 'いいえ']);
      expect(refused.state.chara.free1).toBe(wine);
      expect(refused.state.flags).not.toContain('f56');
      expect(refused.state.flags).not.toContain('f63');
      if (wine > 0) {
        const village = choose(engine, refused, '麓の村へ戻る');
        expect(village.state.scene).toBe('949');
        const returned = choose(engine, village, '残りの葡萄酒をおやじに返す');
        expect(returned.state.chara.free1).toBe(0);
      } else {
        expect(refused.state.scene).toBe('945');
        expect(refused.state.isEnded).toBe(true);
      }
    }
  });

  it('keeps the fire-and-fruit route available through the insect king', () => {
    const { engine, step: initial } = setup('600', ['f40', 'f41']);
    initial.state.items.push('i01');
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
      'Cの石を鳴らす',
      '階段へ進む',
      'BとCを鳴らす',
      '中庭へ進む',
      'A・B・Cを鳴らす',
      '工房へ進む',
      'フェリスの頼みを思い出す',
      '広間へ戻る',
      '大樹＜ユイターの杖＞の梢',
    ]);
    step = fruitFromInsectKing(engine, step);
    step = follow(engine, step, ['最上層（太陽の神の宮）', '広間へ戻る', '鍛冶の神ペトスの工房']);
    expect(step.state.scene).toBe('650');
    expect(step.state.flags).toEqual(expect.arrayContaining(['f45', 'f47']));
    expect(step.state.flags).not.toContain('f48');
    step = choose(engine, step, '橋のたもとへ向かう');
    step = choose(engine, step, '', 'DCBA');
    expect(step.state.flags).toContain('f48');
    step = follow(engine, step, ['広間へ戻る', '東の架け橋']);
    expect(step.state.scene).toBe('800');
    expect(engine.view(step.state, step.global).markdown).toContain('真新しい鋼の釘');
  });

  it('introduces the elder after all three experiences in every order, even when thorns miss', () => {
    const routes = [
      { path: ['左の枝へ', '枝の上を進む', '果実を奪おうとする'], flag: 'f101' },
      { path: ['左の枝へ', '茂みに潜り込む', '棘を避けて進む'], flag: 'f102' },
      { path: ['右の枝へ', '靄の先へ進む'], flag: 'f103' },
    ];
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (const random of [() => 0, () => 0.999]) {
      for (const order of orders) {
        const { engine, step: initial } = setup('700', ['f45'], random);
        initial.state.chara.hp_m = 100;
        initial.state.chara.hp = 100;
        initial.state.chara.mp_m = 30;
        initial.state.chara.mp = 13;
        const stars = [...initial.state.stars];
        let step = initial;
        for (let i = 0; i < order.length; i++) {
          const route = routes[order[i]!]!;
          step = follow(engine, step, route.path);
          if (route.flag === 'f101') step = loseInsectFight(engine, step);
          expect(step.state.flags).toContain(route.flag);
          expect(step.state.stars).toEqual(stars);
          expect(engine.view(step.state, step.global).choices.map((c) => c.label)).toEqual([
            '幹へ戻る',
          ]);
          expect(step.state.flags).not.toContain('f104');
          step = choose(engine, structuredClone(step), '幹へ戻る');
          expect(step.state.scene).toBe(i === 2 ? '718' : '700');
        }
        expect(engine.view(step.state, step.global).markdown).toContain('年を重ねた甲冑虫');
        step = follow(engine, step, ['幹へ戻る', '長老に話しかける']);
        expect(step.state.scene).toBe('720');
        step = follow(engine, step, ['幹へ戻る', '右の枝へ', '靄の先へ進む', '幹へ戻る']);
        expect(step.state.scene).toBe('700');
        expect(choose(engine, step, '長老に話しかける').state.scene).toBe('720');
        const fresh = engine.start(step.global);
        expect(fresh.state.flags).not.toEqual(expect.arrayContaining(['f101']));
      }
    }
  });

  it('does not count turning back before the battle, thorns, or mist', () => {
    const { engine, step: initial } = setup('700');
    const step = follow(engine, initial, [
      '左の枝へ',
      '枝の上を進む',
      '幹へ戻る',
      '左の枝へ',
      '茂みに潜り込む',
      '幹へ戻る',
      '右の枝へ',
      '幹へ戻る',
    ]);
    expect(step.state.flags.filter((flag) => /^f10[1-4]$/.test(flag))).toEqual([]);
    expect(step.state.scene).toBe('700');
  });

  it('uses the standard battle UI and retains damage after a miss', () => {
    const { engine, step: initial } = setup('700');
    initial.state.chara.hp = 100;
    initial.state.chara.hp_m = 100;
    let step = follow(engine, initial, ['左の枝へ', '枝の上を進む', '果実を奪おうとする']);
    const hit = (dice: number[]) => {
      const enemy = engine.view(step.state, step.global).enemies[0];
      if (!enemy) throw new Error('Missing insect');
      return attackEnemy(
        engine.effectContext(step.state, step.global, []),
        enemy,
        Number(step.state.params.p08),
        dice,
      );
    };
    expect(step.state.scene).toBe('701');
    expect(step.state.params.p08).toBe(3);
    expect(hit([1, 1]).hp).toBe(3);
    expect(step.state.params.p08).toBe(3);
    expect(hit([6, 6]).hp).toBe(2);
    expect(step.state.params.p08).toBe(2);
    expect(hit([4, 6]).hp).toBe(2);
    expect(step.state.params.p08).toBe(2);
    expect(hit([6, 6]).hp).toBe(1);
    expect(step.state.params.p08).toBe(1);
    expect(hit([6, 6]).hp).toBe(0);
    expect(step.state.params.p08).toBe(0);
    step = choose(engine, step, '甲冑虫を撃退した');
    expect(step.state.items).toContain('i05');
    expect(choose(engine, step, '広間へ戻る').state.scene).toBe('600');
  });

  it('preserves the near-impossible hit chance and the strong enemy attack', () => {
    const { engine, step } = setup('700');
    const enemy = scenario.enemies.find((entry) => entry.id === 'm63');
    if (!enemy?.func || !enemy.funcOpp || !enemy.attack) throw new Error('Missing insect');
    const rolls = Array.from({ length: 36 }, (_, i) => [Math.floor(i / 6) + 1, (i % 6) + 1]);
    expect(
      rolls.filter((roll) => computeDamage(enemy.funcOpp!, roll, step.state.chara) > 0),
    ).toEqual([[6, 6]]);
    for (const hp of [50, 100]) {
      for (const roll of rolls) {
        step.state.chara.hp = hp;
        step.state.bonus = 'gi14';
        const result = receiveAttack(
          engine.effectContext(step.state, step.global, []),
          enemy.attack,
          enemy.func,
          roll,
        );
        expect(result.kind).toBe('damage');
        expect(hp - step.state.chara.hp).toBeGreaterThanOrEqual(80);
        expect(Math.max(0, computeDamage(enemy.funcOpp, roll, step.state.chara))).toBe(
          roll[0] === 6 && roll[1] === 6 ? 1 : 0,
        );
      }
    }
  });

  it('provides all testimony and exactly one consistent ranking', () => {
    const { engine, step } = setup('720', ['f101', 'f102', 'f103', 'f104']);
    const names = ['アムシ', 'カムシ', 'サムシ', 'タムシ', 'ナムシ'];
    const statements = [
      'ナムシは2位だな',
      'タムシは2位だぜ',
      'カムシは2位だったよ',
      'サムシは3位ですよ',
      'プププ…',
    ];
    for (const [i, name] of names.entries()) {
      const talk = choose(engine, step, `${name}の話を聞く`);
      expect(engine.view(talk.state, talk.global).markdown).toContain(statements[i]);
      expect(choose(engine, talk, '虫たちの前に戻る').state.scene).toBe('720');
    }
    const permutations = (items: string[]): string[][] =>
      items.length
        ? items.flatMap((item) =>
            permutations(items.filter((x) => x !== item)).map((p) => [item, ...p]),
          )
        : [[]];
    const claims = [
      ['アムシ', 'ナムシ', 2],
      ['カムシ', 'タムシ', 2],
      ['サムシ', 'カムシ', 2],
      ['タムシ', 'サムシ', 3],
    ] as const;
    const solutions = permutations(names).filter((order) =>
      claims.every(
        ([speaker, target, rank]) =>
          (order.indexOf(target) + 1 === rank) === order.indexOf(speaker) < order.indexOf(target),
      ),
    );
    expect(solutions).toEqual([['カムシ', 'タムシ', 'サムシ', 'ナムシ', 'アムシ']]);
    const hint = choose(engine, step, '考える手掛かりを聞く');
    expect(choose(engine, hint, 'もう少し助言を聞く').state.scene).toBe('729');
  });

  it('charges each wrong answer, permits retry, and treats HP zero as ordinary death', () => {
    for (const name of ['アムシ', 'サムシ', 'タムシ', 'ナムシ']) {
      const { engine, step } = setup('720', ['f104']);
      step.state.chara.hp = 8;
      step.state.chara.mp = 3;
      const incorrect = follow(engine, structuredClone(step), ['虫王を選ぶ', name]);
      expect(incorrect.state.chara.hp).toBe(1);
      expect(incorrect.state.chara.mp).toBe(-4);
      expect(choose(engine, incorrect, 'もう一度考える').state.scene).toBe('720');
      expect(choose(engine, incorrect, '幹へ戻る').state.scene).toBe('700');

      step.state.chara.hp = 7;
      const fatal = follow(engine, step, ['虫王を選ぶ', name]);
      expect(fatal.state.chara.hp).toBe(0);
      const choices = engine.view(fatal.state, fatal.global).choices.map((choice) => choice.label);
      expect(choices).toEqual(['力尽きた']);
      const ending = choose(engine, fatal, '力尽きた');
      expect(ending.state.isEnded).toBe(true);
      expect(ending.state.scene).toBe('9600');
    }
  });

  it('does not undo a fatal wrong answer when a scene bonus restores HP', () => {
    const { engine, step } = setup('721', ['f104'], () => 0);
    step.state.chara.hp = 7;
    step.state.bonus = 'gi08';
    const fatal = choose(engine, step, 'アムシ');
    expect(fatal.state.chara.hp).toBe(1);
    expect(choose(engine, fatal, '力尽きた').state.scene).toBe('9600');
  });

  it('awards the fruit once after a retry and allows delivery to Felis', () => {
    const { engine, step: initial } = setup('720', [
      'f42',
      'f43',
      'f45',
      'f101',
      'f102',
      'f103',
      'f104',
    ]);
    initial.state.chara.hp = 50;
    let step = follow(engine, initial, [
      '虫王を選ぶ',
      'アムシ',
      'もう一度考える',
      '虫王を選ぶ',
      'カムシ',
    ]);
    expect(step.state.items.filter((item) => item === 'i05')).toHaveLength(1);
    expect(step.global.results.gods).toContain('r57');
    step = choose(engine, structuredClone(step), '虫たちに礼を言い、広間へ戻る');
    expect(
      engine.view(step.state, step.global).choices.map((choice) => choice.label),
    ).not.toContain('大樹＜ユイターの杖＞の梢');
    step = follow(engine, step, ['最上層（太陽の神の宮）', '広間へ戻る']);
    expect(step.state.flags).toContain('f47');
    expect(step.state.items).not.toContain('i05');
    expect(
      engine.view(step.state, step.global).choices.map((choice) => choice.label),
    ).not.toContain('大樹＜ユイターの杖＞の梢');
  });

  it('offers battle outcome choices regardless of the battle state', () => {
    const { engine, step } = setup('701');
    step.state.chara.hp = 50;
    step.state.params.p08 = 3;
    expect(engine.view(step.state, step.global).choices.map((choice) => choice.label)).toEqual([
      '甲冑虫を撃退した',
      'HPが0以下になった',
    ]);

    step.state.params.p08 = 0;
    expect(engine.view(step.state, step.global).choices.map((choice) => choice.label)).toEqual([
      '甲冑虫を撃退した',
      'HPが0以下になった',
    ]);
    expect(choose(engine, step, '甲冑虫を撃退した').state.scene).toBe('722');

    const firstDefeat = structuredClone(step);
    firstDefeat.state.params.p08 = 3;
    firstDefeat.state.chara.hp = 0;
    expect(
      engine.view(firstDefeat.state, firstDefeat.global).choices.map((choice) => choice.label),
    ).toEqual(['甲冑虫を撃退した', 'HPが0以下になった']);
    expect(choose(engine, firstDefeat, 'HPが0以下になった').state.scene).toBe('706');

    const { engine: repeatEngine, step: repeatDefeat } = setup('701', ['f101']);
    repeatDefeat.state.chara.hp = 0;
    expect(
      repeatEngine
        .view(repeatDefeat.state, repeatDefeat.global)
        .choices.map((choice) => choice.label),
    ).toEqual(['甲冑虫を撃退した', 'HPが0以下になった']);
    expect(choose(repeatEngine, repeatDefeat, 'HPが0以下になった').state.scene).toBe('714');
  });

  it('preserves poison effects when choosing recovery after both combatants reach zero', () => {
    const { engine, step: initial } = setup('700');
    initial.state.chara.hp_m = 100;
    const battle = follow(engine, initial, ['左の枝へ', '枝の上を進む', '果実を奪おうとする']);
    battle.state.params.p08 = 0;
    battle.state.chara.hp = 0;
    battle.state.chara.state = 'poison';
    const choices = engine.view(battle.state, battle.global).choices.map((choice) => choice.label);
    expect(choices).toEqual(['甲冑虫を撃退した', 'HPが0以下になった']);
    const recovered = choose(engine, battle, 'HPが0以下になった');
    expect(recovered.state.chara.state).toBe('poison');
    expect(recovered.state.chara.hp).toBe(49);
    expect(recovered.state.flags).toContain('f101');
  });

  it('recovers half of both maxima only once and remembers the defeat after saving', () => {
    const { engine, step: initial } = setup('700');
    initial.state.chara.hp_m = 99;
    initial.state.chara.hp = 99;
    initial.state.chara.mp_m = 31;
    initial.state.chara.mp = 30;
    let step = follow(engine, initial, ['左の枝へ', '枝の上を進む']);
    const firstVisit = engine.view(step.state, step.global).markdown;
    expect(firstVisit).not.toMatch(/介抱|助けられて|二度目|警告/);
    step = loseInsectFight(engine, choose(engine, step, '果実を奪おうとする'));
    expect(step.state.chara).toMatchObject({ hp: 49, mp: 15 });
    step = structuredClone(step);
    expect(engine.view(step.state, step.global).markdown).toContain('もう果実に触れるな');
    expect(step.state.chara).toMatchObject({ hp: 49, mp: 15 });
    step = follow(engine, step, ['幹へ戻る', '左の枝へ', '枝の上を進む']);
    const revisit = engine.view(step.state, step.global).markdown;
    expect(revisit).toContain('幹へ押し戻された時の警告');
    expect(revisit).not.toMatch(/今度こそ命を落とす|敗れれば|二度目の慈悲/);
    step = loseInsectFight(engine, choose(engine, step, '果実を奪おうとする'));
    expect(step.state.scene).toBe('714');
    expect(step.state.isEnded).toBe(true);
    expect(step.state.chara.hp).toBeLessThanOrEqual(0);
    expect(step.state.chara.mp).toBe(15);
    expect(step.global.results.gods).toContain('r58');
    expect(engine.view(step.state, step.global)).toMatchObject({
      bgm: 'bad.m4a',
      bgmSource: 'ending',
    });
  });

  it('routes a repeat defeat from the single battle scene to the bad end', () => {
    const { engine, step } = setup('701', ['f101']);
    step.state.chara.hp = 0;
    const choices = engine.view(step.state, step.global).choices.map((choice) => choice.label);
    expect(choices.filter((label) => label === 'HPが0以下になった')).toHaveLength(1);
    expect(choose(engine, step, 'HPが0以下になった').state.scene).toBe('714');
  });

  it.each([undefined, 'gi08', 'gi18'])(
    'preserves existing recovery and poison behavior with %s',
    (bonus) => {
      const { engine, step } = setup('701');
      step.state.chara.hp_m = 100;
      step.state.chara.mp_m = 30;
      step.state.chara.hp = 0;
      step.state.chara.mp = 0;
      step.state.bonus = bonus;
      const recovered = choose(engine, step, 'HPが0以下になった');
      expect(recovered.state.chara.hp).toBe(bonus === 'gi08' ? 51 : 50);
      expect(recovered.state.chara.mp).toBe(15);
    },
  );

  it('does not let a fatal poison tick after recovery introduce the elder', () => {
    const { engine, step } = setup('701', ['f102', 'f103']);
    step.state.chara.hp_m = 2;
    step.state.chara.hp = 0;
    step.state.chara.state = 'poison';
    const recovered = choose(engine, step, 'HPが0以下になった');
    expect(recovered.state.chara.hp).toBe(0);
    expect(engine.view(recovered.state, recovered.global).choices.map((c) => c.label)).toEqual([
      'HPが0以下になった',
    ]);
    expect(choose(engine, recovered, 'HPが0以下になった').state.scene).toBe('9600');
  });

  it('uses equal random branches for thorns, including repeat checks and poison resistance', () => {
    let roll = 0;
    const { engine, step: initial } = setup('712', [], () => roll);
    initial.state.chara.hp = 100;
    initial.state.chara.hp_m = 100;
    initial.state.chara.mp = 13;
    const hit = choose(engine, initial, '棘を避けて進む');
    expect(hit.state.scene).toBe('707');
    expect(hit.state.chara).toMatchObject({ state: 'poison', hp: 99, mp: 13 });
    expect(hit.state.flags).toContain('f102');
    roll = 0.5;
    const avoided = choose(engine, initial, '棘を避けて進む');
    expect(avoided.state.scene).toBe('713');
    expect(avoided.state.chara).toMatchObject({ state: '', hp: 100, mp: 13 });
    const repeat = follow(engine, structuredClone(avoided), [
      '幹へ戻る',
      '左の枝へ',
      '茂みに潜り込む',
    ]);
    roll = 0.499;
    expect(choose(engine, repeat, '棘を避けて進む').state.scene).toBe('707');
    initial.state.bonus = 'gi18';
    const guarded = choose(engine, initial, '棘を避けて進む');
    expect(guarded.state.chara).toMatchObject({ state: '', hp: 100 });
    expect(guarded.state.flags).toContain('f102');
    expect(engine.view(guarded.state, guarded.global).markdown).toContain('毒の影響は受けず');
    expect(engine.view(hit.state, hit.global).markdown).toContain('痺れが広がる');
  });

  it('treats poison death as ordinary death even when it is the last experience', () => {
    const { engine, step } = setup('712', ['f101', 'f103']);
    step.state.chara.hp = 1;
    const poisoned = choose(engine, step, '棘を避けて進む');
    expect(poisoned.state.chara.hp).toBe(0);
    expect(choose(engine, poisoned, 'HPが0以下になった').state.scene).toBe('9600');
    expect(poisoned.state.flags).not.toContain('f104');
  });

  it('subtracts ten HP on every mist attempt and preserves fatal damage before bonuses', () => {
    for (const hp of [10, 11, 40]) {
      for (const bonus of [undefined, 'gi08']) {
        const { engine, step } = setup('715', ['f101', 'f102']);
        step.state.chara.hp = hp;
        step.state.chara.mp = 13;
        step.state.bonus = bonus;
        const fallen = choose(engine, step, '靄の先へ進む');
        expect(fallen.state.chara.hp).toBe(hp - 10 + (bonus === 'gi08' ? 1 : 0));
        expect(fallen.state.chara.mp).toBe(13);
        expect(fallen.state.flags).toContain('f103');
        if (hp <= 10) {
          expect(choose(engine, fallen, '力尽きた').state.scene).toBe('9600');
          expect(fallen.state.flags).not.toContain('f104');
        } else {
          expect(choose(engine, fallen, '幹へ戻る').state.scene).toBe('718');
        }
      }
    }
    const { engine, step } = setup('715');
    step.state.chara.hp = 40;
    const returned = follow(engine, step, ['靄の先へ進む', '幹へ戻る', '右の枝へ']);
    expect(choose(engine, structuredClone(returned), '靄の先へ進む').state.chara.hp).toBe(20);
    const poisoned = setup('715', ['f101', 'f102']);
    poisoned.step.state.chara.hp = 11;
    poisoned.step.state.chara.state = 'poison';
    const fallen = choose(poisoned.engine, poisoned.step, '靄の先へ進む');
    expect(fallen.state.chara.hp).toBe(0);
    expect(choose(poisoned.engine, fallen, 'HPが0以下になった').state.scene).toBe('9600');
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
    expect(engine.view(step.state, step.global).markdown).toContain('＜魔法の泉＞に行きたい');
    const accepted = choose(engine, step, 'はい');
    expect(engine.view(accepted.state, accepted.global).markdown).toContain(
      '＜魔法の泉＞に立ち入ることも許して',
    );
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

  it('derives a unique song order and performance from the written clues', () => {
    const memo = scenario.scenes.find((scene) => scene.id === '912');
    const performance = scenario.scenes.find((scene) => scene.id === '932');
    const fairCopy = scenario.scenes.find((scene) => scene.id === '916');
    if (!memo || !performance || !fairCopy) throw new Error('竪琴のシーンがありません');

    const entries = [...memo.text.matchAll(/^\| ([A-F]) \| (.+) \|$/gm)];
    expect(entries).toHaveLength(6);
    const memos = new Map<string, string>();
    for (const entry of entries) {
      const id = entry[1];
      const text = entry[2];
      if (id === undefined || text === undefined) throw new Error('メモの形式が不正です');
      memos.set(id, text);
    }
    expect(memos.get('A')).toMatch(/^2\. 子を呑む父/);
    expect(memos.get('C')).toMatch(/^\\\|\\\|:/);
    expect(memos.get('E')).toMatch(/^1\. 弓.*:\\\|\\\|$/);
    expect(memo.text).not.toContain('First ending');
    for (const text of memos.values()) {
      const stanza = text.replace(/^2\. |^1\. |^\\\|\\\|: /, '').replace(/ :.*$/, '');
      expect(fairCopy.text).toContain(stanza);
      expect(performance.text).toContain(stanza);
    }

    function permutations(values: string[]): string[][] {
      if (values.length === 0) return [[]];
      return values.flatMap((value, i) =>
        permutations(values.filter((_, j) => i !== j)).map((rest) => [value, ...rest]),
      );
    }

    const orders = permutations(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(orders).toHaveLength(720);
    const solutions = orders.filter((order) => {
      const position = (id: string) => order.indexOf(id);
      return (
        position('D') === 5 &&
        position('A') + 1 === position('D') &&
        position('F') + 1 === position('B') &&
        position('C') < position('F') &&
        position('E') > position('B')
      );
    });
    expect(solutions).toEqual([['C', 'F', 'B', 'E', 'A', 'D']]);

    const strings = new Map([
      ['A', '6'],
      ['B', '8'],
      ['C', '1'],
      ['D', '5'],
      ['E', '4'],
      ['F', '3'],
    ]);
    const order = solutions[0]!;
    const performanceOrder = [...order.slice(0, 4), ...order.slice(0, 3), ...order.slice(4)];
    const notes = performanceOrder.map((id) => strings.get(id)).join('');
    expect(order.join('')).toBe('CFBEAD');
    expect(notes).toBe('138413865');
    const { engine, step } = setup('932', ['f53', 'f55']);
    expect(choose(engine, step, '', notes).state.scene).toBe('940');
  });

  it('entrusts the harp without a practice puzzle and gives progressive hints', () => {
    const { engine, step: initial } = setup('900', ['f20', 'f21', 'f22', 'f23', 'f24', 'f25']);
    let step = choose(engine, initial, '竪琴を受け取る');
    expect(step.state.scene).toBe('906');
    expect(step.state.items).toContain('i07');
    expect(step.state.flags).toContain('f53');
    expect(step.global.results.gods ?? []).not.toContain('r25');
    step = follow(engine, step, ['ビヌスの話を聞く', 'メモを並べてみる']);
    expect(step.state.scene).toBe('912');
    const beforeSort = engine.view(step.state, step.global).markdown;
    expect(beforeSort).toContain('女神の微笑みで結ぶ');
    expect(beforeSort).not.toContain('First ending');
    expect(beforeSort).not.toContain('CFBEAD');
    step = choose(engine, step, '', '123456');
    expect(step.state.scene).toBe('914');
    step = choose(engine, step, 'もう一度並べる');
    const firstSortHint = engine.view(step.state, step.global).markdown;
    expect(firstSortHint).toContain('誰を詠んでいるのか');
    expect(firstSortHint).toContain('ノーネーム。ユイターの居城を護る門の神');
    step = follow(engine, choose(engine, step, '', '123456'), ['もう一度並べる']);
    expect(engine.view(step.state, step.global).markdown).toContain('結びは女神、そのすぐ前が父');
    step = follow(engine, choose(engine, step, '', '123456'), ['もう一度並べる']);
    expect(engine.view(step.state, step.global).markdown).toContain('CFBEAD');
    expect(step.state.params.p07).toBe(3);
    step = choose(engine, step, '', 'CFBEAD');
    expect(step.state.scene).toBe('916');
    expect(step.state.flags).toContain('f55');
    step = follow(engine, step, ['庭園へ戻る', 'ユイターの声がした断崖', '竪琴を構える']);
    expect(step.state.scene).toBe('932');
    const beforePerformance = engine.view(step.state, step.global).markdown;
    expect(beforePerformance).toContain('書き写した歌を広げ');
    expect(beforePerformance).not.toContain('人の子も詠まれている');
    expect(beforePerformance).not.toContain('138413865');
    expect(beforePerformance).toContain('ってなんだろう');
    expect(beforePerformance).not.toContain('繰り返しのことよ');
    expect(beforePerformance).toContain('ユイターの嵐が襲い掛かってくる');
    step = choose(engine, step, '', '138413864');
    expect(step.state.scene).toBe('934');
    expect(engine.view(step.state, step.global).markdown).toContain('「敵の攻撃」を1回押す');
    step = choose(engine, step, 'もう一度弾く');
    expect(engine.view(step.state, step.global).markdown).toContain(
      '「||:～:||」は繰り返しのことよ',
    );
    step = choose(engine, step, '', '138413864');
    expect(step.state.scene).toBe('934');
    step = choose(engine, step, 'もう一度弾く');
    expect(engine.view(step.state, step.global).markdown).toContain('First ending');
    expect(engine.view(step.state, step.global).markdown).toContain('2回目は飛ばす');
    step = choose(engine, step, '', '138413864');
    expect(step.state.scene).toBe('934');
    step = choose(engine, step, 'もう一度弾く');
    expect(engine.view(step.state, step.global).markdown).toContain('9音');
    expect(step.state.params).toMatchObject({ p05: 3, p07: 3 });
    const success = choose(engine, structuredClone(step), '', '138413865');
    expect(success.state.scene).toBe('940');
    expect(success.global.results.gods).toContain('r25');
    step = choose(engine, step, '', '138413864');
    expect(step.state.scene).toBe('934');
    expect(step.state.params.p05).toBe(4);
    expect(engine.view(step.state, step.global).markdown).toContain('「敵の攻撃」を1回押す');
    step = choose(engine, structuredClone(step), 'もう一度弾く');
    expect(step.state.scene).toBe('938');
    expect(step.state.isEnded).toBe(true);
    expect(step.global.results.gods).toContain('r56');
    expect(step.global.results.gods ?? []).not.toContain('r25');
  });

  it('resumes the current performance after a failure without repeating its effects', () => {
    const { engine, step } = setup('932', ['f53', 'f55']);
    const failed = choose(engine, step, '', '138413864');
    const saved = structuredClone(failed);
    const before = structuredClone(saved);
    expect(saved.state.params.p05).toBe(1);
    expect(engine.view(saved.state, saved.global).markdown).toContain('ユイターの嵐');
    expect(saved).toEqual(before);
    const retry = choose(engine, saved, 'もう一度弾く');
    expect(retry.state.params.p05).toBe(1);
    expect(engine.view(retry.state, retry.global).markdown).toContain(
      '「||:～:||」は繰り返しのことよ',
    );
    const success = choose(engine, retry, '', '138413865');
    expect(success.global.results.gods).toContain('r25');
    const completed = structuredClone(success);
    engine.view(completed.state, completed.global);
    expect((completed.global.results.gods ?? []).filter((id) => id === 'r25')).toHaveLength(1);

    failed.state.chara.hp = 3;
    failed.state.chara.int = 8;
    const enemy = engine.view(failed.state, failed.global).enemies[0];
    if (!enemy?.attack || !enemy.func) throw new Error('Missing storm attack');
    receiveAttack(
      engine.effectContext(failed.state, failed.global, []),
      enemy.attack,
      enemy.func,
      [3, 4],
    );
    expect(failed.state.chara.hp).toBe(0);
    const ending = choose(engine, failed, 'HPがゼロになった');
    expect(ending.state.isEnded).toBe(true);
    expect(ending.global.results.gods).toContain('r38');
  });

  it('only recalls inscriptions the player read in the sorting hints', () => {
    const { engine, step } = setup('912', ['f21']);
    step.state.params.p07 = 1;
    const text = engine.view(step.state, step.global).markdown;
    expect(text).toContain('デュオン。美酒と美女を好む酒の神');
    expect(text).not.toContain('ノーネーム。ユイターの居城を護る門の神');
  });

  it('requires sorting the memo before the cliff and permits retrying after leaving', () => {
    const { engine, step: initial } = setup('908', ['f40', 'f48', 'f50', 'f52', 'f53']);
    initial.state.items.push('i07');
    expect(choose(engine, initial, '庭園へ戻る').state.scene).toBe('600');
    let step = choose(engine, initial, 'メモを並べてみる');
    expect(step.state.scene).toBe('912');
    step = choose(engine, step, '', '654321');
    expect(step.state.scene).toBe('914');
    expect(step.state.params.p07).toBe(1);
    step = choose(engine, step, '頭を冷やしに庭園へ戻る');
    expect(step.state.scene).toBe('600');
    expect(engine.view(step.state, step.global).markdown).toContain('歌の順を確かめなければ');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      'ユイターの声がした断崖',
    );

    const revisit = setup('909', ['f53']);
    const revisitView = revisit.engine.view(revisit.step.state, revisit.step.global);
    expect(revisitView.markdown).toContain('まだ解けていない');
    expect(revisitView.markdown).not.toContain('早くその調べを届けてあげて');
    const sorting = choose(revisit.engine, revisit.step, 'メモを並べる');
    expect(sorting.state.scene).toBe('912');

    const solvedRevisit = setup('909', ['f53', 'f55']);
    const solvedRevisitView = solvedRevisit.engine.view(
      solvedRevisit.step.state,
      solvedRevisit.step.global,
    );
    expect(solvedRevisitView.markdown).toContain('早くその調べを届けてあげて');
    expect(solvedRevisitView.choices.map((c) => c.label)).not.toContain('メモを並べる');

    step = follow(engine, structuredClone(step), ['東の架け橋', '東屋へ向かう', 'メモを並べる']);
    expect(step.state.params.p07).toBe(1);
    step = choose(engine, step, '', 'CFBEAD');
    step = choose(engine, step, '庭園へ戻る');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).toContain(
      'ユイターの声がした断崖',
    );
    step = follow(engine, step, ['ユイターの声がした断崖', '竪琴を構える']);
    expect(choose(engine, step, '', '138413865').state.scene).toBe('940');

    const withoutHarp = setup('600', ['f55']);
    expect(
      withoutHarp.engine
        .view(withoutHarp.step.state, withoutHarp.step.global)
        .choices.map((c) => c.label),
    ).not.toContain('ユイターの声がした断崖');
  });

  it('describes gods according to the statues the player actually examined', () => {
    for (const [scene, flag, comparison] of [
      ['290', 'f20', 'あの石像とそっくり'],
      ['610', 'f21', '石像よりもさらに赤い'],
      ['810', 'f24', '山道の石像よりも'],
      ['644', 'f23', '尾根の石像の距離感'],
      ['644', 'f24', '尾根の石像の距離感'],
    ] as const) {
      const unseen = setup(scene);
      expect(unseen.engine.view(unseen.step.state, unseen.step.global).markdown).not.toContain(
        comparison,
      );
      const seen = setup(scene, [flag]);
      expect(seen.engine.view(seen.step.state, seen.step.global).markdown).toContain(comparison);
    }
    const yuiter = setup('930');
    expect(yuiter.engine.view(yuiter.step.state, yuiter.step.global).markdown).toContain(
      '石像よりも',
    );
  });

  it('avoids recalling people or words that may not have been encountered', () => {
    for (const flags of [[], ['f07']]) {
      const { engine, step } = setup('455', flags);
      const text = engine.view(step.state, step.global).markdown;
      expect(text).not.toContain('農夫の言葉');
      expect(text).toContain('麦畑');
      expect(step.state.isEnded).toBe(true);
      expect(step.global.results.gods).toContain('r13');
    }
    for (const flags of [[], ['f06'], ['f06', 'f13']]) {
      const village = setup('1002', flags);
      const text = village.engine.view(village.step.state, village.step.global).markdown;
      expect(text.includes('戦士が蹲っていた場所')).toBe(
        flags.includes('f06') && !flags.includes('f13'),
      );
      expect(text.includes('戦士の姿はない')).toBe(flags.includes('f13'));
      expect(text.includes('部屋の隅には、乾いた血')).toBe(!flags.includes('f06'));
      const crowd = setup('1016', flags);
      const crowdText = crowd.engine.view(crowd.step.state, crowd.step.global).markdown;
      expect(crowdText.includes('あの傷ついた戦士')).toBe(flags.includes('f06'));
      expect(crowdText.includes('革鎧をまとった男')).toBe(!flags.includes('f06'));
    }
    const seenWithoutTalking = setup('155');
    const departed = choose(seenWithoutTalking.engine, seenWithoutTalking.step, 'そっと立ち去る');
    const returned = seenWithoutTalking.engine.enterScene(departed.state, departed.global, '1002');
    expect(seenWithoutTalking.engine.view(returned.state, returned.global).markdown).toContain(
      '部屋の隅には、乾いた血',
    );
    const unfamiliar = setup('1016');
    const unfamiliarText = unfamiliar.engine.view(
      unfamiliar.step.state,
      unfamiliar.step.global,
    ).markdown;
    expect(unfamiliarText).toContain('痩せた老爺');
    expect(unfamiliarText).not.toContain('病の床にあったはず');
    const familiar = setup('1016', ['f03', 'f04', 'f07']);
    const familiarText = familiar.engine.view(familiar.step.state, familiar.step.global).markdown;
    expect(familiarText).toContain('病の床にあったはず');
    expect(familiarText).toContain('ガマのリーザ');
    expect(familiarText).toContain('麦畑の農夫');
    for (const met of [false, true]) {
      const { engine, step } = setup('1042', met ? ['f02'] : []);
      const text = engine.view(step.state, step.global).markdown;
      expect(text.includes('泥だらけだった')).toBe(met);
      expect(text.includes('初対面のはず')).toBe(!met);
    }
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

  it('gives Duon’s wine only once at the optional encounter', () => {
    const { engine, step: initial } = setup('230');
    const wine = initial.state.chara.free1;
    const stars = [...initial.state.stars];
    let step = follow(engine, initial, ['杯を掲げた石像を調べる']);
    expect(step.state.chara.free1).toBe(wine + 1);
    expect(step.state.stars).toEqual(stars);
    step = choose(engine, step, 'テラスに戻る');
    expect(engine.view(step.state, step.global).choices.map((c) => c.label)).not.toContain(
      '杯を掲げた石像を調べる',
    );
    expect(step.state.chara.free1).toBe(wine + 1);
    expect(step.state.stars).toEqual(stars);
  });

  it.each([
    ['251', 'それでも振り返らずに進む', '構わず山を登る', '254', 'r47'],
    ['615', '女の子を連れて行くよう迫る', '力ずくで女の子を奪い返す', '1163', 'r49'],
    ['620', '壊れた橋を跳び越えようとする', '構わず跳ぶ', '1165', 'r48'],
    ['205', '岩棚を使わず、風の強い岩壁を直登する', '構わず岩壁を直登する', '207', 'r51'],
    ['240', '竜巻が来る前に走って抜ける', 'それでも走り抜ける', '245', 'r52'],
    ['662', '炎の種を鍋から出し、走り抜ける', '炎を手に持ったまま駆け出す', '1175', 'r53'],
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
