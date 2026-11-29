import { DEFAULT_SCHEMA_URL } from '@stext/convert';
import { checkScenario, validateScenario, type CheckIssue, type Scenario } from '@stext/schema';
import { inflateSync, strFromU8, strToU8, zipSync } from 'fflate';

export const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
export const MAX_ENTRIES = 4096;
export const MAX_PARTS = 32;

export interface ArchiveInput {
  name: string;
  bytes: Uint8Array;
}

export interface ScenarioArchive {
  name: string;
  scenario: Scenario;
  resources: Record<string, Uint8Array>;
  issues: CheckIssue[];
  inputStats?: { entries: number; bytes: number };
}

export interface Conflict {
  description: string;
  details: string[];
}

export interface PreparedMerge {
  scenario: Scenario;
  resources: Record<string, Uint8Array>;
  conflicts: Conflict[];
  issues: CheckIssue[];
  sceneSources: Map<string, string>;
  issueSources: Map<string, string>;
}

function fail(message: string): never {
  throw new Error(message);
}

function inspectScenario(scenario: Scenario): CheckIssue[] {
  const issues = checkScenario(scenario);
  const scenes = new Set(scenario.scenes.map((scene) => scene.id));
  scenario.groups.forEach((group, index) => {
    if (group.rule && !scenes.has(group.rule)) {
      issues.push({
        severity: 'warning',
        path: `groups[${index}].rule`,
        message: `ルールのシーン「${group.rule}」がありません`,
      });
    }
  });
  return issues;
}

function safePath(path: string): boolean {
  return (
    !!path &&
    !path.includes('\\') &&
    !/[<>:"|?*]/.test(path) &&
    !Array.from(path).some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f) &&
    !/%(?:2e|2f|5c)/i.test(path) &&
    path
      .split('/')
      .every(
        (part) =>
          !!part &&
          part !== '.' &&
          part !== '..' &&
          !/[. ]$/.test(part) &&
          !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
      )
  );
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let i = 0; i < 8; i++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  size: number;
  crc: number;
  start: number;
  compressed: number;
  method: number;
}

function inspectZip(data: Uint8Array): ZipEntry[] {
  if (data.length > MAX_ARCHIVE_BYTES) fail('ZIPのサイズが64 MiBを超えています');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (p: number) => view.getUint16(p, true);
  const u32 = (p: number) => view.getUint32(p, true);
  let end = data.length - 22;
  const first = Math.max(0, data.length - 65557);
  while (end >= first && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length))
    end--;
  if (end < first) fail('ZIPの終端が見つかりません');
  const count = u16(end + 10);
  const offset = u32(end + 16);
  const directorySize = u32(end + 12);
  if (
    u16(end + 4) !== 0 ||
    u16(end + 6) !== 0 ||
    u16(end + 8) !== count ||
    count === 0xffff ||
    offset === 0xffffffff ||
    directorySize === 0xffffffff
  )
    fail('分割ZIPまたはZIP64には対応していません');
  if (count > MAX_ENTRIES) fail('ZIPエントリー数が上限を超えています');
  if (offset + directorySize !== end) fail('ZIPのディレクトリー情報が不正です');
  const entries: ZipEntry[] = [];
  const seen = new Set<string>();
  const filePaths = new Set<string>();
  let cursor = offset;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) fail('ZIPのエントリー情報が不正です');
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const compressed = u32(cursor + 20);
    const size = u32(cursor + 24);
    const nameLength = u16(cursor + 28);
    const extraLength = u16(cursor + 30);
    const commentLength = u16(cursor + 32);
    const local = u32(cursor + 42);
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > end || local + 30 > offset || u32(local) !== 0x04034b50)
      fail('ZIPのエントリー位置が不正です');
    if (
      (flags & 1) !== 0 ||
      ![0, 8].includes(method) ||
      compressed === 0xffffffff ||
      size === 0xffffffff
    )
      fail('暗号化・未対応の圧縮形式・ZIP64は利用できません');
    const bytes = data.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = strFromU8(bytes, !(flags & 0x800));
    const directory = name.endsWith('/');
    const path = directory ? name.slice(0, -1) : name;
    if (!safePath(path)) fail(`安全でないZIPパスです: ${name}`);
    const key = path.toLocaleLowerCase('en-US');
    if (seen.has(key)) fail(`ZIP内でパスが重複しています: ${name}`);
    seen.add(key);
    if (!directory) filePaths.add(key);
    const localNameLength = u16(local + 26);
    const localExtraLength = u16(local + 28);
    const dataStart = local + 30 + localNameLength + localExtraLength;
    if (
      dataStart + compressed > offset ||
      u16(local + 6) !== flags ||
      u16(local + 8) !== method ||
      strFromU8(data.subarray(local + 30, local + 30 + localNameLength), !(flags & 0x800)) !== name
    )
      fail(`ZIPのファイル情報が一致しません: ${name}`);
    const unixMode = u32(cursor + 38) >>> 16;
    if ((unixMode & 0xf000) === 0xa000) fail(`シンボリックリンクは利用できません: ${name}`);
    if (size > MAX_ARCHIVE_BYTES) fail(`展開後のファイルが64 MiBを超えています: ${name}`);
    total += size;
    if (total > MAX_ARCHIVE_BYTES) fail('ZIPの展開後サイズが64 MiBを超えています');
    entries.push({ name, size, crc: u32(cursor + 16), start: dataStart, compressed, method });
    cursor = next;
  }
  if (cursor !== end) fail('ZIPのディレクトリー長が一致しません');
  for (const path of seen) {
    const components = path.split('/');
    components.pop();
    while (components.length) {
      if (filePaths.has(components.join('/')))
        fail(`ZIPのファイルとフォルダーが衝突しています: ${path}`);
      components.pop();
    }
  }
  return entries;
}

