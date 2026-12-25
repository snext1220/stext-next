---
name: scenario-puzzle
description: 'stext/2 のゲームブックに謎解きイベントを追加・改善する。謎の候補選び、手掛かりと解答、誤答・再挑戦、分岐や状態の設計と検証を依頼されたときに使う。'
---

# 謎解きイベントの追加・改善

必ず[共通方針](../../../scenario-authoring-kit/shared/common.md)、[共通の謎解き手順](../../../scenario-authoring-kit/shared/scenario-puzzle.md)と、そのリンク先のパターン集を読んで実行する。リポジトリでは次の手順も守る。

- 個別改善に該当する場合は[仕様先行の手順](../individual-improvement/SKILL.md)に従う。
- [シナリオ形式](../../../docs/scenario-format.md)と実装を確認し、`validateScenario`、`checkScenario`、実際のエンジンによる関連テストで検証する。
