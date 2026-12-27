# SORCERIAN NText (Web-based Gamebook Engine) [![](https://img.shields.io/github/v/release/snext1220/stext-next)](https://snext1220.github.io/stext-next/) [![](https://img.shields.io/github/repo-size/snext1220/stext-next)](https://snext1220.github.io/stext-next/) [![](https://img.shields.io/github/last-commit/snext1220/stext-next)](https://github.com/snext1220/stext-next/commits/master) [![](https://img.shields.io/github/release-date/snext1220/stext-next)](https://github.com/snext1220/stext-next/releases) [![](https://img.shields.io/twitter/follow/snext1220?label=Follow)](https://twitter.com/snext1220)

Automatically generate game books from scenario data.

People called this engine..... **Sorcerian NText** ,
the next-gen [Sorcerian Text](https://github.com/snext1220/stext).


## ゲームを遊ぶ

**公開版：https://snext1220.github.io/stext-next/** （インストール不要。`main` に変更が入るたびに自動で更新されます）

ブラウザで動くプレイヤー（`apps/player`）で、旧ソーサリアンText（[snext1220/stext](https://github.com/snext1220/stext)）の43シナリオを遊べます。シナリオ（`scenarios/`）と画像・BGM はこのリポジトリに含まれているので、ほかに用意するものはありません。

シナリオに関係するデータは、シナリオごとに一つのフォルダーにまとめています。

```
scenarios/<シナリオID>/
  scenario.json   シナリオ本体
  capture/        挿絵
  bgm/            シナリオ独自の BGM（bgm/se/ は効果音）
  chara/          シナリオ独自のキャラクター画像（imageSet が custom のとき）
assets/common/    どのシナリオでも使う BGM・効果音・画像
```

### 必要なもの

- [Node.js](https://nodejs.org/) 22 以上（npm も一緒に入ります）

### 手元で起動する

```bash
git clone https://github.com/snext1220/stext-next.git
```

```bash
cd stext-next
```

```bash
npm install
```

```bash
npm run dev
```

ブラウザで http://localhost:5173/ を開くと、シナリオの一覧（書庫）が表示されます。

1. 書庫で遊びたいシナリオの「詳細を表示」を押し、プロローグや情報を確かめて「新たに冒険を始める」を押す（「検索条件」でシリーズ・キーワード・長さ・難易度・クリア状態などから絞り込めます）
2. 「冒険者の誕生」で種族・性別・年齢・職業・名前を決め、「この者で冒険に出る」を押す
3. 選択肢を押すか、キーボードの数字キーで進む（Backspace で一つ前の節に戻る）

- 冒険の進行はブラウザ（localStorage）に自動で保存され、書庫の「続きから」か、シナリオの詳細の「続きから冒険する」で再開できます。詳細の「新たに冒険を始める」から最初からやり直すこともできます（キャラクターを作って出発した時点で、今の冒険は上書きされます）。
- 自動保存とは別に、プレイ画面の「セーブ／ロード」で、シナリオごとに5個の手動セーブを作れます。
- 右上の「音あり／音なし」で BGM と効果音、「昼／夜」で画面の明るさを切り替えます。
- 敵やダイスのあるシーンでは、「冒険者」などと同じ列に「操作」が追加されます。そこでダイスを振り、「敵の攻撃」「攻撃する」「戦利品」のボタンで結果を反映します。
- 魔法は「魔法」のタブから唱えます（スマホでは画面下のタブ）。★の付いたアイテムは「持ち物」のタブから使えます。
- ステータスは「冒険者」タブの「ステータスを編集」で手入力できます（ゲームブックとして、結果を自分で反映するときに使います）。
- 画面上部のメニューは「書庫」「制作工房」「案内所」の3つです。「案内所」は、押すと項目が開きます。
  - 制作工房：シナリオの作り方と投稿の手順。制作者向けの素材・募集中の企画・分冊シナリオ分割・統合所への案内もここにあります
  - 案内所：ソーサリアン NText とは？・冒険の記録・資料館（音楽室・歴史展示室・画廊）
- 「冒険の記録」では、プレイヤーランク・ボーナスアイテムを確かめたり、セーブデータを旧ソーサリアンText と同じ `.stext` ファイルでバックアップ／リストアしたりできます。
- 「音楽室」では、シナリオで流れる標準の BGM と効果音を試聴できます。曲ごとに、使っているシナリオも表示します。
- 「制作者向けの素材」では、シナリオで使える BGM・キャラ画像の素材と、書き方の資料を案内しています。
- 画面の下（フッター）の CONTACT から、公式の X、マニュアル、質問・要望箱、GitHub、シナリオへのアンケートに進めます。
- 「変換所」（「制作者向けの素材」の「旧形式のシナリオ」から開けます）では、旧形式の `scenario.xml` を読み込んで、その場で遊ぶこともできます。

### 公開用にビルドする

```bash
npm run build
```

`apps/player/dist/` に、シナリオと素材を含んだ静的サイトができます（Playground は `apps/playground/dist/`）。任意の Web サーバーに置けば遊べます。GitHub Pages への公開は GitHub Actions（`.github/workflows/pages.yml`）が自動で行います（[docs/development.md](docs/development.md#公開github-pages)）。手元で確かめるときは、次のコマンドで http://localhost:4173/ に表示されます。

```bash
npm run preview -w @stext/player
```

### コマンドラインで遊ぶ

```bash
npm run build
```

```bash
node packages/cli/dist/bin.js play scenarios/scepter/scenario.json
```

番号で選択肢を選び、`s` で状態、`q` で終了します。`--auto 30 --seed 1` を付けると、選択肢を自動で選んで進みます。

## シナリオを書く（Playground）

**公開版：https://snext1220.github.io/stext-next/playground/**

AI と協働して制作する場合は、[シナリオ制作用 AI プロジェクトをダウンロード](https://snext1220.github.io/stext-next/download/scenario-authoring-kit.zip)できます。展開して別フォルダーで利用し、[AI制作マニュアル](docs/manual-ai-authoring.md)または付属の README に従ってください。既存の参考作品・素材は同梱しません。

配布キットに含まれるシナリオ制作スキルは次のとおりです。管理者向けの操作やリポジトリ管理は含めず、制作者自身の制作・確認作業に必要なものだけを同梱します。

| スキル | 用途 |
| --- | --- |
| `scenario-story` | あらすじ、真相、人物、詳細ストーリー、台詞案を物語構成案にまとめる |
| `scenario-creation` | 原案から新しいシナリオと分岐・戦闘・実績を作る |
| `scenario-improvement` | 既存シナリオの物語、フラグ、ルート、再訪、バランスを改稿する |
| `scenario-puzzle` | 手掛かり、正解・誤答、再挑戦、別解を持つ謎を作る |
| `scenario-illustration-selection` | シナリオ本文と既存絵を調べ、挿絵候補を選ぶ |
| `scenario-illustration` | 承認された場面の挿絵や代表画像を作成・保存する |
| `scenario-v1-migration` | 旧 XML / 旧 Playground の作品を v2 の操作に合わせて移行する |
| `scenario-review` | 完成前の本文、ルート、状態、素材を確認する |
| `scenario-playtest` | 操作と状態変化に沿って試遊・ルートを検証する |
| `scenario-audio` | BGM・効果音の演出と素材参照を検討する |
| `scenario-battle-balance` | 戦闘の損耗や失敗率を条件ごとに検証する |
| `scenario-submission-check` | 作品・素材・投稿情報と提出 ZIP を確認する |

ブラウザで動くシナリオの編集環境（`apps/playground`）です。旧 Playground の代わりに、新しい形式（stext/2 の JSON）のシナリオを作れます。

```bash
npm run dev:playground
```

ブラウザで http://localhost:5174/ を開きます。

- 左のフロー図でシーンを選ぶと、右の「シーン」タブで本文・選択肢・効果・敵などを編集できます。シーンの右の点から別のシーンへ線を引くと選択肢になります。
- フロー図と右のパネルの境目はドラッグ（選んで ←／→ キーでも可）で動かせます。幅はブラウザに保存され、境目のダブルクリックで元の幅に戻ります。
- 「作品…」から、新しいシナリオの作成、旧 Playground と同じテンプレートや公開中のシナリオの読み込み、保存済みの作品一覧の切り替えができます。「ファイルを選択…」では、新形式の JSON・作品一式の ZIP、旧形式の `scenario.xml`、旧 Playground の JSON を読み込めます。
- 「定義」タブでタイトルなどの基本情報と、アイテム・フラグ・パラメーター・敵・実績・グループ・ライセンスを編集します。
- 「素材」タブで、作品で使う画像・音声を登録します。登録した素材は試遊で使われ、ZIP にも収録されます。
- 「検査」タブには、つながっていない遷移先や書きかけの条件などの問題が並びます（クリックでそのシーンへ）。
- 「試遊」タブで、編集中のシナリオをその場で遊べます。
- 編集内容と登録素材はブラウザに自動で保存され、「作品…」→「作品一覧を開く」から開き直せます。バックアップやファイルへの書き出しは「エクスポート…」から ZIP／JSON をダウンロードします（対応ブラウザーでは手元のシナリオ JSON への直接反映もできます）。Ctrl+Z／Ctrl+Shift+Z で元に戻す／やり直すができます。
- 「提出…」で、シナリオと登録素材をZIPにまとめ、ギガファイル便へアップロードした後、投稿情報をオレンジフォームへ送れます。別タブの確認画面で最終送信し、受付結果と確認メールを確認してください。管理者が内容を確認してから公開します。フォームが利用できない場合は、[GitHub Discussions](https://github.com/snext1220/stext/discussions/299) を利用してください。

## ドキュメント

| 文書 | 内容 |
| --- | --- |
| [docs/manual-player.md](docs/manual-player.md) | プレイヤー向けマニュアル |
| [docs/manual-playground.md](docs/manual-playground.md) | Playgroundマニュアル |
| [docs/manual-ai-authoring.md](docs/manual-ai-authoring.md) | AIとシナリオを作るためのマニュアル |
| [docs/spec/README.md](docs/spec/README.md) | 個別仕様・改善調査・仕様ギャップ |
| [docs/scenarios/README.md](docs/scenarios/README.md) | シナリオの構想（物語案・ストーリー詳細。真相を含む） |
| [docs/code-reading-guide.md](docs/code-reading-guide.md) | コードの読み解き方（全体像・読む順番・処理の流れ） |
| [docs/migration-plan.md](docs/migration-plan.md) | 移行計画と各フェーズの結果 |
| [docs/project-notes.md](docs/project-notes.md) | 決定事項・開発ルール・進捗のまとめ |
| [docs/scenario-format.md](docs/scenario-format.md) | シナリオ JSON（stext/2）の書き方 |
| [docs/scenario-index-format.md](docs/scenario-index-format.md) | 書庫一覧 JSON（`scenarios/index.json`）の書き方 |
| [docs/component-reference.md](docs/component-reference.md) | React コンポーネント一覧（役割・Props・依存先） |
| [docs/engine.md](docs/engine.md) | ゲームエンジン（`@stext/core`）の使い方 |
| [docs/development.md](docs/development.md) | 開発の手順（テスト、変換、差分テストなど） |
| [assets/README.md](assets/README.md) | 画像・BGM・効果音の置き場所と出どころ |
