---
name: scenario-improvement
description: 'stext/2 のゲームブックシナリオを分析・改善する。シナリオ改稿、ルート分岐、フラグ、謎解き、バッドエンド、実績、戦闘バランス、再訪時の会話、プレイヤー向け表現の確認や変更を求められたときに使う。'
---

# シナリオの分析・改善

必ず[共通方針](../../../scenario-authoring-kit/shared/common.md)と[共通のシナリオ改善手順](../../../scenario-authoring-kit/shared/scenario-improvement.md)を読んで実行する。リポジトリでは次の手順も守る。

- `scenarios/` の JSON を原本とし、[開発手順](../../../docs/development.md)に従う。
- [シナリオ形式](../../../docs/scenario-format.md)、[プレイヤーマニュアル](../../../docs/manual-player.md)、[エンジンの説明](../../../docs/engine.md)と実装を参照する。
- `validateScenario` と `checkScenario` を実行する。[gods.test.ts](../../../packages/core/src/gods.test.ts) のような実際のエンジンを使う関連テストを追加・更新し、対象テストと変更したテストコードの lint・型検査を行う。
