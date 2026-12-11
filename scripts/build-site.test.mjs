import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { test } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));

test('公開マニュアルを生成し、ページ間リンクと画像を公開先に解決する', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'stext-manual-'));
  try {
    mkdirSync(path.join(fixture, 'scripts'));
    cpSync(
      path.join(root, 'scripts', 'build-site.mjs'),
      path.join(fixture, 'scripts', 'build-site.mjs'),
    );
    cpSync(
      path.join(root, 'scripts', 'build-scenario-authoring-kit.mjs'),
      path.join(fixture, 'scripts', 'build-scenario-authoring-kit.mjs'),
    );
    cpSync(
      path.join(root, 'scenario-authoring-kit'),
      path.join(fixture, 'scenario-authoring-kit'),
      { recursive: true },
    );
    const docs = path.join(fixture, 'docs');
    mkdirSync(docs);
    for (const file of readdirSync(path.join(root, 'docs'))) {
      if (file === 'manual.css' || /^manual-(player|playground.*|ai-authoring)\.md$/.test(file)) {
        cpSync(path.join(root, 'docs', file), path.join(docs, file));
      }
    }
    cpSync(path.join(root, 'docs', 'image'), path.join(docs, 'image'), { recursive: true });
    appendFileSync(
      path.join(docs, 'manual-playground.md'),
      '\n[section](manual-playground-save-export.md#example)\n[external](https://example.com/)\n',
    );
    symlinkSync(path.join(root, 'node_modules'), path.join(fixture, 'node_modules'), 'junction');
    for (const app of ['player', 'playground']) {
      const dist = path.join(fixture, 'apps', app, 'dist');
      mkdirSync(dist, { recursive: true });
      writeFileSync(path.join(dist, 'index.html'), '');
    }
    mkdirSync(path.join(fixture, 'apps', 'player', 'dist', '_app'));
    writeFileSync(path.join(fixture, 'apps', 'player', 'dist', '_app', 'style.css'), '');
    mkdirSync(path.join(fixture, 'prototype'));
    mkdirSync(path.join(fixture, 'schema'));

    execFileSync(process.execPath, [path.join(fixture, 'scripts', 'build-site.mjs')]);
    const kit = unzipSync(
      readFileSync(path.join(fixture, 'site', 'download', 'scenario-authoring-kit.zip')),
    );
    assert.ok(kit['scenario-authoring-kit/README.md']);
    const manualDir = path.join(fixture, 'site', 'manual');
    const index = readFileSync(path.join(manualDir, 'index.html'), 'utf8');
    for (const slug of ['player', 'playground', 'ai-authoring']) {
      assert.match(index, new RegExp(`href="\\./${slug}\\.html"`));
    }
    const aiManual = readFileSync(path.join(manualDir, 'ai-authoring.html'), 'utf8');
    assert.match(aiManual, /href="playground\.html"/);
    assert.match(aiManual, /href="playground-assets\.html"/);
    assert.match(aiManual, /href="playground-check-play\.html"/);
    assert.match(aiManual, /href="playground-save-export\.html"/);
    assert.match(aiManual, /href="playground-submission\.html"/);
    assert.match(
      aiManual,
      /href="https:\/\/snext1220\.github\.io\/stext-next\/download\/scenario-authoring-kit\.zip"/,
    );
    assert.doesNotMatch(aiManual, /href="manual-playground[^"]*\.md/);
    const slugs = [
      'playground',
      'playground-check-play',
      'playground-authoring',
      'playground-advanced',
      'playground-assets',
      'playground-save-export',
      'playground-submission',
    ];
    const entry = readFileSync(path.join(manualDir, 'playground.html'), 'utf8');
    assert.match(entry, /href="ai-authoring\.html"/);
    for (const slug of slugs.slice(1)) {
      assert.match(entry, new RegExp(`href="${slug}\\.html"`));
    }
    assert.match(entry, /href="playground-save-export\.html#example"/);
    assert.match(entry, /href="https:\/\/example\.com\/"/);
    // 見出しには GitHub と同じ規則の ID が付く（記号を除き、小文字化する）
    assert.match(entry, /<h2 id="マニュアルの案内">/);
    assert.match(entry, /<h2 id="1playgroundを開く">/);
    for (const slug of ['player', ...slugs]) {
      const html = readFileSync(path.join(manualDir, `${slug}.html`), 'utf8');
      if (slug !== 'playground' && slug !== 'player')
        assert.match(html, /href="playground\.html"/);
      assert.doesNotMatch(html, /href="[^"]+\.md(?:#|")/);
      for (const [, image] of html.matchAll(/<img [^>]*src="([^"]+)"/g)) {
        assert.doesNotThrow(() => readFileSync(path.join(manualDir, image)));
      }
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
}, 15000);
