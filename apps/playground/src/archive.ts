import { inflateSync, strFromU8, Zip, ZipPassThrough } from 'fflate';
import { validateScenarioDraft, type DraftScenario as Scenario } from '@stext/schema';
import {
  collectResourceReferences,
  isSafeLocalResourcePath,
  MAX_RESOURCE_SIZE,
  resourceMimeType,
  validateResourceFile,
  type LocalResource,
} from './resources.js';

export const MAX_IMPORT_ARCHIVE_BYTES = 64 * 1024 * 1024;
export const MAX_IMPORT_ARCHIVE_ENTRIES = 4096;

export interface ArchiveProgress {
  completedBytes: number;
  totalBytes: number;
}

export interface ImportedScenarioResource {
  path: string;
  file: File;
}

export interface ImportedScenarioArchive {
  scenario: Scenario;
  resources: ImportedScenarioResource[];
}

interface ImportZipEntry {
  name: string;
  directory: boolean;
  size: number;
  crc: number;
  start: number;
  compressed: number;
  method: number;
}

const IMPORT_CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function importError(message: string): never {
  throw new Error(message);
}

function safeArchivePath(path: string): boolean {
  return (
    !!path &&
    !path.includes('\\') &&
    !/[<>:"|?*]/.test(path) &&
    !Array.from(path).some((character) => {
      const code = character.charCodeAt(0);
      return code < 0x20 || code === 0x7f;
    }) &&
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

function hasZip64Extra(data: Uint8Array, start: number, length: number): boolean {
  const end = start + length;
  if (end > data.length) importError('ZIPの拡張情報が不正です');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let cursor = start;
  while (cursor < end) {
    if (cursor + 4 > end) importError('ZIPの拡張情報が不正です');
    const tag = view.getUint16(cursor, true);
    const size = view.getUint16(cursor + 2, true);
    cursor += 4;
    if (cursor + size > end) importError('ZIPの拡張情報が不正です');
    if (tag === 0x0001) return true;
    cursor += size;
  }
  return false;
}

function importCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = IMPORT_CRC_TABLE[(crc ^ byte) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function inspectImportZip(data: Uint8Array): ImportZipEntry[] {
  if (data.byteLength > MAX_IMPORT_ARCHIVE_BYTES) importError('ZIPのサイズが64 MiBを超えています');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (position: number) => view.getUint16(position, true);
  const u32 = (position: number) => view.getUint32(position, true);
  let end = data.byteLength - 22;
  const first = Math.max(0, data.byteLength - 65557);
  while (end >= first && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.byteLength))
    end--;
  if (end < first) importError('ZIPの終端が見つかりません');
  if (end >= 20 && u32(end - 20) === 0x07064b50)
    importError('分割ZIPまたはZIP64には対応していません');

  const disk = u16(end + 4);
  const directoryDisk = u16(end + 6);
  const diskEntries = u16(end + 8);
  const count = u16(end + 10);
  const directorySize = u32(end + 12);
  const directoryOffset = u32(end + 16);
  if (
    disk !== 0 ||
    directoryDisk !== 0 ||
    diskEntries !== count ||
    count === 0xffff ||
    directoryOffset === 0xffffffff ||
    directorySize === 0xffffffff
  )
    importError('分割ZIPまたはZIP64には対応していません');
  if (count === 0) importError('ZIPにファイルがありません');
  if (count > MAX_IMPORT_ARCHIVE_ENTRIES) importError('ZIPエントリー数が4,096件を超えています');
  if (directoryOffset + directorySize !== end) importError('ZIPのディレクトリー情報が不正です');

  const entries: ImportZipEntry[] = [];
  const seenPaths = new Set<string>();
  const filePaths = new Set<string>();
  const localRanges: { start: number; end: number }[] = [];
  let cursor = directoryOffset;
  let totalSize = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50)
      importError('ZIPのエントリー情報が不正です');
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const crc = u32(cursor + 16);
    const compressed = u32(cursor + 20);
    const size = u32(cursor + 24);
    const nameLength = u16(cursor + 28);
    const extraLength = u16(cursor + 30);
    const commentLength = u16(cursor + 32);
    const startDisk = u16(cursor + 34);
    const externalAttributes = u32(cursor + 38);
    const local = u32(cursor + 42);
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > end || startDisk !== 0 || local + 30 > directoryOffset)
      importError('ZIPのエントリー位置が不正です');
    if (
      (flags & 0x2041) !== 0 ||
      ![0, 8].includes(method) ||
      compressed === 0xffffffff ||
      size === 0xffffffff ||
      hasZip64Extra(data, cursor + 46 + nameLength, extraLength)
    )
      importError('暗号化・未対応の圧縮形式・ZIP64は利用できません');

    const rawName = data.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = strFromU8(rawName, !(flags & 0x800));
    const directory = name.endsWith('/');
    const path = directory ? name.slice(0, -1) : name;
    if (!safeArchivePath(path)) importError(`安全でないZIPパスです: ${name}`);
    const pathKey = path.toLocaleLowerCase('en-US');
    if (seenPaths.has(pathKey)) importError(`ZIP内でパスが重複しています: ${name}`);
    seenPaths.add(pathKey);
    if (directory) {
      if (size !== 0 || compressed !== 0)
        importError(`ディレクトリーエントリーにデータがあります: ${name}`);
    } else {
      filePaths.add(pathKey);
    }

    const localNameLength = u16(local + 26);
    const localExtraLength = u16(local + 28);
    const localNameStart = local + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    if (
      dataStart + compressed > directoryOffset ||
      u16(local + 6) !== flags ||
      u16(local + 8) !== method ||
      strFromU8(
        data.subarray(localNameStart, localNameStart + localNameLength),
        !(flags & 0x800),
      ) !== name ||
      hasZip64Extra(data, localNameStart + localNameLength, localExtraLength)
    )
      importError(`ZIPのファイル情報が一致しません: ${name}`);

    const unixMode = externalAttributes >>> 16;
    const unixType = unixMode & 0xf000;
    if (unixType !== 0 && unixType !== 0x8000 && unixType !== 0x4000)
      importError(`通常ファイル・ディレクトリー以外は利用できません: ${name}`);
    if (size > MAX_IMPORT_ARCHIVE_BYTES)
      importError(`展開後のファイルが64 MiBを超えています: ${name}`);
    totalSize += size;
    if (totalSize > MAX_IMPORT_ARCHIVE_BYTES)
      importError('ZIPの展開後サイズが64 MiBを超えています');

    localRanges.push({ start: local, end: dataStart + compressed });
    entries.push({ name, directory, size, crc, start: dataStart, compressed, method });
    cursor = next;
  }
  if (cursor !== end) importError('ZIPのディレクトリー長が一致しません');

  localRanges.sort((left, right) => left.start - right.start);
  for (let index = 1; index < localRanges.length; index++) {
    if (localRanges[index - 1]!.end > localRanges[index]!.start)
      importError('ZIP内のファイルデータが重複しています');
  }
  for (const path of seenPaths) {
    const segments = path.split('/');
    segments.pop();
    while (segments.length) {
      if (filePaths.has(segments.join('/')))
        importError(`ZIPのファイルとフォルダーが衝突しています: ${path}`);
      segments.pop();
    }
  }
  return entries;
}

