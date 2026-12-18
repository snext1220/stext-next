import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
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

test('公開ページを生成し、サイトマップとページ内リンクを確認する', () => {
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
    for (const directory of ['scenarios', 'assets']) {
      mkdirSync(path.join(fixture, directory));
      writeFileSync(path.join(fixture, directory, 'must-not-copy.txt'), '');
    }
    cpSync(path.join(root, 'package.json'), path.join(fixture, 'package.json'));
    cpSync(path.join(root, 'workspace-aliases.ts'), path.join(fixture, 'workspace-aliases.ts'));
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
    const playerApp = path.join(fixture, 'apps', 'player');
    mkdirSync(playerApp, { recursive: true });
    cpSync(path.join(root, 'apps', 'player', 'src'), path.join(playerApp, 'src'), {
      recursive: true,
    });
    cpSync(
      path.join(root, 'apps', 'player', 'vite.config.ts'),
      path.join(playerApp, 'vite.config.ts'),
    );
    for (const workspace of ['convert', 'core', 'schema', 'ui']) {
      cpSync(
        path.join(root, 'packages', workspace, 'src'),
        path.join(fixture, 'packages', workspace, 'src'),
        { recursive: true },
      );
    }
    for (const app of ['player', 'playground']) {
      const dist = path.join(fixture, 'apps', app, 'dist');
      mkdirSync(dist, { recursive: true });
      writeFileSync(path.join(dist, 'index.html'), '');
    }
    mkdirSync(path.join(fixture, 'apps', 'player', 'dist', '_app'));
    writeFileSync(path.join(fixture, 'apps', 'player', 'dist', '_app', 'style.css'), '');
    const scenarioDist = path.join(fixture, 'apps', 'player', 'dist', 'scenarios');
    mkdirSync(path.join(scenarioDist, 'demo', 'capture'), { recursive: true });
    writeFileSync(
      path.join(scenarioDist, 'index.json'),
      JSON.stringify([
        {
          id: 'demo',
          title: 'Demo & Quest',
          listed: true,
          author: 'A <B>',
          updated: '2025-01-02',
          published: '2024-12-01',
          series: 'Series',
          tags: ['冒険', '謎 & 探索'],
          level: 3,
          v2: true,
          comment: 'Author <message> & note',
          prologue: '**Bold opening**\n\n<script>alert(1)</script><p class="award">Beginning</p>',
          scenes: 1234,
          results: 0,
        },
        {
          id: 'newer-demo',
          title: 'Newest <Story>',
          listed: true,
          updated: '2026-04-03',
          comment: 'Only a comment',
          scenes: 1,
          results: 0,
        },
        {
          id: 'undated-demo',
          title: 'Undated',
          listed: true,
          author: 'No Date',
          scenes: 1,
          results: 0,
        },
        { id: 'hidden', title: 'Hidden', listed: false, scenes: 1, results: 0 },
        {
          id: 'upcoming',
          title: 'Upcoming',
          listed: true,
          unpublished: true,
          scenes: 1,
          results: 0,
        },
      ]),
    );
    for (const id of ['demo', 'newer-demo', 'undated-demo']) {
      mkdirSync(path.join(scenarioDist, id), { recursive: true });
      writeFileSync(path.join(scenarioDist, id, 'scenario.json'), '{}');
    }
    writeFileSync(path.join(scenarioDist, 'demo', 'capture', 'intro.png'), '');
    mkdirSync(path.join(fixture, 'prototype', 'design'), { recursive: true });
    writeFileSync(path.join(fixture, 'prototype', 'design', 'index.html'), '');
    mkdirSync(path.join(fixture, 'schema'));

    execFileSync(process.execPath, [path.join(fixture, 'scripts', 'build-site.mjs')]);
    const kit = unzipSync(
      readFileSync(path.join(fixture, 'site', 'download', 'scenario-authoring-kit.zip')),
    );
    assert.ok(kit['scenario-authoring-kit/README.md']);
    const manualDir = path.join(fixture, 'site', 'manual');
    const index = readFileSync(path.join(manualDir, 'index.html'), 'utf8');
    assert.ok(index.includes('<title>ドキュメント一覧 | SORCERIAN NText</title>'));
    assert.ok(
      index.includes(
        'name="description" content="プレイヤー・Playground向けマニュアル、NTextの案内、公開シナリオの紹介ページをまとめています。"',
      ),
    );
    assert.ok(index.includes('<h1>ドキュメント一覧</h1>'));
    const categoryPositions = [
      '<h2>マニュアル</h2>',
      '<h2>案内</h2>',
      '<h2>シナリオ紹介（更新年月日順）</h2>',
    ].map((heading) => index.indexOf(heading));
    assert.ok(
      categoryPositions[0] < categoryPositions[1] && categoryPositions[1] < categoryPositions[2],
    );
    assert.match(index, /<h2>マニュアル<\/h2>[\s\S]*href="\.\/player\.html">プレイヤーの遊び方/);
    assert.match(index, /href="\.\/playground\.html">Playground入門/);
    assert.doesNotMatch(index, /href="\.\/ai-authoring\.html"/);
    assert.match(index, /<h2>案内<\/h2>[\s\S]*href="\.\.\/about\/">ソーサリアン NText とは/);
    assert.match(index, /href="\.\.\/links\/">歴史展示室/);
    assert.match(index, /href="\.\.\/post\/">制作工房（シナリオを投稿する）/);
    const newestScenarioLink = index.indexOf(
      'href="../scenarios/newer-demo/">Newest &lt;Story&gt;（2026-04-03更新）',
    );
    const demoScenarioLink = index.indexOf(
      'href="../scenarios/demo/">Demo &amp; Quest（A &lt;B&gt;・2025-01-02更新）',
    );
    const undatedScenarioLink = index.indexOf(
      'href="../scenarios/undated-demo/">Undated（No Date）',
    );
    assert.ok(newestScenarioLink >= 0 && newestScenarioLink < demoScenarioLink);
    assert.ok(demoScenarioLink < undatedScenarioLink);
    assert.doesNotMatch(index, /scenarios\/(?:hidden|upcoming)\//);
    const aiManual = readFileSync(path.join(manualDir, 'ai-authoring.html'), 'utf8');
    assert.match(aiManual, /<a href="\.\/">ドキュメント一覧<\/a>/);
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
      if (slug !== 'playground' && slug !== 'player') assert.match(html, /href="playground\.html"/);
      assert.doesNotMatch(html, /href="[^"]+\.md(?:#|")/);
      for (const [, image] of html.matchAll(/<img [^>]*src="([^"]+)"/g)) {
        assert.doesNotThrow(() => readFileSync(path.join(manualDir, image)));
      }
    }
    const sitemap = readFileSync(path.join(fixture, 'site', 'sitemap.xml'), 'utf8');
    assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    const robots = readFileSync(path.join(fixture, 'site', 'robots.txt'), 'utf8');
    assert.equal(robots, 'Sitemap: https://snext1220.github.io/stext-next/sitemap.xml\n');
    for (const url of [
      'https://snext1220.github.io/stext-next/',
      'https://snext1220.github.io/stext-next/playground/',
      'https://snext1220.github.io/stext-next/manual/',
      ...['player', 'ai-authoring', ...slugs].map(
        (slug) => `https://snext1220.github.io/stext-next/manual/${slug}.html`,
      ),
      'https://snext1220.github.io/stext-next/prototype/design/index.html',
      'https://snext1220.github.io/stext-next/scenarios/demo/',
      'https://snext1220.github.io/stext-next/scenarios/newer-demo/',
      'https://snext1220.github.io/stext-next/scenarios/undated-demo/',
      'https://snext1220.github.io/stext-next/post/',
      'https://snext1220.github.io/stext-next/about/',
      'https://snext1220.github.io/stext-next/links/',
    ]) {
      assert.ok(sitemap.includes(`<loc>${url}</loc>`));
    }
    assert.doesNotMatch(sitemap, /\/scenarios\/(?:hidden|upcoming)\//);
    for (const directory of ['scenarios', 'assets']) {
      assert.equal(
        existsSync(path.join(fixture, 'apps', 'player', 'dist', directory, 'must-not-copy.txt')),
        false,
      );
    }
    const scenarioPage = readFileSync(
      path.join(fixture, 'site', 'scenarios', 'demo', 'index.html'),
      'utf8',
    );
    assert.match(scenarioPage, /<title>Demo &amp; Quest \| SORCERIAN NText<\/title>/);
    assert.match(scenarioPage, /<body class="manual-page scenario-intro">/);
    assert.match(scenarioPage, /<p class="award">Beginning<\/p>/);
    assert.doesNotMatch(scenarioPage, /<script|alert\(1\)/);
    for (const [label, value] of [
      ['分類', '冒険・謎 &amp; 探索'],
      ['シリーズ', 'Series'],
      ['シーン数', '1,234'],
      ['難易度', '3'],
      ['公開日', '2024/12/01'],
      ['更新日', '2025/01/02'],
      ['NText対応', 'NT勲章あり'],
      ['作者より', 'Author &lt;message&gt; &amp; note'],
    ]) {
      assert.ok(scenarioPage.includes(`<dt>${label}</dt><dd>${value}</dd>`));
    }
    assert.doesNotMatch(scenarioPage, /取得実績/);
    const undatedPage = readFileSync(
      path.join(fixture, 'site', 'scenarios', 'undated-demo', 'index.html'),
      'utf8',
    );
    assert.doesNotMatch(undatedPage, /<dt>(?:公開日|更新日|分類|難易度|作者より|NText対応)<\/dt>/);
    const commentOnlyPage = readFileSync(
      path.join(fixture, 'site', 'scenarios', 'newer-demo', 'index.html'),
      'utf8',
    );
    assert.ok(commentOnlyPage.includes('<dt>作者より</dt><dd>Only a comment</dd>'));
    assert.match(scenarioPage, /https:\/\/snext1220\.github\.io\/stext-next\/#\/create\/demo/);
    const manualCss = readFileSync(path.join(manualDir, 'manual.css'), 'utf8');
    assert.match(manualCss, /\.scenario-intro \.manual-content a\.btn\s*\{/);
    for (const [slug, title] of [
      ['post', '制作工房（シナリオを投稿する）'],
      ['about', 'ソーサリアン NText とは'],
      ['links', '歴史展示室'],
    ]) {
      const page = readFileSync(path.join(fixture, 'site', slug, 'index.html'), 'utf8');
      assert.match(
        page,
        new RegExp(
          `<link rel="canonical" href="https://snext1220\\.github\\.io/stext-next/${slug}/"`,
        ),
      );
      assert.ok(page.includes(`<h1 class="page-title">${title}</h1>`));
      assert.ok(page.includes(`href="https://snext1220.github.io/stext-next/#/${slug}"`));
      assert.doesNotMatch(page, /<button\b/);
      assert.doesNotMatch(page, /href="#\//);
      const content = page.match(/<main class="shell">([\s\S]*?)<\/main>/)?.[1] ?? '';
      assert.doesNotMatch(content, /(?:href|src)="\.\.?\//);
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
}, 60000);
