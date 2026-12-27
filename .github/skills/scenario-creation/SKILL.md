---
name: scenario-creation
description: 'stext/2 のゲームブックシナリオを原案から新規制作する。参考作品と原案の確認、物語や分岐の設計、シーン・戦闘・謎解き・BGM・実績の作成と検証を依頼されたときに使う。'
---

# 新規シナリオの制作

必ず[共通方針](../../../scenario-authoring-kit/shared/common.md)と[共通の新規制作手順](../../../scenario-authoring-kit/shared/scenario-creation.md)を読んで実行する。リポジトリでは次の手順も守る。

- 物語構成案は[物語構成案スキル](../scenario-story/SKILL.md)に従って `docs/scenarios/` にまとめ、承認を得てから制作に進む。
- 作品は `scenarios/<シナリオID>/` に置き、参考作品・素材の利用条件を確認する。
- 作品設計の承認は、機能改善などに必要な[仕様先行の手順](../individual-improvement/SKILL.md)での仕様書要否の確認に代わらない。
- [シナリオ形式](../../../docs/scenario-format.md)と現行実装を参照する。`validateScenario` と `checkScenario`、実際のエンジンを使った関連テスト、および必要な実画面で検証する。公開一覧への登録は依頼された範囲で行う。
