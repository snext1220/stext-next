# stext-next プロジェクトノート（決定事項・開発ルール・進捗）

2026-11-26 時点の、これまでの作業で決まったことと進み具合のまとめです。移行当初の計画・経緯は [migration-plan.md](migration-plan.md)、現在の開発手順は [development.md](development.md) を見てください。

追加の改定計画：[BGM設定の改定計画](spec/bgm-revision-plan.md)（2026-11-10、未実装。従来モードのエンディングは現状維持）。

---

## 1. プロジェクトの概要

- **目的**：ソーサリアンText（jQuery 製のゲームブックエンジン）を次世代化する。
  - 表示は **React**、ロジックは **ESM／Universal JS**（ブラウザでも Node でも動く）に作り直す。
  - シナリオの正式な形式を **JSON（stext/2）** にする。XML は変換して取り込むだけにする。
  - UI は刷新するが、ファンタジーの雰囲気は残す。
- **リポジトリ**
  - 旧：[snext1220/stext](https://github.com/snext1220/stext)（参照元。手元では `../stext` に clone して使う）
  - 新：[snext1220/stext-next](https://github.com/snext1220/stext-next)（実際の開発先）
- **公開 URL（GitHub Pages）**
  - プレイヤー：https://snext1220.github.io/stext-next/
  - Playground：https://snext1220.github.io/stext-next/playground/
  - サイトマップ：https://snext1220.github.io/stext-next/sitemap.xml
  - シナリオ紹介ページ：`https://snext1220.github.io/stext-next/scenarios/<id>/`
  - 制作工房：https://snext1220.github.io/stext-next/post/
  - ソーサリアン NText とは：https://snext1220.github.io/stext-next/about/
  - 歴史展示室：https://snext1220.github.io/stext-next/links/
  - ドキュメント一覧：https://snext1220.github.io/stext-next/manual/
  - プレイヤーのマニュアル：https://snext1220.github.io/stext-next/manual/player.html
  - Playgroundのマニュアル：https://snext1220.github.io/stext-next/manual/playground.html
  - AI制作のマニュアル：https://snext1220.github.io/stext-next/manual/ai-authoring.html
  - デザインプロトタイプ：https://snext1220.github.io/stext-next/prototype/design/index.html
  - JSON Schema：https://snext1220.github.io/stext-next/schema/scenario.v2.json
  - 書庫一覧 JSON Schema：https://snext1220.github.io/stext-next/schema/scenario-index.v1.json

---

## 2. 決定事項（時系列）

| # | 決定 |
|---|---|
| 1 | まず移行計画とデザインプロトタイプを作る（この段階ではロジックの開発を始めない） |
| 2 | 新しいリポジトリ `stext-next` で開発する |
| 3 | 条件式は**条件 AST を正式な内部形式とし、文字列の記法も受け付ける** |
| 4 | デザインの方向性は「夜の書見台」。五芒星は古びた形に、羊皮紙ウィンドウには端の欠け・右下のめくれ・汚れを加える |
| 5 | 選択肢は**シーン内の `choices[]`** に持たせる。Playground のフロー図は `choices` から導く |
| 6 | 各フェーズは PR を作ってから次へ進む。Phase 2 と Phase 4 は別ブランチで重ねて進めた |
| 7 | 画像・BGM・効果音は**新リポジトリ（`assets/`）に移す**。ゲームの実行方法を README に書く |
| 8 | プレイヤーはこのリポジトリの **GitHub Pages で公開する** |
| 9 | 旧エンジンの残りの機能（ステータス編集、撃破チェック、バックアップ／リストア、ランク・ボーナス一覧、ツイートボタン、`${effect}`、アイテムの使用）を実装する |
| 10 | Playground（Phase 6）を作る。独自投稿受け口、シーン ID のシャッフル、範囲を絞った表示、旧 PgEditor（jsTree）は作らない |
| 11 | シナリオに関係する画像・BGM は、シナリオごとのフォルダー（`scenarios/<id>/capture/`・`bgm/`）にまとめる。`assets/` には共通の素材だけを置く |
| 12 | 旧サイトのページをプレイヤーに移す。「音楽室」「案内」（SText とは・ソーサリアンとは・スタッフ・ギャラリー・関連リンク）「投稿」（作り方・手順・zip の中身・募集企画・制作者向けの素材）の3画面と、全画面のフッターの CONTACT にまとめる。文章は今の仕組みに合わせて書き直す。旧サイトの画像は `assets/site/` に取り込む。投稿先は今と同じ GitHub Discussions（snext1220/stext#299） |
| 13 | Playgroundの提出は作品と登録素材をZIPにして利用者がギガファイル便へアップロードし、［作品を提出］から投稿情報とURLをオレンジフォームへ通常のPOSTで送る。別タブで確認・最終送信し、管理者通知と投稿者への確認メールはオレンジフォーム側で設定する。GitHub Discussionsはダイアログ下部の代替案内のみ。ZIP本体は送らず、ダウンロードキー以外の入力をプロジェクトごとにCookieへ30日間保存し、個別に削除できる。受付と公開を分ける。2026年11月6日の復旧に伴いPHP受け口は削除。配備済みの `submit.php` と旧 `upload.php` はサーバー側でも停止する |
| 14 | プレイヤーのメニューを「書庫」「道具箱」（記録・変換所・音楽室・制作者向けの素材）「案内所」（ソーサリアン Text とは・投稿・募集中の企画・関連リンク・画廊・作り手たち）にまとめる。道具箱・案内所は押すと開くサブメニュー。長かった案内・投稿は項目ごとの画面に分ける（ソーサリアンとはは「ソーサリアン Text とは」の後半、投稿は作り方・手順・zip の中身の3節を1画面に）。メニューと画面の見出しのカタカナは和語にする（ギャラリー→画廊、スタッフ→作り手たち）。英語の小見出し（About など）は飾りなので残す。以前の章の URL は移った先へ転送する |
| 15 | プレイヤーは旧互換の自動保存とは別にシナリオごとに５個の手動スロットを持つ。プレイ画面と書庫からロードでき、ロードは自動保存を置き換えるが共通の実績・ボーナスは戻さない。戦闘状態と「戻る」の履歴はロード時に初期化する。新しいバックアップ形式は自動保存と手動スロットを含み、旧形式も読み込む |
| 16 | Playgroundの［素材を追加］では同じ種類のファイルを複数選択できる。登録先と元のファイル名が参照パスに完全一致すれば参照素材に紐づけ、それ以外は未参照素材として登録する。名前の推測・補正やシナリオ設定の書き換えはしない。既存素材は差し替えを確認し、キャンセルや個別の失敗があっても残りを続け、結果を表示する |
| 17 | 管理者向けに、Playgroundの［エクスポート…］内から既存のローカルシナリオJSONへ明示的に反映できるようにする。対応環境で［作品…］からID付きstext/2 JSONを読み込んだ場合は、そのファイルへ自動で連携する。旧形式・ID未設定・非対応環境は読み込みのみ。File System Access APIを使い、ID不一致・外部変更時は上書きを止める。連携はタブ内の作品ごとに保持し、再読み込み後は選び直す。自動保存・素材の同期・Git操作・公開更新とは分ける（[個別仕様](spec/playground-local-file-sync.md)） |
| 18 | プレイヤーとPlayground試遊の戦闘欄は、手動の撃破チェックで敵の詳細を折りたたみ、チェック解除で戻す。チェックしたまま詳細を開いて戦利品を取得でき、未取得表示は折りたたみ中も残す。出目・振り直し・倍率の操作帯は敵一覧の範囲内だけ追従させる。HPゼロ時の自動折りたたみや戦闘途中状態の保存は行わない（[個別仕様](spec/battle-panel-usability.md)） |
| 19 | Playgroundの機能設定はプロジェクトに紐付けず、共通の型付きlocalStorage設定としてまとめる。自動検査のオン／オフと編集パネル幅を保存し、初回起動時は自動検査をオンにする。 |
| 20 | シナリオ制作者向け AI プロジェクトを別フォルダーに展開する ZIP として提供する。1プロジェクト1作品とし、Copilot／Claude Code の制作・挿絵・確認手順を共通資料から参照する。参考作品や素材は配布物に含めず、権利・利用条件は別途確認する（[個別仕様](spec/scenario-authoring-ai-project.md)）。 |
| 21 | シナリオ制作者向けキットにはリポジトリ管理系を除く制作スキルを含める。対象は新規制作、既存作品の改善、謎解き、挿絵候補、挿絵作成、v1移行、完成前確認、試遊・ルート検証、音声演出、戦闘バランス検証、投稿前チェックとする。セーブ互換性は原則として維持せず、旧セーブへ自動削除・書き換えを行わない。現行の JSON を原本とし、旧 XML の再変換で上書きしない。 |
| 22 | シナリオ制作の共通手順は `scenario-authoring-kit/shared/` を原本とし、本体のスキルと配布キットの双方から参照する。ZIP作成時に共通手順を同梱し、環境固有の操作は各入口に残す。危険の予告は作品の意図に応じて判断し、予告しない危険も許容する。 |

---

## 3. 開発ルール

### 作業の進め方

- 対応が難しいもの・工数が大きいものは、**着手前に報告**する。
- 機能のまとまり（フェーズ）ごとに PR を作る。
- PR テンプレート（`.github/pull_request_template.md` など）があれば、見出しに合わせる（いまはない）。
- コミット・PR・コードのコメントには、AI のモデル名を書かない。

### コード・ツール

- **構成**：npm workspaces のモノレポ（`packages/*`、`apps/*`）。Node 22 以上。
- **TypeScript 6**：`tsc -b` でプロジェクト参照を使う。アプリはそれぞれ `tsc -p apps/<app>/tsconfig.json` で検査する（noEmit）。
- **ビルドとテスト**：
  - Vite 8。ビルドの出力先は `assetsDir: '_app'`、`base: './'`。
  - Vitest 5。DOM が要るテストは `// @vitest-environment jsdom`。
- **ESLint 10**（flat config）：
  - Universal パッケージ（schema / core / convert）では、DOM のグローバル、`process`、`node:*` を禁止。
  - react-hooks ルールの対象は `packages/ui/**`、`apps/player/**`、`apps/playground/**`。
  - ブラウザで動かす確認スクリプト（`scripts/difftest.mjs`、`scripts/e2e-player.mjs`、`scripts/e2e-playground.mjs`）は、ブラウザのグローバルを使ってよい。
- **Prettier**：README、docs、prototype、scenarios、schema、assets、site は整形の対象外。
- **パッケージの参照**：`workspace-aliases.ts` で `@stext/<name>` を `packages/<name>/src/index.ts` に向ける（`@stext/ui/styles.css` も同様）。
- **依存の向き**：`schema` ← `core` / `convert` ← `cli`、`ui` ← `player` / `playground`。逆向きは作らない。
- **CI**（`.github/workflows/ci.yml`）：format:check → lint → typecheck → test → build。
- **Pages**（`.github/workflows/pages.yml`）：test → build → `scripts/build-site.mjs` → 公開。
- **文書**：日本語。分かりやすい言葉で書く。README のコマンドは1コマンド1ブロック。

---

## 4. アーキテクチャ

| パス | パッケージ | 動作環境 | 役割 |
|---|---|---|---|
| `packages/schema` | `@stext/schema` | Universal | stext/2・書庫一覧の zod スキーマ・型・条件パーサ、`validateScenario`、`checkScenario`、`SCENARIO_FORMAT` |
| `packages/core` | `@stext/core` | Universal | ゲームエンジン `createEngine`（start、newCharacter、begin、view、choose、enterScene、castMagic、useItem、setParam、sceneText、effectContext、paramValue）。旧エンジンと互換の GameState / GlobalState（localStorage のキーはシナリオ ID と `sorcerian_text`）、playerRank |
| `packages/convert` | `@stext/convert` | Universal | `convertScenarioXml`、`convertPlaygroundJson`（旧 Playground の `edges` 形式） |
| `packages/cli` | `@stext/cli` | Node | `stext` コマンド（convert-all、play など） |
| `packages/ui` | `@stext/ui` | Browser | Parchment、SceneText（marked、旧記法の前処理、DOMPurify、html-react-parser）、ChoiceList、HeroPanel、MagicPanel、ItemsPanel、RecordPanel、StatusEditor、EnemyCard、Effect、Toasts、`styles.css`（デザイントークン） |
| `apps/player` | `@stext/player` | Browser | プレイヤー（書庫、キャラ作成、冒険、戦闘、魔法。メニューは「案内所」（ソーサリアンTextとは？・冒険の記録・音楽室・資料室［画廊・作り手たち・関連リンク］）と「制作工房」（投稿ページへのリンク）。素材・募集中の企画・記録の変換所は投稿ページから案内。案内所・制作工房はプレイ画面以外、音切替はプレイ画面のみ、書庫・昼／夜は全画面で表示。フッターに CONTACT） |
| `apps/playground` | `@stext/playground` | Browser | シナリオの編集環境（React Flow、dagre） |
| `prototype/` | — | — | デザインプロトタイプ |
| `scenarios/` | — | — | シナリオの原本。旧形式からの変換作品を含め `scenario.json` が原本。作品ごとに挿絵（`capture/`）・BGM（`bgm/`）をまとめる。`REPORT.md` は過去の変換レポート、`index.json` は書庫の一覧 |
| `assets/` | — | — | どのシナリオでも使う共通の画像・BGM・効果音（`assets/common/`）と、旧サイトの画像（`assets/site/`。案内所の画面・フッターで使う） |
| `schema/` | — | — | JSON Schema（生成物） |

### シナリオ形式 stext/2 の要点

- 選択肢はシーン内の `choices[]` に持つ。
  - `to` は配列で、要素が複数ならランダム分岐。
  - `kind: 'jump'` は番号入力（`allow`）。
  - `kind: 'answer'` は文字入力（`answer` / `to` / `else`）。
- 条件 `if` は AST が正式な形。文字列の記法も受け付ける。
- `90000` は「戻る」。
- エディター用の情報は `editor`（x、y、color）に持つ。
- 共通フッターのシーンは `meta.footerScene`。

### 環境変数

| 名前 | 内容 |
|---|---|
| `VITE_ASSET_BASE` | 共通の画像・BGM・効果音の配信元 |
| `VITE_SCENARIO_BASE` | シナリオの配信元（`scenario.json`、挿絵、BGM） |
| `VITE_PLAYGROUND_URL` | プレイヤーの投稿の画面から開く Playground（既定はプレイヤーの隣の `playground/`） |

---

## 5. フェーズごとの進捗

| フェーズ | 内容 | 状態 |
|---|---|---|
| 計画・プロトタイプ | 移行計画書とデザインプロトタイプ「夜の書見台」 | 完了 |
| Phase 1 | モノレポ、ツール類、CI | 完了 |
| Phase 2 | スキーマ、変換器（XML → JSON） | 完了 |
| Phase 3 | エンジンと、旧エンジンとの差分テスト（43シナリオ、7,115手で一致） | 完了 |
| Phase 4 | プレイヤー β。素材を `assets/` に移設 | 完了 |
| Phase 5（公開） | GitHub Pages で公開 | 完了（初回だけ、Settings → Pages の Source を「GitHub Actions」にする必要がある） |
| Phase 5（残りの機能） | 旧エンジンの残りの機能とアイテムの使用 | 完了 |
| Phase 6（Playground） | 次の節を参照 | 実装済み（[snext1220/stext-next#9](https://github.com/snext1220/stext-next/pull/9)） |
| 旧サイトのページ | 音楽室・案内所の各画面・制作者向けの素材・CONTACT（次の次の節を参照） | 実装済み |

### Phase 6：Playground の中身

- **試遊の音声**：BGMは試遊開始時に自動再生し、同じ曲は継続する。効果音はシーンに入るたびに1回再生する。［音声を再生］で両方のオン／オフを切り替え、設定はタブ切替後もメモリー内で保持する。Playground内の試遊タブを離れると両方停止し、戻るとオンの場合は現在のBGMを先頭から再生する。効果音はタブ復帰やオン操作だけでは再生しない。ブラウザーの別タブへの移動では停止しない。自動再生制限時は案内し、試遊内の次のクリック・キー操作で再試行する。シーンを離れた効果音の再試行は取り消す。

- **主なファイル**（`apps/playground/src/`）
  - `model.ts`：編集操作。どれも元を書き換えず、新しいシナリオを返す。
    - シーン：emptyScenario、nextSceneId、addScene、deleteScene、renameScene、updateScene
    - 選択肢：addChoice、updateChoice、removeChoice、moveChoice
    - その他：setPosition、setList、toGraph
  - `layout.ts`：dagre で左から右へ並べる。
  - `store.ts`：
    - 元に戻す／やり直す（100件まで。同じキーの変更は1秒以内ならまとめる）
    - IndexedDBへの自動保存と作品管理。旧マイストレージの名前付き保存機能は廃止
    - 未完成の作品は `validateScenarioDraft` で構造・型を確認して復元し、問題は［検査］で修正する。旧編集で省略された文字列は空欄に戻す。作品UUID・登録素材は維持し、構造が読み込めない作品も自動削除せず一覧にエラーを表示する。正式な形式の検証とJSON Schemaは維持し、形式エラーがある間は試遊を止める
  - `FlowView.tsx`、`SceneEditor.tsx`、`Definitions.tsx`、`checks.ts`、`Problems.tsx`、`TestPlay.tsx`、`App.tsx`、`fields.tsx`、`playground.css`
    - 試遊の進行状態（キャラクター・フラグ・アイテム・BGMなど）は作品ID付きで `App` に保持し、タブ切替後もシーン効果を再適用せず続行する。作品切替・再読み込みで破棄し、保存データには書き込まない。開始設定とは区別し、開始・移動・やり直し後に現在値を自動反映する。手入力やクリアした設定は次の開始に使用する。開始BGMは作品内で指定された曲と登録素材から選ぶ。任意シーンへの状態維持移動では移動先の効果・BGM指定を適用し、履歴のないシーンのBGMは推定しない。［直前のシーンからやり直す］はエンディング後にも使え、移動前の状態を効果の再実行なしで1回だけ復元する。
  - `help/`：ダイナミックヘルプ。`reference.md`（旧 `reference.xml` を移した内容と移行メモ）、`help.ts`（読み込み・検索）、`HelpPanel.tsx`（表示。`main.tsx` の `HelpProvider` が状態を持つ）
  - `archive.ts`：作品スナップショットと登録素材からZIPを作る。ID・パスを検査し、未登録の参照素材を見つける
  - `post.ts`、`postDraft.ts`、`PostDialog.tsx`：提出用ZIPの作成、作品情報表示、オレンジフォームへの通常のフォームPOST。発行HTMLの項目名・hidden値・honeypotを使い、別タブで確認・最終送信する。外部scriptは読み込まず、著作権表示は残す。キー以外の入力はプロジェクトごとのCookieに30日間保存し、復元・削除できる。保存失敗は警告する。GitHubは補足リンクのみで公開用コピーは廃止。別タブの受付・メール配送結果はPlayground側では確認できないため成功とは表示しない。独自PHP受け口と旧 `upload.php` への送信コードは削除済み
- **テンプレート**：`scripts/import-playground-templates.mjs` で、旧 Playground の7本を `apps/playground/public/templates/` に変換する。
- **フロー図の表示**
  - 上部のシーン選択ボックスはグループ別に表示する。グループは最初のシーンID順、各グループ内はシーンID順（数字は数値順）。未所属は末尾にまとめる。選ぶとシーン編集とフロー図の表示位置を切り替えるが、フロー図は絞り込まない。
  - シナリオを開くと、フロー図に全体が収まるように作り直す。
  - 大きなシナリオは、最初のシーンの近くに合わせて表示する。
  - Safari（macOS・iOS）はユーザーエージェントから自動判定し、画面外の描画を省いて接続線のアニメーションを停止する。他のブラウザは従来の全体描画とランダム分岐のアニメーションを使う。手動設定は設けない。
  - 拡大は最大 1 倍まで。
  - スマホ幅ではミニマップを出さない。
- **確認**：`scripts/e2e-playground.mjs` の27項目（投稿は送り先への通信を差し替えて確かめる）が、開発サーバーとビルド結果の両方ですべて成功。単体テストは全体で108件成功。
- **作らなかったもの**：シーン ID のシャッフル、範囲を絞った表示、旧 PgEditor（jsTree）。本文の入力欄は textarea のまま（Monaco や CodeMirror は入れていない）。

### 旧サイトのページ（音楽室・案内所・制作者向けの素材・CONTACT）

旧サイト（https://www.web-deli.com/sorcerian/text/）にあって、プレイヤーになかったページを移した。

| 画面 | 旧サイトのページ | 内容 |
|---|---|---|
| 音楽室（`#/music`） | For Player「BGMを聴きたい」 | 共通 BGM 24曲（`assets/common/bgm/`）を用途ごとに並べて再生する。曲ごとに使っている書庫のシナリオ（`index.json` の `bgm`）を出す。効果音6種、SoundCloud のサウンドトラックへのリンク |
| ソーサリアン Text とは（`#/about`、`#/about/sorcerian`） | 概要 | SORCERIAN Text とは（eGBP）、ソーサリアンとは |
| 投稿（`#/post/<章>`） | 作品投稿 | Playground での作り方、投稿の手順（GitHub Discussions に返信）、zip の中身（stext/2 の構成） |
| 募集中の企画（`#/recruit`） | 募集企画 | 募集企画5つ（ドラゴンモードは募集終了） |
| 関連リンク（`#/links`）・画廊（`#/gallery`）・作り手たち（`#/staff`） | 資料 | 寄せられた反応や紹介、イラスト、スタッフ |
| 制作者向けの素材（`#/materials`） | For Creator | BGM 素材・キャラ画像素材集（`assets/common/face/` の24点）・書き方の資料 |
| フッター | CONTACT | X、公式マニュアル、質問・要望箱、GitHub、シナリオへの感想（`#/library/quest` でアンケートのあるシナリオだけの書庫を開く）。冒険の画面では出さない |

- **メニュー**：ヘッダーは「書庫」、「案内所」（ソーサリアンTextとは？・冒険の記録・音楽室・「資料室」［画廊・作り手たち・関連リンク］）、「制作工房」（投稿ページへのリンク）。「制作者向けの素材」「募集中の企画」「記録の変換所」は投稿ページから案内し、企画へのリンクは Playground のボタンと並べる。案内所・制作工房はプレイ画面以外、音切替はプレイ画面のみ、書庫・昼／夜は全画面で表示する。キャラクター作成画面はプレイ画面に含めない。サブメニューは押すと開き、外を押す・Esc・項目を選ぶと閉じる（`screens/Menu.tsx`）。
- **以前の URL**：はじめは案内・投稿の2画面に章を並べていた。章だった `#/about/staff`・`#/about/gallery`・`#/about/links`・`#/about/stext`・`#/post/recruit`・`#/post/materials` は、分けた画面へ移す（アドレス欄も書き換える。`router.ts` の `MOVED`）。
- **主なファイル**（`apps/player/src/`）：`screens/Music.tsx`、`screens/About.tsx`、`screens/Post.tsx`、`screens/Recruit.tsx`、`screens/Links.tsx`、`screens/Gallery.tsx`、`screens/Staff.tsx`、`screens/Materials.tsx`、`screens/Doc.tsx`（読み物の画面の共通部品）、`screens/Menu.tsx`、`screens/Footer.tsx`、`music.ts`（曲の分類と使用シナリオの集計）、`links.ts`（外部リンク）。読み物の画面は開いたときに読み込む（lazy）。
- **画像**：旧サイトにしかない画像36点を `scripts/import-site-images.mjs` で `assets/site/` に取り込んだ（約5.7MB）。旧 UI の画面写真、旧ツール構成の図、原作の画面と思われる画像は取り込んでいない。
- **リンク**：旧サイトの d.hatena のマニュアルは、移転先の sorcerian.hateblo.jp に直した。Twitter は X（x.com）にした。
- **確認**：`scripts/e2e-player.mjs` の51項目がすべて成功（音楽室の再生、サブメニュー、以前の URL の転送、章への移動、画像の表示、CONTACT から書庫、スマホ幅）。

---

## 6. 課題と改善候補

このノートでは、現在の未解決タスクを一覧管理しません。以前の課題一覧には、移行当初の作業項目や確認時点が古い項目が混在していたため、現行の課題として読めないよう取り除きました。v1に向けた評価基準・改善候補・確認状況は[画面改善の分析レポート](v1-improvement-review.md)を参照してください。

既存シナリオの更新では、旧形式から再変換して上書きせず、`scenarios/<id>/scenario.json` を原本として扱います。

---

## 7. 主なコマンド

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run dev:playground
```

```bash
npm run build
```

```bash
npm run build:site
```

```bash
npm run format:check && npm run lint && npm run typecheck && npm test
```

```bash
node scripts/e2e-player.mjs --shots /tmp/shots
```

```bash
node scripts/e2e-playground.mjs --shots /tmp/shots
```

- 差分テストと e2e には Chromium と playwright が必要です。CI では動かしません。
- playwright がグローバルにしかないときは、`PLAYWRIGHT_PATH` にその場所を指定します。
- 旧リポジトリを `../stext` に置いておく必要があります。

---

## 8. これまでにあった問題と対処

| 問題 | 対処 |
|---|---|
| e2e でハッシュの移動が速すぎて不安定になる | ストレージを書き換えたあとに再読み込みする |
| e2e で遅延読み込み（`loading="lazy"`）の画像が読まれず、表示されていないと判定される | ページを下まで少しずつスクロールしてから、すべての画像の `complete` を待つ |
| `index.json` を作り直すと、手元の `../stext` が古いため `slayer` などが古い版に戻る | 全体の作り直しをやめ、コミット済みの `scenario.json` から `bgm` を集計して足した。現在は旧XMLからの再変換を行わず、v2 JSON を原本として扱う |
| `.gitignore` の `site/`（公開用に組み立てるサイト）が `assets/site/` まで無視していた | ルートだけを指す `/site/` にした |
| `npm i -w` で依存が追加されない | 先に `npm install` してワークスペースを認識させる |
| React Flow の Node data の型制約 | `Record<string, unknown>` と交差型にする |
| react-hooks ルールの定義が見つからない | ESLint の対象にそのアプリを追加する |
| Google Fonts の読み込みエラー（サンドボックス内） | 外部への通信が遮られているためで、想定どおり |
