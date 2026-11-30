import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { test } from 'vitest';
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

test('配布する形式例はシナリオとして検査できる', () => {
  const guide = readFileSync(
    path.join(root, 'scenario-authoring-kit', 'template', 'guidance', 'scenario-format.md'),
    'utf8',
  );
  const example = guide.match(/```json\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(example);
  const result = validateScenario(JSON.parse(example[1]));
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(checkScenario(result.scenario), []);
});
