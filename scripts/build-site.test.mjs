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
    const docs = path.join(fixture, 'docs');
    mkdirSync(docs);
    for (const file of readdirSync(path.join(root, 'docs'))) {
      if (file === 'manual.css' || /^manual-(player|playground.*)\.md$/.test(file)) {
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
    const manualDir = path.join(fixture, 'site', 'manual');
    const slugs = [
      'playground',
      'playground-check-play',
      'playground-authoring',
      'playground-assets',
      'playground-save-export',
      'playground-submission',
    ];
    const entry = readFileSync(path.join(manualDir, 'playground.html'), 'utf8');
    for (const slug of slugs.slice(1)) {
      assert.match(entry, new RegExp(`href="${slug}\\.html"`));
    }
    assert.match(entry, /href="playground-save-export\.html#example"/);
    assert.match(entry, /href="https:\/\/example\.com\/"/);
    for (const slug of slugs) {
      const html = readFileSync(path.join(manualDir, `${slug}.html`), 'utf8');
      if (slug !== 'playground') assert.match(html, /href="playground\.html"/);
      assert.doesNotMatch(html, /href="manual-playground[^"]*\.md/);
      for (const [, image] of html.matchAll(/<img [^>]*src="([^"]+)"/g)) {
        assert.doesNotThrow(() => readFileSync(path.join(manualDir, image)));
      }
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
