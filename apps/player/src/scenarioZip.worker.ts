/// <reference lib="webworker" />

import {
  MAX_ARCHIVE_BYTES,
  MAX_ENTRIES,
  MAX_PARTS,
  MAX_TOTAL_BYTES,
  mergeArchives,
  parseBoundaries,
  readArchive,
  splitArchive,
  writeArchive,
  type PreparedMerge,
  type ScenarioArchive,
} from './scenarioZip.js';

type Request =
  | { type: 'inspect'; files: File[]; mode: 'split' | 'merge' }
  | { type: 'split'; boundaries: string }
  | { type: 'merge' };

interface ArchiveSummary {
  name: string;
  title: string;
  id: string;
  scenes: number;
  choices: number;
  resources: number;
  issues: string[];
  conditionError: boolean;
}

export type WorkerResponse =
  | { type: 'progress'; message: string }
  | {
      type: 'inspected';
      summaries: ArchiveSummary[];
      conflicts: PreparedMerge['conflicts'];
      mergeIssues: string[];
      mergeErrors: boolean;
    }
  | { type: 'output'; files: { name: string; blob: Blob }[]; notes: string[] }
  | { type: 'error'; message: string };

let archives: ScenarioArchive[] = [];
let prepared: PreparedMerge | undefined;
let mode: 'split' | 'merge' | undefined;

function send(message: WorkerResponse) {
  postMessage(message);
}

function issueText(archive: ScenarioArchive, issue: ScenarioArchive['issues'][number]): string {
  const index = /^scenes\[(\d+)\]/.exec(issue.path);
  const scene = index ? archive.scenario.scenes[Number(index[1])]?.id : undefined;
  return `${issue.severity === 'error' ? 'エラー' : '警告'}: ${scene ? `シーン ${scene} ` : ''}${issue.path}: ${issue.message}`;
}

function summary(archive: ScenarioArchive): ArchiveSummary {
  return {
    name: archive.name,
    title: archive.scenario.meta.title,
    id: archive.scenario.meta.id ?? '',
    scenes: archive.scenario.scenes.length,
    choices: archive.scenario.scenes.reduce((n, scene) => n + scene.choices.length, 0),
    resources: Object.keys(archive.resources).length,
    issues: archive.issues.map((issue) => issueText(archive, issue)),
    conditionError: archive.issues.some((issue) =>
      issue.message.startsWith('条件を解釈できません:'),
    ),
  };
}

function issueKey(archive: ScenarioArchive, issue: ScenarioArchive['issues'][number]): string {
  return `${issue.severity}:${issue.path.replace(/^scenes\[(\d+)\]/, (_, i: string) => `scene(${archive.scenario.scenes[Number(i)]?.id})`)}:${issue.message}`;
}

function checkOutputLimits(parts: ScenarioArchive[]) {
  let bytes = 0;
  let entries = 0;
  for (const part of parts) {
    const scenarioBytes =
      new TextEncoder().encode(JSON.stringify(part.scenario, null, 2)).length + 1;
    const resourceBytes = Object.values(part.resources).reduce(
      (sum, item) => sum + item.byteLength,
      0,
    );
    if (scenarioBytes + resourceBytes > MAX_ARCHIVE_BYTES)
      throw new Error('出力ZIPの展開後サイズが64 MiBを超えています');
    bytes += scenarioBytes + resourceBytes;
    entries += Object.keys(part.resources).length + 1;
  }
  if (bytes > MAX_TOTAL_BYTES)
    throw new Error('出力ZIPの展開後の合計サイズが256 MiBを超えています');
  if (entries > MAX_ENTRIES) throw new Error('出力ZIPのエントリー合計数が4096件を超えています');
}

