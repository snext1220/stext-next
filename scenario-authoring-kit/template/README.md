# AI とシナリオを作る

このフォルダーは、NText のシナリオを AI と一緒に作るための作業場所です。1 フォルダーで 1 作品を扱います。Windows または macOS の VS Code と、GitHub Copilot または Claude Code 拡張を使います。

## 始める

1. ZIP をパソコンの好きな場所に展開します。既存の作品や Git リポジトリの中ではなく、新しい場所に展開してください。すでに同じ名前のフォルダーがある場合は上書きせず、別の場所を選びます。
2. [VS Code](https://code.visualstudio.com/) をインストールし、拡張機能画面で「GitHub Copilot」または「Claude Code」を検索してインストールします。利用するサービスにサインインします。サービスによって契約・料金・利用可能な機能は異なります。
3. VS Code の［ファイル］→［フォルダーを開く］で、展開した `scenario-authoring-kit` フォルダーを開きます。ファイルの編集などに関する確認が出たら、内容と範囲を確認してください。
4. AI のチャットに、例えば「新しいシナリオを作りたい。タイトルは○○、30シーン程度。まず構成を相談したい」と送ります。原案がまだなければ、その相談から始められます。
5. AI があらすじ、詳細ストーリー、台詞案などをまとめた物語構成案を `構想/<シナリオID>.md` に作ります。内容を確認し、承認してから制作を進めます。作品は `作品/<シナリオID>/` に保存します。

スキルが認識されない場合は新しいチャットを開くか、「`guidance/scenario-creation.md` を読んで制作を始めて」と依頼してください。挿絵は `guidance/scenario-illustration.md`、完成前の確認は `guidance/scenario-review.md` です。AI の機能や設定によっては自動でスキルが選ばれない場合があります。

## 利用できる制作スキル

| スキル | 用途 | 手順 |
| --- | --- | --- |
| `scenario-story` | あらすじ・詳細ストーリー・台詞案などの構成案を作る | `guidance/scenario-story.md` |
| `scenario-creation` | 原案からシナリオを作る | `guidance/scenario-creation.md` |
| `scenario-improvement` | 既存作品の物語・ルート・状態を改稿する | `guidance/scenario-improvement.md` |
| `scenario-puzzle` | 手掛かりと正解・誤答・再挑戦を設計する | `guidance/scenario-puzzle.md` |
| `scenario-illustration-selection` | 挿絵に向く場面と優先順位を選ぶ | `guidance/scenario-illustration-selection.md` |
| `scenario-illustration` | 承認された挿絵や代表画像を作成する | `guidance/scenario-illustration.md` |
| `scenario-v1-migration` | 旧作品の表現を v2 の操作に合わせる | `guidance/scenario-v1-migration.md` |
| `scenario-review` | 完成前の本文・分岐・素材を確認する | `guidance/scenario-review.md` |
| `scenario-playtest` | 試遊・ルートと状態変化を検証する | `guidance/scenario-playtest.md` |
| `scenario-audio` | BGM・効果音の演出と素材参照を検討する | `guidance/scenario-audio.md` |
| `scenario-battle-balance` | 戦闘の損耗や失敗率を条件ごとに検証する | `guidance/scenario-battle-balance.md` |
| `scenario-submission-check` | 作品・素材・投稿情報と提出 ZIP を確認する | `guidance/scenario-submission-check.md` |

リポジトリ管理、Issue回答、仕様承認、書庫登録、Push前確認など管理者向けのスキルは含みません。

## 既存の自分の作品を使う

自分が編集する権限のある作品だけを対象にします。元の作品をバックアップし、展開したフォルダー内に `作品` フォルダーがなければ作成します。AI に作業対象を伝え、作品フォルダーを `作品/` へコピーしてください。AI は既存ファイルを確認し、依頼した範囲の編集を行います。参考用に公開された他のシナリオはコピー・改変しません。

## 確認と提出

1. [Playground](https://snext1220.github.io/stext-next/playground/) の［作品…］から作品フォルダーの `scenario.json` を読み込みます。
2. ［素材］で作品内の画像・音声を登録し、［検査］と［試遊］を行います。検査結果を AI に伝えると修正を相談できます。検査を通ってもすべての分岐が正しいとは限りません。[ルート検証](guidance/route-verification.md)を参考に、条件の成立前後や各結末を実際に試し、未確認の項目も記録してください。練習できる独自の分岐例は[形式の要点](guidance/scenario-format.md)にあります。
3. ［エクスポート…］で ZIP を作り、展開して中身を確認します。Playground 標準形式の ZIP は再び直接読み込めます。設定や原案メモ、公開したくないファイルは作品 ZIP に含めないでください。

詳しくは [AI制作マニュアル](https://snext1220.github.io/stext-next/manual/ai-authoring.html)と [Playground マニュアル](https://snext1220.github.io/stext-next/manual/playground.html)を参照してください。登録しない素材は Playground の ZIP に入りません。JSON と素材のバックアップも残してください。

## 更新と注意

新しい版を使うときは、別の新しいフォルダーに展開します。元の作品をバックアップし、`作品/` にある自分の作品と、`構想/` にある物語構成案を新しいフォルダーへコピーしてください。自分で編集した指示やメモも必要に応じて確認しながら移します。古いフォルダーを自動的に削除・上書きしません。

画像生成は利用者が用意した手段を使います。使えない場合は AI に候補や指示案を相談できますが、画像が生成されたことにはなりません。原案や画像を外部 AI に送る前に、そのサービスの利用条件・料金・データの扱いを確認してください。

この資料は NText の 2026-11-30 時点の形式をもとにしています。最新情報と参考作品の利用条件は [guidance/references.md](guidance/references.md) を確認してください。
