// GitHub Pages に公開するサイトを site/ に組み立てる（npm run build のあとで実行する）。
//
//   site/                  プレイヤー（apps/player/dist。scenarios/（シナリオと挿絵・BGM）と assets/（共通の素材）を含む）
//   site/playground/       Playground（シナリオの編集環境。シナリオと素材はプレイヤーのものを使う）
//   site/prototype/        デザインプロトタイプ（これまでと同じ URL）
//   site/schema/           シナリオの JSON Schema（各シナリオの $schema が指す URL）
//   site/manual/           プレイヤー・Playground・AI制作のマニュアル
//   site/download/         シナリオ制作用 AI プロジェクト
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import { Marked } from 'marked';
import { buildScenarioAuthoringKit } from './build-scenario-authoring-kit.mjs';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const site = root('site');
const player = root('apps/player/dist');
const playground = root('apps/playground/dist');
const siteBaseUrl = 'https://snext1220.github.io/stext-next/';
const scenarioPurifier = createDOMPurify(new JSDOM('').window);
const scenarioMarkdown = new Marked({ breaks: true, gfm: true, async: false });
const manuals = [
  { slug: 'player', title: 'ソーサリアン NText の遊び方', source: 'docs/manual-player.md' },
  { slug: 'playground', title: 'Playground入門', source: 'docs/manual-playground.md' },
  { slug: 'ai-authoring', title: 'AIとシナリオを作ろう', source: 'docs/manual-ai-authoring.md' },
  {
    slug: 'playground-check-play',
    title: 'Playground：検査と試遊',
    source: 'docs/manual-playground-check-play.md',
  },
  {
    slug: 'playground-authoring',
    title: 'Playground：シナリオの編集',
    source: 'docs/manual-playground-authoring.md',
  },
  {
    slug: 'playground-advanced',
    title: 'Playground：シナリオの編集（上級編）',
    source: 'docs/manual-playground-advanced.md',
  },
  {
    slug: 'playground-assets',
    title: 'Playground：画像・音声素材',
    source: 'docs/manual-playground-assets.md',
  },
  {
    slug: 'playground-save-export',
    title: 'Playground：保存とエクスポート',
    source: 'docs/manual-playground-save-export.md',
  },
  {
    slug: 'playground-submission',
    title: 'Playground：作品の提出',
    source: 'docs/manual-playground-submission.md',
  },
];
const manualLinks = new Map(
  manuals.map(({ source, slug }) => [source.replace(/^docs\//, ''), `${slug}.html`]),
);
const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return entities[char];
  });
const renderPrologue = (markdown) => {
  const source = markdown
    .replace(/^[ \t]*-{2}[ \t]*$/gm, '\n\n---\n\n')
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  const html = scenarioMarkdown.parse(source);
  return scenarioPurifier.sanitize(html, {
    ADD_TAGS: ['stext-input', 'ruby', 'rt', 'rp'],
    ADD_ATTR: ['param', 'value', 'data-effect', 'target'],
  });
};

for (const dist of [player, playground]) {
  if (!existsSync(`${dist}/index.html`)) {
    console.error(`${dist} がありません。先に npm run build を実行してください`);
    process.exit(1);
  }
}
rmSync(site, { recursive: true, force: true });
cpSync(player, site, { recursive: true });
cpSync(playground, `${site}/playground`, { recursive: true });
cpSync(root('prototype'), `${site}/prototype`, { recursive: true });
cpSync(root('schema'), `${site}/schema`, { recursive: true });
buildScenarioAuthoringKit(`${site}/download/scenario-authoring-kit.zip`);

const manualSite = `${site}/manual`;
mkdirSync(manualSite, { recursive: true });
cpSync(root('docs/image'), `${manualSite}/image`, { recursive: true });
cpSync(root('docs/manual.css'), `${manualSite}/manual.css`);

const playerStyles = readdirSync(`${site}/_app`).filter((file) => file.endsWith('.css'));
if (playerStyles.length === 0) {
  throw new Error('プレイヤーの CSS がありません。先に npm run build を実行してください');
}
const stylesheetLinks = [
  ...playerStyles.map((file) => `<link rel="stylesheet" href="../_app/${file}" />`),
  '<link rel="stylesheet" href="./manual.css" />',
].join('\n    ');
const pageStart = (title) => `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="${title}" />
    <title>${title} | SORCERIAN NText</title>
    ${stylesheetLinks}
  </head>
  <body class="manual-page">
    <header class="topbar">
      <nav class="topbar-in">
        <a class="brand" href="../">SORCERIAN NText</a>
        <a href="./">マニュアル一覧</a>
      </nav>
    </header>`;

/** GitHub の自動アンカーに合わせた見出し ID（小文字にして記号を除き、空白を - にする） */
const headingId = (text, used) => {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/gu, '-');
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
};

