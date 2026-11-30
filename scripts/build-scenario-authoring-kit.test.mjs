import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { test } from 'vitest';
import { createEngine, emptyGlobalState } from '@stext/core';
import { checkScenario, validateScenario } from '@stext/schema';
import { buildScenarioAuthoringKit } from './build-scenario-authoring-kit.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('配布ZIPは必要な設定と共通手順だけを含み、参考作品を含めない', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'stext-kit-'));
  try {
    const template = path.join(fixture, 'scenario-authoring-kit', 'template');
    cpSync(path.join(root, 'scenario-authoring-kit', 'template'), template, { recursive: true });
    mkdirSync(path.join(template, 'scenarios', 'reference'), { recursive: true });
    writeFileSync(path.join(template, 'scenarios', 'reference', 'scenario.json'), '{}');

    const output = path.join(fixture, 'download', 'kit.zip');
    buildScenarioAuthoringKit(output, fixture);
    const archive = unzipSync(readFileSync(output));
    const expected = [
      'README.md',
      'CLAUDE.md',
      '.github/copilot-instructions.md',
      ...['scenario-creation', 'scenario-illustration', 'scenario-review'].flatMap((name) => [
        `.github/skills/${name}/SKILL.md`,
        `.claude/skills/${name}/SKILL.md`,
      ]),
      ...[
        'common.md',
        'scenario-creation.md',
        'scenario-illustration.md',
        'scenario-review.md',
        'scenario-format.md',
        'route-verification.md',
        'references.md',
      ].map((name) => `guidance/${name}`),
    ].map((name) => `scenario-authoring-kit/${name}`);
    assert.deepEqual(Object.keys(archive).sort(), expected.sort());
    for (const name of ['scenario-creation', 'scenario-illustration', 'scenario-review']) {
      const copilot = strFromU8(archive[`scenario-authoring-kit/.github/skills/${name}/SKILL.md`]);
      const claude = strFromU8(archive[`scenario-authoring-kit/.claude/skills/${name}/SKILL.md`]);
      assert.equal(copilot, claude);
      assert.match(copilot, new RegExp(`guidance/${name}\\.md`));
    }
    const creation = strFromU8(archive['scenario-authoring-kit/guidance/scenario-creation.md']);
    const references = strFromU8(archive['scenario-authoring-kit/guidance/references.md']);
    assert.match(creation, /\[apart\]\(references\.md\)/);
    assert.match(
      references,
      /https:\/\/snext1220\.github\.io\/stext-next\/scenarios\/apart\/scenario\.json/,
    );
    assert.match(references, /閲覧・参照と、本文の AI サービスへの送信は許諾済み/);
    assert.match(references, /モデル学習の許諾を意味しません/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('必須のテンプレートが欠けている場合は作成に失敗する', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'stext-kit-missing-'));
  try {
    const output = path.join(fixture, 'kit.zip');
    assert.throws(() => buildScenarioAuthoringKit(output, fixture), /ENOENT/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('配布する形式例と分岐例はシナリオとして検査できる', () => {
  const guide = readFileSync(
    path.join(root, 'scenario-authoring-kit', 'template', 'guidance', 'scenario-format.md'),
    'utf8',
  );
  const examples = [...guide.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)];
  assert.equal(examples.length, 2);
  for (const example of examples) {
    const result = validateScenario(JSON.parse(example[1]));
    assert.equal(result.ok, true, JSON.stringify(result.issues));
    if (result.ok) assert.deepEqual(checkScenario(result.scenario), []);
  }
});

test('配布する分岐例は手掛かりの前後と両方の結末を試遊できる', () => {
  const guide = readFileSync(
    path.join(root, 'scenario-authoring-kit', 'template', 'guidance', 'scenario-format.md'),
    'utf8',
  );
  const examples = [...guide.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)];
  assert.equal(examples.length, 2);
  const result = validateScenario(JSON.parse(examples[1][1]));
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  if (!result.ok) throw new Error('分岐例の形式が不正です');
  const engine = createEngine(result.scenario, { random: () => 0 });
  const start = () => engine.start(emptyGlobalState());
  const view = (step) => engine.view(step.state, step.global);
  const choose = (step, label) => {
    const choice = view(step).choices.find((candidate) => candidate.label === label);
    assert.ok(choice, `${step.state.scene}: ${label}`);
    const next = engine.choose(step.state, step.global, choice.index);
    assert.equal(next.kind, 'moved');
    return next;
  };
  const labels = (step) => view(step).choices.map((choice) => choice.label);

  let step = start();
  assert.match(view(step).markdown, /まだ分からない/);
  assert.doesNotMatch(view(step).markdown, /門を開けるには鐘/);
  step = choose(step, '門へ行く');
  assert.deepEqual(labels(step), ['構わず門を押す', '広場に戻る']);
  assert.equal(engine.choose(step.state, step.global, 0).kind, 'rejected');
  step = choose(step, '広場に戻る');
  step = choose(step, '門の話を聞く');
  assert.deepEqual(step.state.flags, ['f01']);
  step = choose(step, '広場に戻る');
  assert.match(view(step).markdown, /門を開けるには鐘/);
  assert.doesNotMatch(view(step).markdown, /まだ分からない/);
  step = choose(step, '門の話を聞く');
  assert.deepEqual(step.state.flags, ['f01']);
  step = choose(step, '広場に戻る');
  step = choose(step, '門へ行く');
  assert.deepEqual(labels(step), ['鐘を鳴らす', '広場に戻る']);
  assert.equal(engine.choose(step.state, step.global, 1).kind, 'rejected');
  step = choose(step, '鐘を鳴らす');
  assert.equal(step.state.scene, '30');
  assert.equal(view(step).end, 'happy');
  assert.deepEqual(step.global.results['branch-example'], ['r01']);

  step = choose(start(), '門へ行く');
  step = choose(step, '構わず門を押す');
  assert.equal(step.state.scene, '40');
  assert.equal(view(step).end, 'bad');
  assert.deepEqual(step.global.results['branch-example'], ['r02']);
});
