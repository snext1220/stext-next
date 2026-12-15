import { readFileSync } from 'node:fs';
import { checkScenario, validateScenario } from '@stext/schema';
import { describe, expect, it } from 'vitest';
import { createEngine, type Engine, type Step } from './engine.js';
import { emptyGlobalState, readLegacySave } from './state.js';

const data: unknown = JSON.parse(
  readFileSync(new URL('../../../scenarios/mirrorland/scenario.json', import.meta.url), 'utf8'),
);
const validated = validateScenario(data);
if (!validated.ok) throw new Error(JSON.stringify(validated.issues));
const scenario = validated.scenario;

function setup(scene = '0', flags: string[] = []) {
  const engine = createEngine(scenario, { random: () => 0 });
  const initial = engine.start(emptyGlobalState());
  initial.state.flags.push(...flags);
  return {
    engine,
    step: scene === '0' ? initial : engine.enterScene(initial.state, initial.global, scene),
  };
}

function go(engine: Engine, step: Step, target: string): Step {
  const scene = scenario.scenes.find((s) => s.id === step.state.scene);
  if (!scene) throw new Error(`Unknown scene ${step.state.scene}`);
  const visible = new Set(engine.view(step.state, step.global).choices.map((c) => c.index));
  const index = scene.choices.findIndex(
    (choice, i) => visible.has(i) && !('kind' in choice) && choice.to.includes(target),
  );
  if (index < 0) throw new Error(`No visible path: ${scene.id} -> ${target}`);
  const result = engine.choose(step.state, step.global, index);
  if (result.kind !== 'moved') throw new Error(`Rejected path: ${scene.id} -> ${target}`);
  return result;
}

function follow(engine: Engine, step: Step, targets: string[]): Step {
  return targets.reduce((current, target) => go(engine, current, target), step);
}

describe('鏡の国のソーサリアン', () => {
  it('has a valid scenario of at most 100 scenes', () => {
    expect(scenario.scenes.length).toBeLessThanOrEqual(100);
    expect(checkScenario(scenario)).toEqual([]);
  });

  it('accepts only right, left, right in the garden and permits retry', () => {
    for (let bits = 0; bits < 8; bits++) {
      const { engine, step } = setup('710', ['f13']);
      const directions = [bits & 4, bits & 2, bits & 1].map((bit) => (bit ? 'right' : 'left'));
      let current = step;
      for (const [index, direction] of directions.entries()) {
        const correct = direction === ['right', 'left', 'right'][index];
        current = go(engine, current, correct ? ['720', '730', '750'][index]! : '740');
        if (!correct) break;
      }
      if (bits === 5) {
        expect(current.state.scene).toBe('750');
        expect(current.state.flags).toContain('f04');
        current = follow(engine, current, ['200', '700', '750']);
        expect(current.state.scene).toBe('750');
      } else {
        expect(current.state.scene).toBe('740');
        expect(go(engine, current, '700').state.scene).toBe('700');
      }
    }
  });

  it('accepts only moon, rose, key among all 64 sequences without requiring clues', () => {
    for (let first = 1; first <= 4; first++) {
      for (let second = 1; second <= 4; second++) {
        for (let third = 1; third <= 4; third++) {
          const { engine, step } = setup('410');
          const current = follow(engine, step, [
            '500',
            String(500 + first * 10),
            '550',
            String(550 + second * 10),
            '600',
            String(620 + third * 10),
            '430',
          ]);
          const correct = first === 3 && second === 1 && third === 4;
          const next = go(engine, current, correct ? '440' : '420');
          expect(next.state.scene).toBe(correct ? '440' : '420');
          expect(next.state.flags.includes('f10')).toBe(correct);
          if (!correct) expect(go(engine, next, '410').state.params.p01).toBe(0);
        }
      }
    }
  });

  it('restarts an interrupted input, preserves a saved partial input, and keeps the door open', () => {
    const { engine, step } = setup('410');
    let current = follow(engine, step, ['500', '530', '550']);
    const saved = readLegacySave(JSON.stringify(current.state));
    current = { ...current, state: saved };
    current = follow(engine, current, [
      '560',
      '600',
      '660',
      '430',
      '440',
      '450',
      '110',
      '400',
      '450',
    ]);
    expect(current.state.flags).toContain('f10');

    const another = setup('410');
    current = follow(another.engine, another.step, ['500', '530', '550', '400', '410']);
    expect(current.state.params).toMatchObject({ p01: 0, p02: 0, p03: 0 });
  });

  it('lets a new adventurer rescue Risua, investigate, and bring both sides together', () => {
    const { engine, step } = setup();
    const current = follow(engine, step, [
      '100',
      '110',
      '200',
      '210',
      '200',
      '110',
      '250',
      '260',
      '270',
      '110',
      '300',
      '310',
      '300',
      '340',
      '350',
      '360',
      '370',
      '400',
      '410',
      '500',
      '530',
      '550',
      '560',
      '600',
      '660',
      '430',
      '440',
      '450',
      '110',
      '300',
      '310',
      '610',
      '300',
      '110',
      '250',
      '260',
      '620',
      '250',
      '110',
      '400',
      '450',
      '900',
    ]);
    expect(current.state.flags).toEqual(expect.arrayContaining(['f08', 'f11', 'f12']));
    expect(current.global.results.mirrorland).toContain('r01');
  });

  it('does not make the companions speak as if they have already met before the rescue', () => {
    const { engine, step } = setup('120');
    expect(
      engine
        .view(step.state, step.global)
        .choices.some((choice) => choice.label === 'リスアと話す'),
    ).toBe(false);
    const rescued = { ...step, state: { ...step.state, flags: [...step.state.flags, 'f08'] } };
    expect(
      engine
        .view(rescued.state, rescued.global)
        .choices.some((choice) => choice.label === 'リスアと話す'),
    ).toBe(true);
    expect(go(engine, rescued, '170').state.scene).toBe('170');
  });

  it.each([
    [
      ['300', '310', '300', '110', '250', '260', '270', '110'],
      ['300', '310', '610', '300', '110', '250', '260', '620'],
    ],
    [
      ['250', '260', '270', '110', '300', '310', '300', '110'],
      ['250', '260', '620', '250', '110', '300', '310', '610'],
    ],
  ])('allows either order of hearing and recruiting both sides', (hear, recruit) => {
    const { engine, step } = setup('110', ['f03', 'f08', 'f10']);
    let current = follow(engine, step, hear);
    current = follow(engine, current, recruit);
    expect(current.state.flags).toEqual(expect.arrayContaining(['f05', 'f06', 'f11', 'f12']));
    current = follow(
      engine,
      current,
      current.state.scene === '610'
        ? ['300', '110', '400', '450', '900']
        : ['250', '110', '400', '450', '900'],
    );
    expect(current.global.results.mirrorland).toContain('r01');
  });

  it('allows the rescue and dangerous endings independently of reconciliation', () => {
    for (const [id, result] of [
      ['910', 'r02'],
      ['920', 'r03'],
    ]) {
      const { engine, step } = setup('450', ['f08', 'f10']);
      const current = go(engine, step, id!);
      expect(current.global.results.mirrorland).toContain(result);
    }
  });
});