export function readArchive(input: ArchiveInput): ScenarioArchive {
  try {
    const entries = inspectZip(input.bytes);
    const roots = new Set(entries.map((entry) => entry.name.split('/')[0]));
    if (roots.size !== 1) fail('ZIPには一つのシナリオフォルダーが必要です');
    const root = [...roots][0];
    if (!root || !safePath(root)) fail('シナリオフォルダー名が不正です');
    const scenarioName = `${root}/scenario.json`;
    if (
      entries.filter((entry) => entry.name === scenarioName).length !== 1 ||
      entries.some(
        (entry) => entry.name !== scenarioName && /(?:^|\/)scenario\.json$/i.test(entry.name),
      )
    )
      fail('ルート直下に一つのscenario.jsonが必要です');
    const files: Record<string, Uint8Array> = Object.create(null);
    for (const entry of entries) {
      const compressed = input.bytes.subarray(entry.start, entry.start + entry.compressed);
      const bytes =
        entry.method === 0
          ? compressed
          : inflateSync(compressed, { out: new Uint8Array(entry.size + 1) });
      if (bytes.length !== entry.size || crc32(bytes) !== entry.crc)
        fail(`ZIPの内容が破損しています: ${entry.name}`);
      files[entry.name] = bytes;
    }
    const parsed: unknown = JSON.parse(strFromU8(files[scenarioName]!));
    const result = validateScenario(parsed);
    if (!result.ok)
      fail(
        `シナリオの構造が不正です: ${result.issues.map((i) => `${i.path}: ${i.message}`).join('\n')}`,
      );
    if (result.scenario.meta.id !== root) fail(`フォルダー名「${root}」とシナリオIDが一致しません`);
    const seen = new Set<string>();
    for (const scene of result.scenario.scenes) {
      numericId(scene.id);
      if (seen.has(scene.id)) fail(`シーンIDが重複しています: ${scene.id}`);
      seen.add(scene.id);
    }
    if (seen.size === 0) fail('シーンがありません');
    const resources: Record<string, Uint8Array> = Object.create(null);
    for (const entry of entries) {
      if (entry.name === scenarioName || entry.name.endsWith('/')) continue;
      if (!entry.name.startsWith(`${root}/`)) fail(`ルート外のファイルです: ${entry.name}`);
      resources[entry.name.slice(root.length + 1)] = files[entry.name]!;
    }
    return {
      name: input.name,
      scenario: result.scenario,
      resources,
      issues: inspectScenario(result.scenario),
      inputStats: {
        entries: entries.length,
        bytes: entries.reduce((sum, entry) => sum + entry.size, 0),
      },
    };
  } catch (error) {
    throw new Error(`${input.name}: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}

function numericId(id: string): number {
  const n = Number(id);
  if (!/^[0-9]+$/.test(id) || !Number.isSafeInteger(n))
    fail(`シーンIDは安全な非負整数が必要です: ${id}`);
  return n;
}

function compareId(a: string, b: string): number {
  return numericId(a) - numericId(b) || (a < b ? -1 : a > b ? 1 : 0);
}

export function parseBoundaries(value: string): number[] {
  const parts = value.split(',').map((part) => part.trim());
  if (parts.length === 0 || parts.some((part) => !/^[0-9]+$/.test(part)))
    fail('境界値はカンマ区切りの非負整数で指定してください');
  const values = parts.map(Number);
  if (values.length >= MAX_PARTS) fail(`分冊数は${MAX_PARTS}件以下にしてください`);
  if (values.some((n, i) => !Number.isSafeInteger(n) || (i > 0 && n <= values[i - 1]!)))
    fail('境界値は重複しない安全な整数を昇順で指定してください');
  return values;
}

export function splitArchive(archive: ScenarioArchive, boundaries: number[]): ScenarioArchive[] {
  if (archive.issues.some((issue) => issue.message.startsWith('条件を解釈できません:')))
    fail('解釈できない条件があるため分割できません');
  if (
    boundaries.length === 0 ||
    boundaries.length >= MAX_PARTS ||
    boundaries.some(
      (n, i) => !Number.isSafeInteger(n) || n < 0 || (i > 0 && n <= boundaries[i - 1]!),
    )
  )
    fail('分割境界が不正です');
  const groups = Array.from({ length: boundaries.length + 1 }, () => [] as Scenario['scenes']);
  for (const scene of archive.scenario.scenes) {
    const n = numericId(scene.id);
    const index = boundaries.findIndex((boundary) => n <= boundary);
    groups[index === -1 ? boundaries.length : index]!.push(scene);
  }
  if (groups.some((scenes) => scenes.length === 0))
    fail('シーンのない分冊があります。境界を修正してください');
  return groups.map((scenes, index) => {
    scenes.sort((a, b) => compareId(a.id, b.id));
    const lo = index === 0 ? 0 : boundaries[index - 1]! + 1;
    const hi = index === boundaries.length ? 'end' : boundaries[index];
    const scenario = {
      ...archive.scenario,
      scenes,
      licence: index === 0 ? archive.scenario.licence : [],
    };
    return {
      name: `${scenario.meta.id}-${lo}-${hi}.zip`,
      scenario,
      resources: archive.resources,
      issues: inspectScenario(scenario),
    };
  });
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, v]) => `${JSON.stringify(key)}:${canonical(v)}`)
      .join(',')}}`;
  return JSON.stringify(value);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function differingPaths(a: unknown, b: unknown, path: string): string[] {
  if (canonical(a) === canonical(b)) return [];
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const left = Object.entries(a);
    const right = Object.entries(b);
    const keys = new Set([...left.map(([key]) => key), ...right.map(([key]) => key)]);
    const leftValues = new Map(left);
    const rightValues = new Map(right);
    return [...keys].flatMap((key) =>
      differingPaths(leftValues.get(key), rightValues.get(key), `${path}.${key}`),
    );
  }
  return [path];
}

export function mergeArchives(inputs: ScenarioArchive[]): PreparedMerge {
  if (inputs.length < 2 || inputs.length > MAX_PARTS) fail(`分冊ZIPは2〜${MAX_PARTS}件必要です`);
  const archives = [...inputs].sort((a, b) =>
    compareId(
      a.scenario.scenes.map((s) => s.id).sort(compareId)[0]!,
      b.scenario.scenes.map((s) => s.id).sort(compareId)[0]!,
    ),
  );
  const base = archives[0]!.scenario;
  for (const archive of archives.slice(1)) {
    const differences = differingPaths(base.meta, archive.scenario.meta, 'meta');
    if (differences.length)
      fail(`${archive.name}: ${archives[0]!.name} と一致しないメタ情報: ${differences.join(', ')}`);
  }
  const scenario: Scenario = {
    ...base,
    $schema: DEFAULT_SCHEMA_URL,
    items: [],
    flags: [],
    params: [],
    enemies: [],
    results: [],
    groups: [],
    licence: [],
    scenes: [],
  };
  const conflicts: Conflict[] = [];
  const sceneSources = new Map<string, string>();
  const issueSources = new Map<string, string>([['meta', archives[0]!.name]]);
  const resources: Record<string, Uint8Array> = Object.create(null);
  const resourceOwners = new Map<string, string>();
  const resourceCase = new Map<string, string>();
  const groupKeys = new Set<string>();
  const licenceKeys = new Set<string>();
  const definitionOwners = new Map<string, string>();
  const mergeDefinitions = <T extends { id: string }>(
    key: string,
    destination: T[],
    incoming: T[],
    name: string,
  ) => {
    for (const definition of incoming) {
      const existing = destination.find((item) => item.id === definition.id);
      const ownerKey = `${key}:${definition.id}`;
      if (!existing) {
        issueSources.set(`${key}[${destination.length}]`, name);
        destination.push(definition);
        definitionOwners.set(ownerKey, name);
      } else if (canonical(existing) !== canonical(definition)) {
        conflicts.push({
          description: `${key} / ${definition.id}: ${definitionOwners.get(ownerKey)} を採用`,
          details: [
            `${definitionOwners.get(ownerKey)}: ${JSON.stringify(existing)}`,
            `${name}: ${JSON.stringify(definition)}`,
          ],
        });
      }
    }
  };
  for (const archive of archives) {
    for (const scene of archive.scenario.scenes) {
      const previous = sceneSources.get(scene.id);
      if (previous) fail(`シーンID ${scene.id} が重複しています: ${previous}, ${archive.name}`);
      sceneSources.set(scene.id, archive.name);
      scenario.scenes.push(scene);
    }
    mergeDefinitions('items', scenario.items, archive.scenario.items, archive.name);
    mergeDefinitions('flags', scenario.flags, archive.scenario.flags, archive.name);
    mergeDefinitions('params', scenario.params, archive.scenario.params, archive.name);
    mergeDefinitions('enemies', scenario.enemies, archive.scenario.enemies, archive.name);
    mergeDefinitions('results', scenario.results, archive.scenario.results, archive.name);
    for (const group of archive.scenario.groups) {
      const key = canonical(group);
      if (!groupKeys.has(key)) {
        groupKeys.add(key);
        issueSources.set(`groups[${scenario.groups.length}]`, archive.name);
        scenario.groups.push(group);
      }
    }
    for (const licence of archive.scenario.licence) {
      const key = canonical(licence);
      if (!licenceKeys.has(key)) {
        licenceKeys.add(key);
        scenario.licence.push(licence);
      }
    }
    for (const [path, bytes] of Object.entries(archive.resources)) {
      const lower = path.toLocaleLowerCase('en-US');
      const previousPath = resourceCase.get(lower);
      if (previousPath && previousPath !== path)
        fail(`大文字・小文字だけが異なる素材パスです: ${previousPath}, ${path}`);
      resourceCase.set(lower, path);
      const previous = resources[path];
      if (!previous) {
        resources[path] = bytes;
        resourceOwners.set(path, archive.name);
      } else if (!sameBytes(previous, bytes)) {
        conflicts.push({
          description: `${path}: ${resourceOwners.get(path)} を採用`,
          details: [
            `${resourceOwners.get(path)}: ${previous.length} bytes`,
            `${archive.name}: ${bytes.length} bytes`,
          ],
        });
      }
    }
  }
  scenario.scenes.sort((a, b) => compareId(a.id, b.id));
  const result = validateScenario(scenario);
  if (!result.ok)
    fail(
      `統合後の構造が不正です: ${result.issues.map((i) => `${i.path}: ${i.message}`).join('\n')}`,
    );
  const issues = inspectScenario(result.scenario);
  return { scenario: result.scenario, resources, conflicts, issues, sceneSources, issueSources };
}

export function writeArchive(archive: Pick<ScenarioArchive, 'scenario' | 'resources'>): Uint8Array {
  const root = archive.scenario.meta.id;
  if (!root || !safePath(root)) fail('シナリオIDが不正です');
  const files: Record<string, Uint8Array> = {
    [`${root}/scenario.json`]: strToU8(`${JSON.stringify(archive.scenario, null, 2)}\n`),
  };
  for (const [path, bytes] of Object.entries(archive.resources)) files[`${root}/${path}`] = bytes;
  return zipSync(files, { level: 0 });
}
