---
name: scenario-v1-migration
description: 'SORCERIAN Text v1 のシナリオを stext/2・v2 向けに移行する。旧 XML や変換済み作品の Battle Sheet、ステータス変更、戦闘操作などの旧表現と設定を確認し、現行の自動処理や画面操作に合わせるときに使う。'
---

# v1 シナリオの v2 移行

必ず[共通方針](../../../scenario-authoring-kit/shared/common.md)と[共通の v1 移行手順](../../../scenario-authoring-kit/shared/scenario-v1-migration.md)を読んで実行する。リポジトリでは次の手順も守る。

- `scenarios/` の既存 JSON が原本。旧リポジトリ `../stext` は参照用であり変更しない。[開発手順](../../../docs/development.md)に従う。
- 個別の機能改善や仕様ギャップ、互換性・運用の変更が必要な場合は[仕様先行の手順](../individual-improvement/SKILL.md)に従う。
- [シナリオ形式](../../../docs/scenario-format.md)、[エンジンの説明](../../../docs/engine.md)、[プレイヤーマニュアル](../../../docs/manual-player.md)と実装を根拠にする。`validateScenario`、`checkScenario`、エンジンテストと実画面で検証する。