async function handle(request: Request) {
  if (request.type === 'inspect') {
    archives = [];
    prepared = undefined;
    mode = undefined;
    if (
      (request.mode === 'split' && request.files.length !== 1) ||
      (request.mode === 'merge' && (request.files.length < 2 || request.files.length > MAX_PARTS))
    )
      throw new Error(`分割は1件、統合は2〜${MAX_PARTS}件のZIPを選択してください`);
    if (request.files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES)
      throw new Error('入力ZIPの合計サイズが256 MiBを超えています');
    let uncompressed = 0;
    let entryCount = 0;
    for (const [index, file] of request.files.entries()) {
      if (file.size > MAX_ARCHIVE_BYTES) throw new Error(`${file.name}: ZIPが64 MiBを超えています`);
      send({
        type: 'progress',
        message: `ZIPを読み込み・検査しています（${index + 1}/${request.files.length}）`,
      });
      const archive = readArchive({
        name: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
      if (!archive.inputStats) throw new Error(`${file.name}: ZIPのサイズを検査できません`);
      uncompressed += archive.inputStats.bytes;
      entryCount += archive.inputStats.entries;
      if (uncompressed > MAX_TOTAL_BYTES || entryCount > MAX_ENTRIES)
        throw new Error('入力ZIPの展開後の合計が256 MiBまたは4096エントリーを超えています');
      archives.push(archive);
    }
    mode = request.mode;
    send({ type: 'progress', message: 'シナリオを検査しています' });
    if (mode === 'merge') prepared = mergeArchives(archives);
    const mergeIssues =
      prepared?.issues.map((issue) => {
        const index = /^scenes\[(\d+)\]/.exec(issue.path);
        const scene = index ? prepared!.scenario.scenes[Number(index[1])]?.id : undefined;
        const pathRoot = /^(?:[a-zA-Z]+\[\d+\]|meta)/.exec(issue.path)?.[0];
        const source = scene
          ? prepared!.sceneSources.get(scene)
          : pathRoot
            ? prepared!.issueSources.get(pathRoot)
            : undefined;
        return `${issue.severity === 'error' ? 'エラー' : '警告'}: ${source ? `${source} / ` : ''}${scene ? `シーン ${scene} / ` : ''}${issue.path}: ${issue.message}`;
      }) ?? [];
    send({
      type: 'inspected',
      summaries: archives.map(summary),
      conflicts: prepared?.conflicts ?? [],
      mergeIssues,
      mergeErrors: prepared?.issues.some((issue) => issue.severity === 'error') ?? false,
    });
    return;
  }
  if (request.type === 'split') {
    if (mode !== 'split' || archives.length !== 1) throw new Error('分割するZIPを選択してください');
    send({ type: 'progress', message: '分冊を作成・検査しています' });
    const parts = splitArchive(archives[0]!, parseBoundaries(request.boundaries));
    checkOutputLimits(parts);
    const original = new Set(archives[0]!.issues.map((issue) => issueKey(archives[0]!, issue)));
    const allScenes = new Set(archives[0]!.scenario.scenes.map((scene) => scene.id));
    const notes = parts.flatMap((part) =>
      part.issues
        .filter((issue) => !original.has(issueKey(part, issue)))
        .map((issue) => {
          const target = /(?:シーン「([^」]+)」|\$\{import ([^}]+)\})/.exec(issue.message);
          const targetId = target?.[1] ?? target?.[2];
          const crossPart =
            targetId &&
            allScenes.has(targetId) &&
            !part.scenario.scenes.some((scene) => scene.id === targetId);
          return `${part.name}: ${crossPart ? '分冊間の未解決参照' : '分割後の指摘'}: ${issueText(part, issue)}`;
        }),
    );
    const files: { name: string; blob: Blob }[] = [];
    for (const [index, part] of parts.entries()) {
      send({
        type: 'progress',
        message: `分冊ZIPを作成しています（${index + 1}/${parts.length}）`,
      });
      const bytes = writeArchive(part);
      if (bytes.byteLength > MAX_ARCHIVE_BYTES)
        throw new Error(`${part.name}: ZIPが64 MiBを超えています`);
      files.push({
        name: part.name,
        blob: new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
      });
    }
    send({ type: 'output', files, notes });
    return;
  }
  if (mode !== 'merge' || !prepared) throw new Error('統合するZIPを選択してください');
  if (prepared.issues.some((issue) => issue.severity === 'error'))
    throw new Error('統合後の検査エラーを修正してください');
  send({ type: 'progress', message: '統合ZIPを作成しています' });
  const output: ScenarioArchive = {
    name: `${prepared.scenario.meta.id}.zip`,
    scenario: prepared.scenario,
    resources: prepared.resources,
    issues: prepared.issues,
  };
  checkOutputLimits([output]);
  const bytes = writeArchive(output);
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) throw new Error('出力ZIPが64 MiBを超えています');
  send({
    type: 'output',
    files: [
      { name: output.name, blob: new Blob([new Uint8Array(bytes)], { type: 'application/zip' }) },
    ],
    notes: [],
  });
}

addEventListener('message', (event: MessageEvent<Request>) => {
  void handle(event.data).catch((error: unknown) =>
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) }),
  );
});
