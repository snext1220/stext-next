import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = fileURLToPath(new URL('../', import.meta.url));

export const kitFiles = [
  'README.md',
  '.github/copilot-instructions.md',
  'CLAUDE.md',
  ...[
    'scenario-story',
    'scenario-creation',
    'scenario-improvement',
    'scenario-puzzle',
    'scenario-illustration',
    'scenario-illustration-selection',
    'scenario-v1-migration',
    'scenario-review',
    'scenario-submission-check',
    'scenario-playtest',
    'scenario-audio',
    'scenario-battle-balance',
  ].flatMap((name) => [`.github/skills/${name}/SKILL.md`, `.claude/skills/${name}/SKILL.md`]),
  ...[
    'common.md',
    'scenario-story.md',
    'scenario-creation.md',
    'scenario-improvement.md',
    'scenario-puzzle.md',
    'scenario-illustration.md',
    'scenario-illustration-selection.md',
    'scenario-v1-migration.md',
    'scenario-review.md',
    'scenario-submission-check.md',
    'scenario-playtest.md',
    'scenario-audio.md',
    'scenario-battle-balance.md',
    'scenario-format.md',
    'route-verification.md',
    'references.md',
  ].map((name) => `guidance/${name}`),
];

const sharedFiles = [
  'common.md',
  'scenario-story.md',
  'scenario-creation.md',
  'scenario-improvement.md',
  'scenario-puzzle.md',
  'scenario-illustration.md',
  'scenario-illustration-selection.md',
  'scenario-v1-migration.md',
  'scenario-submission-check.md',
  'scenario-playtest.md',
  'scenario-audio.md',
  'scenario-battle-balance.md',
  'patterns.md',
];

export function buildScenarioAuthoringKit(destination, source = root) {
  const template = path.join(source, 'scenario-authoring-kit', 'template');
  const shared = path.join(source, 'scenario-authoring-kit', 'shared');
  const files = Object.fromEntries([
    ...kitFiles.map((name) => [
      `scenario-authoring-kit/${name}`,
      readFileSync(path.join(template, ...name.split('/'))),
    ]),
    ...sharedFiles.map((name) => [
      `scenario-authoring-kit/guidance/shared/${name}`,
      readFileSync(path.join(shared, name)),
    ]),
  ]);
  mkdirSync(path.dirname(destination), { recursive: true });
  writeFileSync(destination, zipSync(files, { level: 9 }));
}