for (const { slug, title, source } of manuals) {
  const markdown = readFileSync(root(source), 'utf8');
  const used = new Map();
  const md = new Marked({ gfm: true, async: false });
  md.use({
    walkTokens(token) {
      if (token.type !== 'link') return;
      const [path, fragment] = token.href.split('#', 2);
      const target = manualLinks.get(path);
      if (target) token.href = fragment === undefined ? target : `${target}#${fragment}`;
    },
    renderer: {
      // 目次などのページ内リンクが効くよう、見出しに ID を付ける
      heading({ tokens, depth, text }) {
        const id = headingId(text, used);
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
    },
  });
  const content = md.parse(markdown);
  writeFileSync(
    `${manualSite}/${slug}.html`,
    `${pageStart(title)}
    <main class="shell">
      <article class="parchment">
        <div class="page manual-content">${content}</div>
      </article>
    </main>
  </body>
</html>
`,
  );
}

writeFileSync(
  `${manualSite}/index.html`,
  `${pageStart('マニュアル')}
    <main class="shell manual-index">
      <h1>マニュアル</h1>
      <ul>
        <li><a href="./player.html">プレイヤーの遊び方</a></li>
        <li><a href="./playground.html">Playground入門</a></li>
        <li><a href="./ai-authoring.html">AIとシナリオを作ろう</a></li>
      </ul>
    </main>
  </body>
</html>
`,
);

const scenarioIndex = JSON.parse(readFileSync(`${site}/scenarios/index.json`, 'utf8'));
if (!Array.isArray(scenarioIndex)) {
  throw new Error('scenarios/index.json は配列である必要があります');
}
const publicScenarios = scenarioIndex.filter((entry) => entry.listed && !entry.unpublished);
const scenarioRoot = resolve(site, 'scenarios');
const scenarioStylesheetLinks = [
  ...playerStyles.map((file) => `<link rel="stylesheet" href="../../_app/${file}" />`),
  '<link rel="stylesheet" href="../../manual/manual.css" />',
].join('\n    ');
for (const entry of publicScenarios) {
  if (
    typeof entry.id !== 'string' ||
    entry.id.length === 0 ||
    entry.id === '.' ||
    entry.id === '..' ||
    entry.id.includes('/') ||
    entry.id.includes('\\')
  ) {
    throw new Error(`シナリオ ID が不正です: ${entry.id}`);
  }
  const scenarioDir = resolve(scenarioRoot, entry.id);
  if (!scenarioDir.startsWith(`${scenarioRoot}${sep}`)) {
    throw new Error(`シナリオの出力先が不正です: ${entry.id}`);
  }
  if (!existsSync(`${scenarioDir}/scenario.json`)) {
    throw new Error(`公開シナリオの JSON がありません: ${entry.id}`);
  }
  const pagePath = `${scenarioDir}/index.html`;
  if (existsSync(pagePath)) {
    throw new Error(`紹介ページの出力先が既にあります: ${entry.id}`);
  }
  const scenarioUrl = `${siteBaseUrl}scenarios/${encodeURIComponent(entry.id)}/`;
  const description = [...(entry.comment ?? entry.title)].slice(0, 160).join('');
  const imagePath = `${scenarioDir}/capture/intro.png`;
  const image = existsSync(imagePath)
    ? `<img src="${scenarioUrl}capture/intro.png" alt="${escapeHtml(entry.title)}">`
    : '';
  const prologue = entry.prologue
    ? renderPrologue(entry.prologue)
    : entry.comment
      ? `<p>${escapeHtml(entry.comment)}</p>`
      : '';
  const series = entry.series ? `<p class="eyebrow">${escapeHtml(entry.series)}</p>` : '';
  const author = entry.author ? `<p class="by">${escapeHtml(entry.author)} 作</p>` : '';
  writeFileSync(
    pagePath,
    `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${scenarioUrl}" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${escapeHtml(entry.title)} | SORCERIAN NText" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    ${image ? `<meta property="og:image" content="${scenarioUrl}capture/intro.png" />` : ''}
    <title>${escapeHtml(entry.title)} | SORCERIAN NText</title>
    ${scenarioStylesheetLinks}
  </head>
  <body class="manual-page scenario-intro">
    <header class="topbar">
      <nav class="topbar-in">
        <a class="brand" href="${siteBaseUrl}">SORCERIAN NText</a>
        <a href="${siteBaseUrl}">書庫へ戻る</a>
      </nav>
    </header>
    <main class="shell">
      <article class="parchment">
        <div class="page manual-content">
          ${series}
          <h1>${escapeHtml(entry.title)}</h1>
          ${author}
          <div class="prose">${image}${prologue}</div>
          <p><a class="btn" href="${siteBaseUrl}#/create/${encodeURIComponent(entry.id)}">このシナリオを遊ぶ</a></p>
        </div>
      </article>
    </main>
  </body>
</html>
`,
  );
}

const sitemapUrls = [
  siteBaseUrl,
  `${siteBaseUrl}playground/`,
  `${siteBaseUrl}manual/`,
  ...manuals.map(({ slug }) => `${siteBaseUrl}manual/${slug}.html`),
  `${siteBaseUrl}prototype/design/index.html`,
  ...publicScenarios.map(({ id }) => `${siteBaseUrl}scenarios/${encodeURIComponent(id)}/`),
];
writeFileSync(
  `${site}/sitemap.xml`,
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapUrls.map((url) => `  <url><loc>${url}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n'),
);
console.log(
  `site/ を作りました（プレイヤー、シナリオ紹介ページ、playground/、prototype/、schema/、manual/、sitemap.xml）`,
);
