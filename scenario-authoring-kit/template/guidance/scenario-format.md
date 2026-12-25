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

## 分岐とフラグの例

次は説明用に新しく作った、遊べる短い例です。シーン `10` で手掛かりを聞くとフラグ `f01` が立ち、門での選択肢が変わります。シーン `0` の本文も手掛かりを聞く前後で変わります。

```json
{
  "$schema": "https://snext1220.github.io/stext-next/schema/scenario.v2.json",
  "format": "stext/2",
  "meta": { "id": "branch-example", "title": "門の手掛かり" },
  "items": [],
  "flags": [{ "id": "f01", "text": "門の開け方を聞いた" }],
  "params": [],
  "enemies": [],
  "results": [
    { "id": "r01", "name": "門を開けた" },
    { "id": "r02", "name": "門の番人" }
  ],
  "groups": [],
  "licence": [],
  "scenes": [
    {
      "id": "0",
      "text": "${if !f01}門の開け方はまだ分からない。${/if}${if f01}門を開けるには鐘を鳴らすと聞いた。${/if}",
      "choices": [
        { "label": "門の話を聞く", "to": ["10"] },
        { "label": "門へ行く", "to": ["20"] }
      ]
    },
    {
      "id": "10",
      "text": "番人は「門の前で鐘を鳴らしておくれ」と教えてくれた。",
      "effects": { "flags": ["f01"] },
      "choices": [{ "label": "広場に戻る", "to": ["0"] }]
    },
    {
      "id": "20",
      "text": "門の奥から番犬のうなり声が聞こえる。乱暴に押せば、驚かせてしまいそうだ。",
      "choices": [
        { "label": "鐘を鳴らす", "to": ["30"], "if": "f01" },
        { "label": "構わず門を押す", "to": ["40"], "if": "!f01" },
        { "label": "広場に戻る", "to": ["0"] }
      ]
    },
    {
      "id": "30",
      "text": "鐘の音を聞いた番人が門を開けてくれた。",
      "choices": [],
      "effects": { "result": "r01" },
      "end": "happy"
    },
    {
      "id": "40",
      "text": "突然開いた門に驚いた番犬に追い返された。",
      "choices": [],
      "effects": { "result": "r02" },
      "end": "bad"
    }
  ]
}
```

シーン `10` は入場した時点で `f01` を立てます。`effects` は本文より先に適用されるため、同じシーンの本文に `${if !f01}` を書いて初訪だけに表示しようとしても、この例では表示されません。再訪で `f01` を立て直してもフラグが重複して増えるわけではありませんが、アイテムや HP などの増減は再入場のたびに適用されるため別途対策が必要です。

門に先に行った場合は「鐘を鳴らす」が見えず、話を聞いて戻ってからは「構わず門を押す」が見えません。それぞれの結末に対応する `r01`・`r02` の実績を設定しています。[ルートの検証手順](route-verification.md)に、この例の具体的な試遊方法を示します。

## 確認

Playground に JSON を読み込む場合は、素材を別途登録して［検査］と［試遊］を使います。Playground 標準形式の ZIP なら、作品と含まれる素材を直接読み込めます。形式・参照の検査と、人が主要ルートを遊ぶ確認は別です。詳細は [Playground マニュアル](https://snext1220.github.io/stext-next/manual/playground.html) を参照してください。
