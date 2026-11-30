import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = fileURLToPath(new URL('../', import.meta.url));

export const kitFiles = [
  'README.md',
  '.github/copilot-instructions.md',
  'CLAUDE.md',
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
];

export function buildScenarioAuthoringKit(destination, source = root) {
  const template = path.join(source, 'scenario-authoring-kit', 'template');
  const files = Object.fromEntries(
    kitFiles.map((name) => [
      `scenario-authoring-kit/${name}`,
      readFileSync(path.join(template, ...name.split('/'))),
    ]),
  );
  mkdirSync(path.dirname(destination), { recursive: true });
  writeFileSync(destination, zipSync(files, { level: 9 }));
}
