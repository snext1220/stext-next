# stext-next 向け Copilot 指示

ソーサリアンText（jQuery 製のゲームブックエンジン）を次世代化するプロジェクトです。決定事項と経緯は [docs/project-notes.md](../docs/project-notes.md)、開発手順は [docs/development.md](../docs/development.md) にまとめています。

- 表示は **React**、ロジックは **ESM／Universal JS**（ブラウザでも Node でも動く）で作る。
- シナリオの正式な形式は **JSON（stext/2）**。旧形式の XML は変換して取り込むだけにする。
- 旧リポジトリ [snext1220/stext](https://github.com/snext1220/stext) は参照用。手元では `../stext` に clone して使う。

## 作業の進め方

- 対応が難しいもの・工数が大きいものは、**着手する前に報告する**。
- 個別改善では、詳細調査や編集に入る前に変更規模と影響を見立て、仕様書の要否をユーザーに確認する。影響範囲が小さく意図が明確な変更は、確認のうえ仕様書を省略できる。広範囲または互換性・データ形式・運用などに影響する変更は、`docs/spec/` に仕様をまとめて承認を得てから実装する。詳細は [個別改善の仕様先行スキル](./skills/individual-improvement/SKILL.md) を参照する。
- 機能のまとまり（フェーズ）ごとに PR を作る。PR テンプレートがあれば、その見出しに合わせる。
- コミット・PR・コードのコメントに **AI のモデル名を書かない**。
- 文書は**日本語**で、分かりやすい言葉で書く。README のコマンドは1コマンド1ブロックにする。
- 決定事項や構成が変わったら、`docs/` の関係する文書（特に `project-notes.md`、`development.md`）も更新する。

## GitHub Issue 対応方針

- Issue は「質問」「不具合報告」「機能改善の提案」「その他」に分類してから調査する。複数の論点がある場合は分けて扱う。この分類自体を、実装や Issue の状態変更の許可とはみなさない。
- 回答は日本語で作成し、プロジェクトの仕様・文書を優先して、ソースコードの実際の挙動と照合する。可能な限り根拠となるリポジトリ内のファイルと該当箇所、または関連 URL を示す。
- 確認できない仕様や原因を断定せず、未実装の機能を実装済みと説明しない。既存の Issue や文書で確認できた既知の問題と新たな報告を区別し、確認できない場合は未確認とする。不足情報が結論に影響する場合は、推測で補わず確認事項を示す。
- 脆弱性、認証・権限の不備、機密情報の漏えいなどセキュリティ上の問題が疑われる Issue は、公開向け回答案を自動作成せず、詳細の転載や再現検証を避けて管理者に報告する。
- Issue 対応は原則として調査と回答案の作成までとする。コード変更や Issue のクローズ、コメント投稿など GitHub 上の状態変更は行わない。回答案は管理者の確認・承認後に投稿する。
- 詳細な調査・回答手順は [GitHub Issue 回答案作成スキル](./skills/issue-answer/SKILL.md) に従う。

## 構成

npm workspaces のモノレポ（`packages/*`、`apps/*`）。Node 22 以上。

| パス               | パッケージ          | 動作環境  | 役割                                                                                                             |
| ------------------ | ------------------- | --------- | ---------------------------------------------------------------------------------------------------------------- |
| `packages/schema`  | `@stext/schema`     | Universal | stext/2・書庫一覧の zod スキーマ・型・条件パーサ、`validateScenario`、`checkScenario`                            |
| `packages/core`    | `@stext/core`       | Universal | ゲームエンジン `createEngine`、旧エンジン互換の GameState / GlobalState                                          |
| `packages/convert` | `@stext/convert`    | Universal | 旧形式（scenario.xml / 旧 Playground JSON）からの変換                                                            |
| `packages/cli`     | `@stext/cli`        | Node      | `stext` コマンド（convert、convert-all、validate、play）                                                         |
| `packages/ui`      | `@stext/ui`         | Browser   | React コンポーネントと `styles.css`（デザイントークン）                                                          |
| `apps/player`      | `@stext/player`     | Browser   | プレイヤー（Vite + React）                                                                                       |
| `apps/playground`  | `@stext/playground` | Browser   | シナリオの編集環境（Vite + React + React Flow、dagre）                                                           |
| `prototype/`       | —                   | —         | デザインプロトタイプ「夜の書見台」                                                                               |
| `scenarios/`       | —                   | —         | 変換済みの旧シナリオと、stext/2 で直接作成したシナリオ。`scenarios/<id>/` に `scenario.json`・`capture/`・`bgm/` |
| `assets/`          | —                   | —         | 全シナリオ共通の画像・BGM・効果音（`assets/common/`）、旧サイトの画像（`assets/site/`）                          |
| `schema/`          | —                   | —         | JSON Schema（生成物）                                                                                            |

- **依存の向き**：`schema` ← `core` / `convert` ← `cli`、`ui` ← `player` / `playground`。**逆向きの依存は作らない。**
- シナリオ固有の画像・BGM は `scenarios/<id>/capture/`・`bgm/` に置き、`assets/` には共通の素材だけを置く。
- 素材の配信元は環境変数 `VITE_ASSET_BASE`（共通素材）と `VITE_SCENARIO_BASE`（シナリオ）で切り替える。

## コードの決まり

### Universal パッケージ（schema / core / convert）

- `window`、`document`、`localStorage`、`navigator`、`location`、`process` などの環境固有のグローバル変数を使わない。
- `node:*` のモジュールを import しない。
- 乱数・保存先・素材パス・XML パーサなど環境に依存するものは、引数で受け取る。
- これらは ESLint でエラーになる。

### 共通

- ESM（`"type": "module"`）。パッケージ内の相対 import には **`.js` 拡張子を付ける**（例：`import { run } from './index.js'`）。
- TypeScript 6。`tsc -b` でプロジェクト参照を使う。アプリはそれぞれ `tsc -p apps/<app>/tsconfig.json` で検査する（noEmit）。
- テストは対象ファイルの隣に `*.test.ts(x)` で置く（Vitest 5）。DOM が要るテストはファイル先頭に `// @vitest-environment jsdom` を書く。
- `workspace-aliases.ts` で `@stext/<name>` を `packages/<name>/src/index.ts` に向けている。新しいパッケージを足したら、ルートの `tsconfig.json` の `references` と `workspace-aliases.ts` に追加する。
- Vite 8 のビルド設定は `assetsDir: '_app'`、`base: './'`。
- ESLint 10（flat config）。react-hooks ルールの対象は `packages/ui/**`、`apps/player/**`、`apps/playground/**`。新しい React アプリを足したらここに追加する。
- Prettier の対象外：README、docs、prototype、scenarios、schema、assets、site。
- Playground の編集操作（`apps/playground/src/model.ts`）は、元のシナリオを書き換えず、新しいシナリオを返す。

### シナリオ形式 stext/2

詳細は [docs/scenario-format.md](../docs/scenario-format.md) を参照。

- 選択肢はシーン内の `choices[]` に持つ。Playground のフロー図は `choices` から導く。
  - `to` は配列。要素が複数ならランダム分岐。
  - `kind: 'jump'` は番号入力（`allow`）、`kind: 'answer'` は文字入力（`answer` / `to` / `else`）。
- 条件 `if` は **AST が正式な内部形式**。文字列の記法も受け付ける。
- シーン `90000` は「戻る」。
- エディター用の情報は `editor`（x、y、color）、共通フッターのシーンは `meta.footerScene` に持つ。
- 旧エンジンとの互換性を保つ（localStorage のキーはシナリオ ID と `sorcerian_text`）。

### シナリオの改善

- `scenarios/` の既存シナリオは旧形式からの変換作品も含めて JSON が原本。旧データは参照用とし、既存作品の更新のために再変換して上書きしない。
- 元の物語や人物像を尊重し、会話・フラグ・所持品・選択の結果が後の進行に自然につながるようにする。既存ルートと変更後のプレイの途中保存・再開も確認する。
- 公開・未公開を問わず、変更前の旧セーブの互換性は原則として考慮しない。互換性維持の依頼がある場合はそれに従い、確認された影響は報告する。保存データを自動削除・書き換えしない。
- 本文はプレイヤーに見える表示名を使い、自動で適用される効果は結果として記述する。戦闘欄の判定は自動適用ではなく操作が必要なため、必要な操作・回数・順序を残す。
- 物語本文・選択肢・見出しは、その時点の観察・経験や人物から得た情報に基づける。仕様上の救済回数、安全性、未体験の報酬・結末を先読みして断定しない。既知の規則・約束や必要な操作指示・数値ルールは残す。
- バッドエンドの危険予告は作品の意図に応じて判断し、予告しない危険も許容する。予告する場合は観察できる危険や既知の警告を示し、結末や救済の有無を先に断定しない。極力それぞれに実績を付け、数値調整は複数の能力値やダイスで実際の損耗・失敗率を検証する。
- シナリオ制作・改善の[共通方針](../scenario-authoring-kit/shared/common.md)と、各スキルから参照する共通手順を確認する。
- 新規シナリオや、物語の核から作り直す改稿では、本文や設定を作る前に、あらすじ、真相、人物、場面ごとの詳細ストーリー、台詞案、結末を物語構成案として `docs/scenarios/` にまとめ、承認を得る。手順は [scenario-story スキル](./skills/scenario-story/SKILL.md) を参照する。
- シナリオの分析・改善手順は [scenario-improvement スキル](./skills/scenario-improvement/SKILL.md) を参照する。
- 書庫一覧への新規登録は [scenario-index-entry スキル](./skills/scenario-index-entry/SKILL.md) を参照する。

### シナリオ制作スキルの管理

- シナリオ・イラスト制作用のスキルを追加するときは、リポジトリ本体と `scenario-authoring-kit` の双方に反映する。管理系スキルは配布対象に含めない。
- 双方で共通して参照する資料は `scenario-authoring-kit/shared/` を原本とし、情報を二重化せず、それぞれから参照する。キットにはビルド時に同梱する。
- シナリオ・イラストの制作依頼で受けた指示のうち、他の作品にも使える汎用的なものは、ユーザーに確認し、承認を得たうえで積極的に関連スキルへ反映する。

## 生成物

次の生成物は手で編集せず、コマンドで作り直す。`scenarios/` のシナリオ JSON は生成物ではない。

| 生成物                                              | 更新方法                                       | いつ                                                                                 |
| --------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| `schema/scenario.v2.json`                           | `npm run build` のあとに `npm run schema`      | `packages/schema/src/scenario.ts` を変えたとき（古いままだとテストが失敗する）       |
| `schema/scenario-index.v1.json`                     | `npm run build` のあとに `npm run schema`      | `packages/schema/src/scenario-index.ts` を変えたとき（古いままだとテストが失敗する） |
| `assets/common/`、`scenarios/<id>/capture/`・`bgm/` | `node scripts/import-legacy-assets.mjs`        | 旧リポジトリの素材を取り込み直すとき（`../stext` が必要）                            |
| `assets/site/`                                      | `node scripts/import-site-images.mjs`          | 旧サイトの画像（案内・投稿・フッターで使う）を取り込み直すとき                       |
| `apps/playground/public/templates/`                 | `node scripts/import-playground-templates.mjs` | 旧 Playground のテンプレートを取り込み直すとき                                       |

## 確認のコマンド

CI（`.github/workflows/ci.yml`）と同じ順で確認する。

```bash
npm run format:check
```

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run build
```

- ブラウザでの確認（`scripts/difftest.mjs`、`scripts/e2e-player.mjs`、`scripts/e2e-playground.mjs`）には Chromium と playwright が必要で、CI では動かさない。playwright がグローバルにしかないときは `PLAYWRIGHT_PATH` を指定する。
- 自動ブラウザー確認では、再生を伴う画面を開く前に対象ブラウザーの音声出力をミュートする。Playwright の Chromium は `--mute-audio` を指定し、ほかの操作ツールでは対象タブをミュートする。ミュートできない場合は音声が流れる操作を避け、ユーザーに相談する。音の実聴が必要な確認は別途ユーザーに確認する。アプリの音声機能や共有設定は変更しない。
- `npm i -w <workspace>` で依存が追加されないときは、先に `npm install` を実行する。
- GitHub Pages への公開は `.github/workflows/pages.yml`（test → build → `scripts/build-site.mjs`）が行う。

## 作らないと決めたもの

Playground では、独自投稿受け口、シーン ID のシャッフル、範囲を絞った表示、旧 PgEditor（jsTree）は作らない。作品提出はZIPを利用者がギガファイル便にアップロードし、投稿情報とURLをオレンジフォームへ通常のPOSTで送り、別タブで確認・最終送信する。管理者通知と投稿者への確認メールはオレンジフォーム側で設定する。
