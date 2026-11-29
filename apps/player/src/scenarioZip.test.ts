import { readFileSync } from 'node:fs';
import { checkScenario, type Scenario } from '@stext/schema';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createScenarioArchive } from '../../playground/src/archive.js';
import {
  mergeArchives,
  parseBoundaries,
  readArchive,
  splitArchive,
  writeArchive,
  type ScenarioArchive,
} from './scenarioZip.js';

function fixture(): ScenarioArchive {
  const scenario: Scenario = {
    format: 'stext/2',
    meta: { id: 'test', title: '作品', author: '' },
    items: [{ id: 'key', name: '鍵' }],
    flags: [],
    params: [],
    enemies: [],
    results: [],
    groups: [{ title: '第一部', start: '0', end: '10' }],
    licence: [{ name: '素材', creator: '作者' }],
    scenes: [
      { id: '10', text: '終わり', end: 'good', choices: [] },
      { id: '0', text: '開始', choices: [{ label: '進む', to: ['10'] }] },
    ],
  };
  return {
    name: 'full.zip',
    scenario,
    resources: { 'capture/unused.png': strToU8('image') },
    issues: checkScenario(scenario),
  };
}

describe('scenario ZIP splitting and merging', () => {
  it('round-trips an actual Playground archive with cross-part references and unused assets', async () => {
    const original = fixture();
    const blob = await createScenarioArchive('p', original.scenario, [
      {
        projectId: 'p',
        scenarioId: 'test',
        path: 'capture/unused.png',
        fileName: 'unused.png',
        mimeType: 'image/png',
        blob: new Blob(['image']),
        createdAt: '',
        updatedAt: '',
      },
    ]);
    const archive = readArchive({
      name: 'playground.zip',
      bytes: new Uint8Array(await blob.arrayBuffer()),
    });
    const parts = splitArchive(archive, parseBoundaries('5'));
    expect(parts.map((part) => part.scenario.scenes.map((scene) => scene.id))).toEqual([
      ['0'],
      ['10'],
    ]);
    expect(parts[0]!.issues.some((issue) => issue.message.includes('10'))).toBe(true);
    expect(parts[1]!.scenario.licence).toEqual([]);
    expect(
      parts.every(
        (part) => part.scenario.items.length === 1 && part.resources['capture/unused.png'],
      ),
    ).toBe(true);
    const restored = mergeArchives(
      parts.reverse().map((part) => readArchive({ name: part.name, bytes: writeArchive(part) })),
    );
    expect(restored.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(restored.scenario).toEqual({
      ...original.scenario,
      $schema: restored.scenario.$schema,
      scenes: [...original.scenario.scenes].reverse(),
    });
    expect(restored.resources['capture/unused.png']).toEqual(strToU8('image'));
    const output = readArchive({ name: 'merged.zip', bytes: writeArchive(restored) });
    expect(output.scenario).toEqual(restored.scenario);
  });

  it('reports competing definitions and resources, taking the lowest scene ID first', () => {
    const parts = splitArchive(fixture(), [5]);
    parts[1]!.scenario.items = [
      { id: 'key', name: '別の鍵' },
      { id: 'new', name: '新しい鍵' },
    ];
    parts[1]!.resources = { 'capture/unused.png': strToU8('different') };
    const result = mergeArchives(parts.reverse());
    expect(result.scenario.items.map((item) => item.name)).toEqual(['鍵', '新しい鍵']);
    expect(result.resources['capture/unused.png']).toEqual(strToU8('image'));
    expect(result.conflicts).toHaveLength(2);
    expect(result.conflicts[0]!.details.join(' ')).toContain('別の鍵');
  });

  it('rejects invalid boundaries, duplicate IDs, differing meta and case-colliding paths', () => {
    expect(() => parseBoundaries('5, 5')).toThrow();
    expect(() => splitArchive(fixture(), [10])).toThrow('シーンのない分冊');
    let parts = splitArchive(fixture(), [5]);
    parts[1]!.scenario.scenes[0]!.id = '0';
    expect(() => mergeArchives(parts)).toThrow('重複');
    parts = splitArchive(fixture(), [5]);
    parts[1]!.scenario.meta = { ...parts[1]!.scenario.meta, title: '異なる' };
    expect(() => mergeArchives(parts)).toThrow('meta.title');
    parts = splitArchive(fixture(), [5]);
    parts[1]!.resources = { 'capture/UNUSED.png': strToU8('image') };
    expect(() => mergeArchives(parts)).toThrow('大文字');
  });

  it('reports overlapping groups and unresolved targets after merging', () => {
    const parts = splitArchive(fixture(), [5]);
    parts[1]!.scenario.groups = [{ title: '別の部', start: '10', end: '20', rule: '98' }];
    parts[1]!.scenario.scenes[0]!.choices = [{ label: '欠落', to: ['99'] }];
    const result = mergeArchives(parts);
    expect(result.issues.some((issue) => issue.message.includes('重複'))).toBe(true);
    expect(result.issues.some((issue) => issue.message.includes('99'))).toBe(true);
    expect(
      result.issues.some(
        (issue) => issue.path === 'groups[1].rule' && issue.message.includes('98'),
      ),
    ).toBe(true);
  });

  it('rejects unsafe paths, corruption and oversized declared data', () => {
    const scenario = strToU8(JSON.stringify(fixture().scenario));
    const unsafe = zipSync({ 'test/scenario.json': scenario, 'test/../evil': strToU8('bad') });
    expect(() => readArchive({ name: 'unsafe.zip', bytes: unsafe })).toThrow('安全でない');
    const ambiguous = zipSync({
      'test/scenario.json': scenario,
      'test/capture': strToU8('file'),
      'test/capture/other': strToU8('file'),
    });
    expect(() => readArchive({ name: 'ambiguous.zip', bytes: ambiguous })).toThrow('衝突');
    const zip = writeArchive(fixture());
    const broken = zip.slice();
    broken[40] = broken[40]! ^ 1;
    expect(() => readArchive({ name: 'broken.zip', bytes: broken })).toThrow();
    const tooBig = zip.slice();
    const end = tooBig.length - 22;
    const view = new DataView(tooBig.buffer, tooBig.byteOffset, tooBig.byteLength);
    const central = view.getUint32(end + 16, true);
    view.setUint32(central + 24, 64 * 1024 * 1024 + 1, true);
    expect(() => readArchive({ name: 'large.zip', bytes: tooBig })).toThrow('64 MiB');
  });

  it('accepts directory entries and preserves special resource names', () => {
    const scenario = strToU8(JSON.stringify(fixture().scenario));
    const bytes = zipSync({
      'test/': new Uint8Array(),
      'test/scenario.json': scenario,
      'test/__proto__': strToU8('asset'),
    });
    const archive = readArchive({ name: 'directories.zip', bytes });
    expect(archive.resources['__proto__']).toEqual(strToU8('asset'));
    expect(
      readArchive({ name: 'saved.zip', bytes: writeArchive(archive) }).resources['__proto__'],
    ).toEqual(strToU8('asset'));
  });

  it('identifies Slayer condition and missing-target errors without modifying the scenario', () => {
    const data = readFileSync(new URL('../../../scenarios/slayer/scenario.json', import.meta.url));
    const zip = zipSync({ 'slayer/scenario.json': new Uint8Array(data) });
    const archive = readArchive({ name: 'slayer.zip', bytes: zip });
    expect(archive.issues.some((issue) => issue.message.startsWith('条件を解釈できません:'))).toBe(
      true,
    );
    expect(archive.issues.some((issue) => issue.message.includes('2341'))).toBe(true);
    expect(() => splitArchive(archive, [1200])).toThrow('解釈できない条件');
  });
});
