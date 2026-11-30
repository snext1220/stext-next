# NText のシナリオ形式

正式な形式は JSON の `stext/2` です。完全な項目や条件の記法は [シナリオ形式リファレンス](https://github.com/snext1220/stext-next/blob/main/docs/scenario-format.md) と [JSON Schema](https://snext1220.github.io/stext-next/schema/scenario.v2.json) で確認してください。資料を取得できない場合は推測で補わず、未確認と伝えます。

## 作品の構成

`作品/<ID>/scenario.json` を原本とし、必要な素材だけを `capture/`、`bgm/`、`bgm/se/`、`chara/` に置きます。シナリオ ID とフォルダー名を一致させます。本文の `![説明](castle.png)` は作品内の `capture/castle.png` を参照します。独自 BGM は `bgm/` に置き、`@` で始まる BGM は共通素材です。

## 主な項目

- `format` は `"stext/2"`。`meta` は ID・タイトル・作者・説明・表示名などを持ちます。シーンは `"0"` から始めます。
- `items`、`flags`、`params`、`enemies`、`results` はそれぞれアイテム・フラグ・パラメーター・敵・実績の定義です。
- `groups` はシーン番号の範囲と BGM など、`licence` は素材のクレジットです。`scenes` がシーンの配列です。
- シーンには `id`、`text`、`choices`、`effects`、`enemies`、`end` などがあります。本文は Markdown とマクロを使い、選択肢は `choices` に置きます。
- 通常の選択肢の `to` は遷移先 ID の配列で、複数ならランダム分岐です。`if` は条件、`90000` は戻るです。番号・文字入力の選択肢は `kind` の指定をリファレンスで確認します。
- `effects` はシーン入場時に本文の表示前に適用されます。条件や再訪時の挙動に注意します。敵との戦闘欄はプレイヤーの操作が必要です。
- BGM のシーン・グループ・エンディングの優先順位、条件式、マクロ、実績や戦闘式はリファレンスを確認します。推測した項目や構文を使わないでください。

## 最小の構造例

形式を説明するための例です。登場する本文・ID は制作する作品に合わせて決めてください。

```json
{
  "$schema": "https://snext1220.github.io/stext-next/schema/scenario.v2.json",
  "format": "stext/2",
  "meta": { "id": "sample", "title": "形式の例" },
  "items": [],
  "flags": [],
  "params": [],
  "enemies": [],
  "results": [],
  "groups": [],
  "licence": [],
  "scenes": [
    { "id": "0", "text": "出発します。", "choices": [{ "label": "進む", "to": ["1"] }] },
    { "id": "1", "text": "到着しました。", "choices": [], "end": "happy" }
  ]
}
```

使用しない定義も上記の空配列として含めます。アイテムやフラグを追加するときは定義と参照 ID を一致させます。例えば選択肢の `"if": "f01"` はフラグが立っているときの条件、`"if": "!i01"` はアイテムを持っていないときの条件です。`effects` の `"flags": ["f01"]` はフラグ取得、`"hp": -1` は HP の減少です。条件や効果の全種類、定義の必須項目と制約はリファレンスを確認してください。

## 確認

Playground に JSON を読み込み、素材を別途登録して［検査］と［試遊］を使います。形式・参照の検査と、人が主要ルートを遊ぶ確認は別です。ZIP は直接読み込めません。詳細は [Playground マニュアル](https://snext1220.github.io/stext-next/manual/playground.html) を参照してください。
