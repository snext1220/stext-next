import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { newGameState } from '@stext/core';
import { validateScenario, validateScenarioDraft, type DraftScenario } from '@stext/schema';
import { emptyScenario } from './model.js';
import type { LocalResource } from './resources.js';
import { loadExportSnapshot, saveScenario, writePreviewSave } from './store-persistence.js';
import {
  createScenarioArchive,
  findMissingResources,
  MAX_IMPORT_ARCHIVE_BYTES,
  readScenarioArchive,
  validateArchiveId,
} from './archive.js';

function resource(projectId: string, path: string, body: string): LocalResource {
  return {
    projectId,
    scenarioId: 'forest',
    path,
    fileName: path.split('/').pop()!,
    mimeType: 'image/png',
    blob: new Blob([body], { type: 'image/png' }),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('scenario archive', () => {
  it('does not include preview saves in the backup ZIP or scenario JSON', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    try {
      const scenario = emptyScenario('バックアップ');
      scenario.meta.id = 'backup';
      await saveScenario('project-1', scenario);
      const state = newGameState(() => 0);
      state.chara.name = '試遊のセーブだけの名前';
      await writePreviewSave(
        'project-1',
        {
          projectId: 'project-1',
          savedAt: '2026-11-09T12:00:00Z',
          scenarioJson: JSON.stringify(scenario),
          state,
        },
        null,
      );
      const snapshot = await loadExportSnapshot('project-1');
      const blob = await createScenarioArchive('project-1', snapshot.scenario, snapshot.resources);
      const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      expect(Object.keys(entries)).toEqual(['backup/scenario.json']);
      const json = strFromU8(entries['backup/scenario.json']!);
      expect(JSON.parse(json)).toEqual(scenario);
      expect(json).not.toContain('試遊のセーブだけの名前');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('imports the standard archive and preserves drafts and unreferenced media', async () => {
    const scenario: DraftScenario = {
      ...emptyScenario(),
      meta: { id: 'draft', title: '未完成' },
      scenes: [
        {
          id: '0',
          text: '',
          choices: [{ label: '', to: [''], cast: ['HEA'] }],
          effects: { hp: '1..' },
        },
      ],
    };
    const blob = await createScenarioArchive('project-1', scenario, [
      resource('project-1', 'capture/keep.png', 'keep'),
      resource('project-1', 'bgm/unreferenced.mp3', 'audio'),
    ]);

    const imported = readScenarioArchive({
      name: 'draft.zip',
      bytes: new Uint8Array(await blob.arrayBuffer()),
    });

    expect(imported.scenario).toEqual(scenario);
    expect(imported.resources.map(({ path }) => path)).toEqual([
      'capture/keep.png',
      'bgm/unreferenced.mp3',
    ]);
    expect(await imported.resources[0]!.file.text()).toBe('keep');
    expect(imported.resources[1]!.file.type).toBe('audio/mpeg');
  });

  it('rejects unsafe ZIP paths and resource sizes before extracting media', () => {
    const scenario = emptyScenario();
    scenario.meta.id = 'forest';
    const unsafe = zipSync({
      'forest/scenario.json': strToU8(JSON.stringify(scenario)),
      'forest/../secret.png': strToU8('unsafe'),
    });
    expect(() => readScenarioArchive({ name: 'unsafe.zip', bytes: unsafe })).toThrow(
      /安全でないZIPパス/,
    );

    const oversized = zipSync({
      'forest/scenario.json': strToU8(JSON.stringify(scenario)),
      'forest/capture/large.png': strToU8('small body'),
    });
    const dataView = new DataView(oversized.buffer, oversized.byteOffset, oversized.byteLength);
    let centralOffset = -1;
    for (let index = 0; index + 46 <= oversized.length; index++) {
      if (dataView.getUint32(index, true) !== 0x02014b50) continue;
      const nameLength = dataView.getUint16(index + 28, true);
      const name = strFromU8(oversized.subarray(index + 46, index + 46 + nameLength));
      if (name === 'forest/capture/large.png') {
        centralOffset = index;
        break;
      }
    }
    expect(centralOffset).toBeGreaterThanOrEqual(0);
    dataView.setUint32(centralOffset + 24, 50 * 1024 * 1024 + 1, true);
    expect(() => readScenarioArchive({ name: 'oversized.zip', bytes: oversized })).toThrow(
      /上限50 MiB/,
    );
  });

  it('rejects data that does not match the ZIP entry checksum', () => {
    const scenario = emptyScenario();
    scenario.meta.id = 'forest';
    const archive = zipSync({
      'forest/scenario.json': strToU8(JSON.stringify(scenario)),
    });
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    let centralOffset = -1;
    for (let index = 0; index + 46 <= archive.length; index++) {
      if (view.getUint32(index, true) === 0x02014b50) {
        centralOffset = index;
        break;
      }
    }
    expect(centralOffset).toBeGreaterThanOrEqual(0);
    view.setUint32(centralOffset + 16, view.getUint32(centralOffset + 16, true) ^ 1, true);

    expect(() => readScenarioArchive({ name: 'corrupt.zip', bytes: archive })).toThrow(
      /ZIPの内容が破損/,
    );
  });

  it('rejects ZIP files that exceed the archive byte limit', () => {
    expect(() =>
      readScenarioArchive({
        name: 'large.zip',
        bytes: new Uint8Array(MAX_IMPORT_ARCHIVE_BYTES + 1),
      }),
    ).toThrow(/ZIPのサイズが64 MiB/);
  });

  it('rejects ZIP files with too many entries before extracting them', () => {
    const files = Object.fromEntries(
      Array.from({ length: 4097 }, (_, index) => [`forest/${index}.png`, new Uint8Array()]),
    );
    expect(() =>
      readScenarioArchive({
        name: 'many-entries.zip',
        bytes: zipSync(files),
      }),
    ).toThrow(/4,096件を超えています/);
  });

  it('backs up unfinished values and resources in a readable draft', async () => {
    const scenario: DraftScenario = {
      ...emptyScenario(),
      meta: { id: 'draft', title: '未完成' },
      scenes: [
        {
          id: '0',
          text: '',
          choices: [{ label: '', to: [''], cast: ['HEA'] }],
          effects: { hp: '1..' },
        },
      ],
    };
    const blob = await createScenarioArchive('project-1', scenario, [
      resource('project-1', 'capture/keep.png', 'keep'),
    ]);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const restored: unknown = JSON.parse(strFromU8(files['draft/scenario.json']!));
    expect(restored).toEqual(scenario);
    expect(validateScenario(restored).ok).toBe(false);
    expect(validateScenarioDraft(restored)).toEqual({ ok: true, scenario });
    expect(strFromU8(files['draft/capture/keep.png']!)).toBe('keep');
  });

  it('includes the scenario and every resource for that project, including unreferenced files', async () => {
    const scenario = emptyScenario();
    scenario.meta.id = 'forest';
    scenario.meta.bgm = { main: '@field01' };
    scenario.scenes[0]!.text = '![forest](tree.png)';
    const resources = [
      resource('project-1', 'capture/tree.png', 'image'),
      resource('project-1', 'chara/hero.png', 'unreferenced'),
      resource('project-2', 'capture/other.png', 'other project'),
    ];
    const progress: number[] = [];

    const blob = await createScenarioArchive('project-1', scenario, resources, (event) => {
      progress.push(event.completedBytes);
    });
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));

    expect(Object.keys(files).sort()).toEqual([
      'forest/capture/tree.png',
      'forest/chara/hero.png',
      'forest/scenario.json',
    ]);
    expect(strFromU8(files['forest/capture/tree.png']!)).toBe('image');
    expect(strFromU8(files['forest/chara/hero.png']!)).toBe('unreferenced');
    expect(JSON.parse(strFromU8(files['forest/scenario.json']!))).toEqual(scenario);
    expect(progress.at(-1)).toBe(
      new Blob([JSON.stringify(scenario, null, 2) + '\n']).size +
        resources[0]!.blob.size +
        resources[1]!.blob.size,
    );
  });

  it('reports unregistered scenario-local references but ignores shared resources', () => {
    const scenario = emptyScenario();
    scenario.meta.id = 'forest';
    scenario.meta.bgm = { main: '@field01', happy: 'theme' };
    scenario.scenes[0]!.text = '![missing](missing.png)';

    expect(findMissingResources('project-1', scenario, [])).toEqual([
      'capture/missing.png',
      'bgm/theme.mp3',
    ]);
  });

  it('rejects unsafe IDs and archive paths', async () => {
    expect(validateArchiveId(undefined)).toContain('シナリオ ID');
    expect(validateArchiveId('../outside')).toContain('フォルダー名');

    const scenario = emptyScenario();
    scenario.meta.id = 'forest';
    await expect(
      createScenarioArchive('project-1', scenario, [
        resource('project-1', 'capture/../secret.png', 'unsafe'),
      ]),
    ).rejects.toThrow('素材パス');
  });

  it('identifies the resource path when reading a stored blob fails', async () => {
    const scenario = emptyScenario();
    scenario.meta.id = 'forest';
    const broken = new Blob(['unreadable']);
    Object.defineProperty(broken, 'stream', {
      value: () =>
        new ReadableStream({
          start(controller) {
            controller.error(new Error('read failed'));
          },
        }),
    });

    await expect(
      createScenarioArchive('project-1', scenario, [
        { ...resource('project-1', 'capture/broken.png', ''), blob: broken },
      ]),
    ).rejects.toThrow('forest/capture/broken.png を読み込めませんでした');
  });
});