export function readScenarioArchive(input: {
  name: string;
  bytes: Uint8Array;
}): ImportedScenarioArchive {
  try {
    const entries = inspectImportZip(input.bytes);
    const roots = new Set(entries.map((entry) => entry.name.split('/')[0]));
    if (roots.size !== 1) importError('ZIPには一つのシナリオフォルダーが必要です');
    const root = [...roots][0];
    if (!root || !safeArchivePath(root)) importError('シナリオフォルダー名が不正です');
    const scenarioName = `${root}/scenario.json`;
    if (
      entries.filter((entry) => entry.name === scenarioName && !entry.directory).length !== 1 ||
      entries.some(
        (entry) =>
          entry.name.toLowerCase().endsWith('/scenario.json') && entry.name !== scenarioName,
      )
    )
      importError('ルート直下に一つのscenario.jsonが必要です');

    for (const entry of entries) {
      if (entry.name === `${root}/` && entry.directory) continue;
      if (!entry.name.startsWith(`${root}/`)) importError(`ルート外のファイルです: ${entry.name}`);
      const path = entry.name.slice(root.length + 1).replace(/\/$/, '');
      if (entry.directory) {
        if (
          path &&
          !['capture', 'bgm', 'chara'].some(
            (folder) => path === folder || path.startsWith(`${folder}/`),
          )
        )
          importError(`許可されていないフォルダーです: ${entry.name}`);
      } else if (entry.name !== scenarioName) {
        if (!isSafeLocalResourcePath(path))
          importError(`素材として使用できないパスです: ${entry.name}`);
        if (entry.size > MAX_RESOURCE_SIZE)
          importError(
            `${entry.name}: 素材1ファイルの上限${MAX_RESOURCE_SIZE / 1024 / 1024} MiBを超えています`,
          );
      }
    }

    let scenario: Scenario | undefined;
    const resources: ImportedScenarioResource[] = [];
    const scenarioEntry = entries.find((entry) => entry.name === scenarioName && !entry.directory);
    if (!scenarioEntry) importError('scenario.jsonを読み込めません');
    const extractionEntries = [
      scenarioEntry,
      ...entries.filter((entry) => entry !== scenarioEntry),
    ];
    for (const entry of extractionEntries) {
      if (entry.directory) continue;
      const compressed = input.bytes.subarray(entry.start, entry.start + entry.compressed);
      let bytes: Uint8Array;
      try {
        bytes =
          entry.method === 0
            ? compressed
            : inflateSync(compressed, { out: new Uint8Array(entry.size + 1) });
      } catch (error) {
        throw new Error(
          `ZIPの展開に失敗しました: ${entry.name} (${error instanceof Error ? error.message : String(error)})`,
          { cause: error },
        );
      }
      if (bytes.byteLength !== entry.size || importCrc32(bytes) !== entry.crc)
        importError(`ZIPの内容が破損しています: ${entry.name}`);
      if (entry.name === scenarioName) {
        let data: unknown;
        try {
          data = JSON.parse(strFromU8(bytes));
        } catch (error) {
          throw new Error(`scenario.jsonをJSONとして読み込めません: ${String(error)}`, {
            cause: error,
          });
        }
        const result = validateScenarioDraft(data);
        if (!result.ok)
          importError(
            `シナリオの構造が不正です: ${result.issues[0]?.path} ${result.issues[0]?.message}`,
          );
        if (result.scenario.meta.id !== root)
          importError(`フォルダー名「${root}」とシナリオIDが一致しません`);
        const idError = validateArchiveId(result.scenario.meta.id);
        if (idError) importError(idError);
        scenario = result.scenario;
        continue;
      }
      const path = entry.name.slice(root.length + 1);
      const fileName = path.split('/').pop()!;
      const mimeType = resourceMimeType(new File([], fileName));
      const fileContents = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(fileContents).set(bytes);
      const file = new File([fileContents], fileName, { type: mimeType });
      const validationError = validateResourceFile(path, file);
      if (validationError) importError(`${entry.name}: ${validationError}`);
      if (file.size > MAX_RESOURCE_SIZE)
        importError(
          `${entry.name}: 素材1ファイルの上限${MAX_RESOURCE_SIZE / 1024 / 1024} MiBを超えています`,
        );
      resources.push({ path, file });
    }
    if (!scenario) importError('scenario.jsonを読み込めません');
    return { scenario, resources };
  } catch (error) {
    throw new Error(`${input.name}: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}

export function validateArchiveId(id: string | undefined): string | undefined {
  if (!id?.trim()) return 'シナリオ ID を設定してから ZIP を作成してください';
  if (
    id.includes('/') ||
    id.includes('\\') ||
    id === '.' ||
    id === '..' ||
    /[<>:"|?*]/.test(id) ||
    /[. ]$/.test(id) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(id) ||
    Array.from(id, (character) => character.charCodeAt(0)).some(
      (code) => code < 0x20 || code === 0x7f,
    )
  )
    return 'シナリオ ID は ZIP のフォルダー名に使えない形式です。安全な ID に変更してください';
  return undefined;
}

export function findMissingResources(
  projectId: string,
  scenario: Scenario,
  resources: readonly LocalResource[],
): string[] {
  const registered = new Set(
    resources
      .filter((resource) => resource.projectId === projectId)
      .map((resource) => resource.path),
  );
  return collectResourceReferences(scenario)
    .map((reference) => reference.path)
    .filter((path) => !registered.has(path));
}

export function createScenarioArchive(
  projectId: string,
  scenario: Scenario,
  resources: readonly LocalResource[],
  onProgress: (progress: ArchiveProgress) => void = () => {},
): Promise<Blob> {
  const idError = validateArchiveId(scenario.meta.id);
  if (idError) return Promise.reject(new Error(idError));

  const root = scenario.meta.id!;
  const projectResources = resources.filter((resource) => resource.projectId === projectId);
  const entries = [
    {
      path: `${root}/scenario.json`,
      blob: new Blob([`${JSON.stringify(scenario, null, 2)}\n`], {
        type: 'application/json',
      }),
    },
    ...projectResources.map((resource) => ({
      path: `${root}/${resource.path}`,
      blob: resource.blob,
    })),
  ];
  const paths = new Set<string>();
  for (const resource of projectResources) {
    if (!isSafeLocalResourcePath(resource.path))
      return Promise.reject(new Error(`ZIPに使用できない素材パスです: ${resource.path}`));
  }
  for (const entry of entries) {
    const key = entry.path.toLocaleLowerCase('en-US');
    if (paths.has(key))
      return Promise.reject(new Error(`ZIP内でファイル名が衝突しています: ${entry.path}`));
    paths.add(key);
    if (!(entry.blob instanceof Blob))
      return Promise.reject(new Error(`素材を読み込めません: ${entry.path}`));
  }

  const totalBytes = entries.reduce((total, entry) => total + entry.blob.size, 0);
  let completedBytes = 0;
  onProgress({ completedBytes, totalBytes });

  return new Promise((resolve, reject) => {
    const chunks: Blob[] = [];
    let settled = false;
    let activePath = 'ZIPデータ';
    const archive = new Zip((error, data, final) => {
      if (settled) return;
      if (error) {
        settled = true;
        reject(
          new Error(
            `${activePath} の圧縮に失敗しました: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
        return;
      }
      if (data) {
        const copy = new ArrayBuffer(data.byteLength);
        new Uint8Array(copy).set(data);
        chunks.push(new Blob([copy]));
      }
      if (final) {
        settled = true;
        resolve(new Blob(chunks, { type: 'application/zip' }));
      }
    });

    void (async () => {
      for (const entry of entries) {
        activePath = entry.path;
        const file = new ZipPassThrough(entry.path);
        archive.add(file);
        const reader = entry.blob.stream().getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              file.push(new Uint8Array(), true);
              break;
            }
            file.push(value);
            completedBytes += value.byteLength;
            onProgress({ completedBytes, totalBytes });
          }
        } catch (error) {
          throw new Error(
            `${entry.path} を読み込めませんでした: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
          );
        } finally {
          reader.releaseLock();
        }
      }
      archive.end();
    })().catch((error: unknown) => {
      if (settled) return;
      settled = true;
      archive.terminate();
      reject(error);
    });
  });
}
