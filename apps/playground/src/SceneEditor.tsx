import {
  CONDITION_FUNCTIONS,
  BACK_SCENE_ID,
  MAGIC_NAMES,
  STAT_KEYS,
  parseCondition,
  type StatKey,
  type DraftChoice as Choice,
  type Effects,
  type DraftScenario as Scenario,
  type DraftScene as Scene,
} from '@stext/schema';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Field,
  SelectField,
  TextArea,
  TextField,
  fromList,
  toList,
  toValue,
  type TextAreaToolbarItem,
} from './fields.js';
import { HelpButton } from './help/HelpPanel.js';
import {
  compareSceneIds,
  moveChoice,
  removeChoice,
  updateChoice,
  updateScene,
  renameScene,
} from './model.js';

/** 本文に挿入・適用する Markdown とマクロ */
const TEXT_TOOLBAR = [
  {
    label: '見出し',
    title: '行頭に見出し記号を追加：# ',
    before: '# ',
    action: 'prefix-lines',
  },
  { label: '斜体', title: '選択範囲を斜体にする：*…*', before: '*', after: '*' },
  {
    label: '箇条書き',
    title: '選択した各行の先頭に - を追加',
    before: '- ',
    action: 'prefix-lines',
  },
  {
    label: '引用',
    title: '選択した各行の先頭に > を追加',
    before: '> ',
    action: 'prefix-lines',
  },
  { label: 'リンク', title: '選択文字列にリンクを設定： [文字列](URL)', action: 'link' },
  {
    label: '条件',
    title: '条件を満たすときだけ表示：${if 条件}…${/if}',
    before: '${if f01}',
    after: '${/if}',
  },
  {
    label: '読込',
    title: '別のシーンの本文を読み込む：${import シーンID}',
    before: '${import 99}',
  },
  { label: '名前', title: 'キャラクターの名前：${name}', before: '${name}' },
  {
    label: '種族別',
    title: '種族で文を変える：${race?ファイター:ウィザード:ドワーフ:エルフ}',
    before: '${race?ファイター:ウィザード:ドワーフ:エルフ}',
  },
  { label: '変数', title: 'アイテムなどの名前：${var?i01:name}', before: '${var?i01:name}' },
  {
    label: '赤字',
    title: '文字色：%red%…%/%（blue / red / purple、white は見えない文字）',
    before: '%red%',
    after: '%/%',
  },
  {
    label: '伏せ字',
    title: 'タップで表示する伏せ字：%secret%…%/%',
    before: '%secret%',
    after: '%/%',
  },
  { label: 'ルビ', title: 'ルビ：${漢字|かんじ}', before: '${', after: '|かな}' },
  {
    label: '演出',
    title: '文字ごとの演出：${effect fadeInDown}…${/effect}',
    before: '${effect fadeInDown}',
    after: '${/effect}',
  },
  {
    label: '共有文',
    title: 'X で共有する文：${tweet}…${/tweet}',
    before: '${tweet}',
    after: '${/tweet}',
  },
  { label: '入力欄', title: 'パラメーターの入力欄：${input?p01}', before: '${input?p01}' },
  {
    label: '画像',
    title: '挿絵：![説明](ファイル名)。画像は scenarios/<シナリオID>/capture/',
    before: '![',
    after: '](image.png)',
  },
  { label: '太字', title: '太字：**…**', before: '**', after: '**' },
] as const satisfies readonly TextAreaToolbarItem[];

const END_OPTIONS = [
  ['', '（なし）'],
  ['happy', 'ハッピーエンド'],
  ['bad', 'バッドエンド'],
  ['good', 'グッドエンド'],
] as const;

const STATE_OPTIONS = [
  ['', '（変えない）'],
  ['poison', '毒にする'],
  ['frozen', '凍結にする'],
  ['stone', '石化にする'],
  ['curse', '呪いにする'],
  ['forget', '忘却にする'],
  ['-poison', '毒を治す'],
  ['-frozen', '凍結を治す'],
  ['-stone', '石化を治す'],
  ['-curse', '呪いを治す'],
  ['-forget', '忘却を治す'],
  ['-all', 'すべて治す'],
] as const;

function StarsField({
  value,
  onChange,
}: {
  value: Effects['stars'];
  onChange: (value: Effects['stars']) => void;
}) {
  const format = (stars: Effects['stars']) =>
    Array.isArray(stars) ? stars.join(', ') : (stars ?? '');
  const [draft, setDraft] = useState(() => ({ source: value, text: format(value) }));
  if (draft.source !== value) {
    setDraft({ source: value, text: format(value) });
  }

  return (
    <TextField
      label="星"
      help="effects.stars"
      value={draft.text}
      onChange={(text) => {
        const trimmed = text.trim();
        const stars =
          trimmed === ''
            ? undefined
            : /^[+-]?\d+(?:\s*,\s*[+-]?\d+)*$/.test(trimmed)
              ? toList(trimmed).map(Number)
              : text;
        setDraft({ source: stars, text });
        onChange(stars);
      }}
      placeholder="月,火,水,木,金,土,太 / div2"
    />
  );
}

export interface SceneEditorProps {
  scenario: Scenario;
  scene: Scene;
  onChange: (next: Scenario, mergeKey?: string) => void;
  onRenamed: (id: string) => void;
  onNavigate: (id: string) => void;
  onDelete: () => void;
  onAddScene: () => void;
}

export function SceneEditor({
  scenario,
  scene,
  onChange,
  onRenamed,
  onNavigate,
  onDelete,
  onAddScene,
}: SceneEditorProps) {
  const [newId, setNewId] = useState(scene.id);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [collapsedChoices, setCollapsedChoices] = useState<boolean[]>([]);
  const [navigationNotice, setNavigationNotice] = useState<{
    choice: Choice | null;
    message: string;
  } | null>(null);
  const [destinationChoice, setDestinationChoice] = useState<Choice | null>(null);
  const [showPreviousSceneDialog, setShowPreviousSceneDialog] = useState(false);
  const predecessors = findPreviousScenes(scenario, scene.id);
  const sortedScenes = useMemo(
    () => [...scenario.scenes].sort((a, b) => compareSceneIds(a.id, b.id)),
    [scenario.scenes],
  );
  const sceneIndex = sortedScenes.findIndex((candidate) => candidate.id === scene.id);
  const previousById = sceneIndex > 0 ? sortedScenes[sceneIndex - 1] : undefined;
  const nextById = sceneIndex >= 0 ? sortedScenes[sceneIndex + 1] : undefined;
  const openDestination = (choice: Choice) => {
    const candidates = choiceDestinations(choice, scenario);
    setNavigationNotice(null);
    if (candidates.length === 0) {
      setNavigationNotice({ choice, message: '移動先が入力されていません。' });
    } else if (candidates.length === 1) {
      const candidate = candidates[0]!;
      if (candidate.reason) setNavigationNotice({ choice, message: candidate.reason });
      else onNavigate(candidate.id);
    } else {
      setDestinationChoice(choice);
    }
  };
  const openPreviousScene = () => {
    if (predecessors.length === 1) onNavigate(predecessors[0]!.id);
    else if (predecessors.length > 1) setShowPreviousSceneDialog(true);
  };
  const draggingChoice = useRef<{ index: number; choice: Choice } | null>(null);
  const [dropTarget, setDropTarget] = useState<{ index: number; after: boolean } | null>(null);
  const finishDrag = () => {
    draggingChoice.current = null;
    setDropTarget(null);
  };
  const dropChoice = (insertion: number) => {
    const source = draggingChoice.current;
    finishDrag();
    if (!source || scene.choices[source.index] !== source.choice) return;
    const target = insertion > source.index ? insertion - 1 : insertion;
    if (target === source.index) return;
    const choices = [...scene.choices];
    choices.splice(target, 0, choices.splice(source.index, 1)[0]!);
    setCollapsedChoices((previous) => {
      const next = scene.choices.map((_, index) => previous[index] ?? false);
      next.splice(target, 0, next.splice(source.index, 1)[0]!);
      return next;
    });
    onChange(updateScene(scenario, scene.id, { choices }));
  };
  const set = (patch: Partial<Scene>, key: string) =>
    onChange(updateScene(scenario, scene.id, patch), `${scene.id}:${key}`);
  const setEffects = (patch: Partial<Effects>, key: string) => {
    const effects = Object.fromEntries(
      Object.entries({ ...scene.effects, ...patch }).filter(
        ([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0),
      ),
    );
    set(
      { effects: Object.keys(effects).length ? (effects as Effects) : undefined },
      `effects.${key}`,
    );
  };
  const e = scene.effects ?? {};
  const setMax = (key: keyof NonNullable<Effects['max']>, value: string) => {
    const max = Object.fromEntries(
      Object.entries({ ...e.max, [key]: toValue(value) }).filter(([, v]) => v !== undefined),
    ) as Effects['max'];
    setEffects({ max: max && Object.keys(max).length ? max : undefined }, `max.${key}`);
  };

  const rename = () => {
    try {
      onChange(renameScene(scenario, scene.id, newId));
      setRenameError(null);
      onRenamed(newId.trim());
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="pg-editor">
      {showPreviousSceneDialog && (
        <PreviousSceneDialog
          scenes={predecessors}
          onClose={() => setShowPreviousSceneDialog(false)}
          onSelect={(id) => {
            setShowPreviousSceneDialog(false);
            if (predecessors.some((candidate) => candidate.id === id)) onNavigate(id);
          }}
        />
      )}
      <div className="pg-row">
        <Field
          label="シーン ID"
          help="scene.id"
          hint={renameError}
          wide
          labelEnd={
            <div className="pg-scene-id-navigation">
              <button
                type="button"
                aria-label="ID順で前のシーン"
                title="ID順で前のシーン"
                disabled={!previousById}
                onClick={() => previousById && onNavigate(previousById.id)}
              >
                ←
              </button>
              <button
                type="button"
                aria-label="ID順で次のシーン"
                title="ID順で次のシーン"
                disabled={!nextById}
                onClick={() => nextById && onNavigate(nextById.id)}
              >
                →
              </button>
            </div>
          }
        >
          {(id) => (
            <span className="pg-inline">
              <input id={id} value={newId} onChange={(ev) => setNewId(ev.target.value)} />
              <button type="button" onClick={rename} disabled={newId.trim() === scene.id}>
                変更
              </button>
              <button
                type="button"
                onClick={openPreviousScene}
                disabled={predecessors.length === 0}
                title="このシーンへ遷移するシーンに移動"
              >
                前のシーンへ
              </button>
            </span>
          )}
        </Field>
        <TextField
          label="サマリー"
          help="scene.summary"
          value={scene.summary}
          onChange={(v) => set({ summary: v }, 'summary')}
          wide
        />
      </div>

      <TextArea
        label="本文"
        help="scene.text"
        value={scene.text}
        onChange={(v) => set({ text: v }, 'text')}
        toolbar={TEXT_TOOLBAR}
      />

      <section className="pg-section">
        <div className="pg-section-head">
          <h3>選択肢</h3>
          <HelpButton topic="scene.choices" />
          <button
            type="button"
            disabled={scene.choices.length === 0}
            onClick={() => setCollapsedChoices(scene.choices.map(() => true))}
          >
            すべて折り畳み
          </button>
          <button
            type="button"
            disabled={scene.choices.length === 0}
            onClick={() => setCollapsedChoices([])}
          >
            すべて展開
          </button>
          <button
            type="button"
            onClick={() => {
              setCollapsedChoices((previous) => previous.slice(0, scene.choices.length));
              onChange(
                updateScene(scenario, scene.id, {
                  choices: [...scene.choices, { label: '次へ', to: [scene.id] }],
                }),
              );
            }}
          >
            ＋ 選択肢
          </button>
          <button
            type="button"
            onClick={onAddScene}
            title="新しいシーンを作り、そこへの選択肢を加える"
          >
            ＋ 新しいシーンへ
          </button>
        </div>
        {scene.choices.length > 0 && (
          <p className="pg-hint">折り畳んだ選択肢の概要をダブルクリックすると移動先を開けます。</p>
        )}
        {navigationNotice?.choice === null && (
          <p className="pg-hint" role="status">
            {navigationNotice.message}
          </p>
        )}
        {scene.choices.length === 0 && <p className="pg-hint">選択肢がありません。</p>}
        {scene.choices.map((c, i) => (
          <ChoiceEditor
            key={i}
            scenario={scenario}
            choice={c}
            navigationNotice={navigationNotice?.choice === c ? navigationNotice.message : null}
            onNavigate={() => openDestination(c)}
            collapsed={collapsedChoices[i] ?? false}
            dropPosition={dropTarget?.index === i ? (dropTarget.after ? 'after' : 'before') : null}
            onDragStart={(event) => {
              draggingChoice.current = { index: i, choice: c };
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', 'choice');
            }}
            onDragEnd={finishDrag}
            onDragOver={(event) => {
              if (!draggingChoice.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              const rect = event.currentTarget.getBoundingClientRect();
              const after = event.clientY >= rect.top + rect.height / 2;
              setDropTarget((previous) =>
                previous?.index === i && previous.after === after ? previous : { index: i, after },
              );
            }}
            onDragLeave={(event) => {
              if (
                !(event.relatedTarget instanceof Node) ||
                !event.currentTarget.contains(event.relatedTarget)
              ) {
                setDropTarget((previous) => (previous?.index === i ? null : previous));
              }
            }}
            onDrop={(event) => {
              if (!draggingChoice.current) return;
              event.preventDefault();
              const rect = event.currentTarget.getBoundingClientRect();
              dropChoice(i + (event.clientY >= rect.top + rect.height / 2 ? 1 : 0));
            }}
            onToggle={() =>
              setCollapsedChoices((previous) => {
                const next = [...previous];
                next[i] = !next[i];
                return next;
              })
            }
            onChange={(next) =>
              onChange(updateChoice(scenario, scene.id, i, next), `${scene.id}:choice${i}`)
            }
            onMove={(d) => {
              const target = i + d;
              if (target < 0 || target >= scene.choices.length) return;
              setCollapsedChoices((previous) => {
                const next = scene.choices.map((_, index) => previous[index] ?? false);
                [next[i], next[target]] = [next[target]!, next[i]!];
                return next;
              });
              onChange(moveChoice(scenario, scene.id, i, d));
            }}
            onRemove={() => {
              setCollapsedChoices((previous) =>
                scene.choices
                  .filter((_, index) => index !== i)
                  .map((_, index) => previous[index < i ? index : index + 1] ?? false),
              );
              onChange(removeChoice(scenario, scene.id, i));
            }}
          />
        ))}
        {destinationChoice && (
          <ChoiceDestinationDialog
            destinations={choiceDestinations(destinationChoice, scenario)}
            onClose={() => setDestinationChoice(null)}
            onSelect={(id) => {
              setDestinationChoice(null);
              if (!scene.choices.includes(destinationChoice)) {
                setNavigationNotice({
                  choice: null,
                  message: '選択肢が変更されたため、移動先をもう一度確認してください。',
                });
                return;
              }
              const candidate = choiceDestinations(destinationChoice, scenario).find(
                (entry) => entry.id === id,
              );
              if (!candidate || candidate.reason) {
                setNavigationNotice({
                  choice: destinationChoice,
                  message: candidate?.reason || '移動先が変更されました。',
                });
                return;
              }
              onNavigate(id);
            }}
          />
        )}
        <TextArea
          label="選択肢の後ろの文章"
          help="scene.afterText"
          value={scene.afterText ?? ''}
          onChange={(v) => set({ afterText: v }, 'afterText')}
          rows={2}
        />
      </section>

      <section className="pg-section">
        <div className="pg-section-head">
          <h3>シーンに入ったときの効果</h3>
          <HelpButton topic="scene.effects" />
        </div>
        <div className="pg-grid">
          <ListPickerField
            label="アイテム"
            help="effects.items"
            pickerLabel="アイテムを効果に追加"
            value={e.items}
            onChange={(items) => setEffects({ items }, 'items')}
            placeholder="i01, -i02, i03:2"
            options={scenario.items
              .filter((item) => item.id.trim())
              .map((item) => [
                item.id,
                `${describe(item.name || item.id, item.text)}${item.name ? `（${item.id}）` : ''}`,
              ])}
          />
          <ListPickerField
            label="フラグ"
            help="effects.flags"
            pickerLabel="フラグを効果に追加"
            value={e.flags}
            onChange={(flags) => setEffects({ flags }, 'flags')}
            placeholder="f01, -f02"
            options={scenario.flags
              .filter((flag) => flag.id.trim())
              .map((flag) => [flag.id, describe(flag.id, flag.text)])}
          />
          <ListPickerField
            label="パラメーター"
            help="effects.params"
            pickerLabel="パラメーターを効果に追加"
            value={e.params}
            onChange={(params) => setEffects({ params }, 'params')}
            placeholder="p01:1, p02:@5"
            options={scenario.params
              .filter((param) => param.id.trim())
              .map((param) => [`${param.id}:1`, `${describe(param.id, param.text)}（1増やす）`])}
          />
          <Field label="実績" help="effects.result">
            {(id) => (
              <>
                <input
                  id={id}
                  value={e.result ?? ''}
                  onChange={(event) => setEffects({ result: event.target.value }, 'result')}
                  placeholder="r01"
                />
                <Picker
                  label="実績"
                  pickerLabel="実績を効果に設定"
                  options={scenario.results
                    .filter((result) => result.id.trim())
                    .map((result) => [
                      result.id,
                      `${describe(result.name || result.id, result.text)}${result.name ? `（${result.id}）` : ''}`,
                    ])}
                  onSelect={(result) => setEffects({ result }, 'result')}
                />
              </>
            )}
          </Field>
          <TextField
            label="HP"
            help="effects.hp"
            value={e.hp}
            onChange={(v) => setEffects({ hp: toValue(v) as never }, 'hp')}
            placeholder="-5 / -5..-1 / full"
          />
          <TextField
            label="MP"
            help="effects.mp"
            value={e.mp}
            onChange={(v) => setEffects({ mp: toValue(v) as never }, 'mp')}
            placeholder="-5 / full / half"
          />
          {(['str', 'int', 'dex', 'krm'] as const).map((k) => (
            <TextField
              key={k}
              label={k.toUpperCase()}
              help={`effects.${k}`}
              value={e[k]}
              onChange={(v) => setEffects({ [k]: toValue(v) }, k)}
              placeholder="1 / @5 / full"
            />
          ))}
          {(['free1', 'free2', 'free3'] as const).map((k) => (
            <TextField
              key={k}
              label={k.toUpperCase()}
              help={`effects.${k}`}
              value={e[k]}
              onChange={(v) => setEffects({ [k]: toValue(v) }, k)}
              placeholder="1 / @5 / -3..-1"
            />
          ))}
          <StarsField value={e.stars} onChange={(stars) => setEffects({ stars }, 'stars')} />
          <SelectField
            label="状態異常"
            help="effects.state"
            value={e.state}
            options={STATE_OPTIONS}
            onChange={(v) => setEffects({ state: v }, 'state')}
          />
        </div>
        <div className="pg-grid">
          {(['hp', 'mp', 'str', 'int', 'dex', 'krm'] as const).map((k) => (
            <TextField
              key={k}
              label={`${k.toUpperCase()} の最大値・初期値`}
              help="effects.max"
              value={e.max?.[k]}
              onChange={(v) => setMax(k, v)}
              placeholder="10 / 1..5"
            />
          ))}
        </div>
      </section>

      <section className="pg-section">
        <h3>そのほか</h3>
        <div className="pg-grid">
          <ListPickerField
            label="敵"
            help="scene.enemies"
            pickerLabel="敵を差し込む"
            value={scene.enemies}
            onChange={(enemies) =>
              set({ enemies: enemies.length ? enemies : undefined }, 'enemies')
            }
            placeholder="m01, m02"
            options={scenario.enemies
              .filter((enemy) => enemy.id.trim())
              .map((enemy) => [enemy.id, `${describe(enemy.name, enemy.text)}（${enemy.id}）`])}
            hint={scenario.enemies.length ? undefined : '敵は「定義」の「敵」で作ります'}
          />
          <SelectField
            label="エンディング"
            help="scene.end"
            value={scene.end}
            options={END_OPTIONS}
            onChange={(v) => set({ end: (v || undefined) as Scene['end'] }, 'end')}
          />
          <TextField
            label="続編（シナリオ ID）"
            help="scene.nexts"
            value={fromList(scene.nexts)}
            onChange={(v) => set({ nexts: toList(v).length ? toList(v) : undefined }, 'nexts')}
          />
          <TextField
            label="BGM"
            help="scene.bgm"
            value={scene.bgm}
            onChange={(v) => set({ bgm: v === '' ? undefined : v }, 'bgm')}
            placeholder="@field05"
          />
          <label className="pg-check">
            <input
              type="checkbox"
              aria-label="シーンBGMを通常曲に戻す"
              checked={scene.bgm === ''}
              onChange={(event) => set({ bgm: event.target.checked ? '' : undefined }, 'bgm')}
            />
            通常曲に戻す
          </label>
          <TextField
            label="効果音"
            help="scene.se"
            value={scene.se}
            onChange={(v) => set({ se: v }, 'se')}
          />
          <TextField
            label="戦闘ルールのシーン"
            help="scene.rule"
            value={scene.rule}
            onChange={(v) => set({ rule: v }, 'rule')}
          />
          <TextField
            label="ダイス"
            help="scene.dice"
            value={scene.dice}
            onChange={(v) => set({ dice: v }, 'dice')}
            placeholder="6:2（6面を2個）"
          />
          <TextField
            label="フロー図の色"
            help="scene.editor.color"
            value={scene.editor?.color}
            onChange={(v) =>
              set(
                { editor: { ...scene.editor, color: v || undefined } as Scene['editor'] },
                'color',
              )
            }
            placeholder="#c0473a"
          />
          <Field label="共通フッター" help="scene.excludeFooter">
            {(id) => (
              <label className="pg-check">
                <input
                  id={id}
                  type="checkbox"
                  checked={Boolean(scene.excludeFooter)}
                  onChange={(ev) =>
                    set({ excludeFooter: ev.target.checked || undefined }, 'excludeFooter')
                  }
                />
                このシーンには付けない
              </label>
            )}
          </Field>
        </div>
      </section>

      <div className="pg-danger">
        <button
          type="button"
          onClick={onDelete}
          disabled={scene.id === '0'}
          title={scene.id === '0' ? 'シーン 0 は冒険の始まりなので消せません' : undefined}
        >
          このシーンを削除
        </button>
      </div>
    </div>
  );
}

function ListPickerField({
  label,
  help,
  pickerLabel,
  value,
  onChange,
  placeholder,
  options,
  hint,
}: {
  label: string;
  help: string;
  pickerLabel: string;
  value: readonly string[] | undefined;
  onChange: (value: string[]) => void;
  placeholder: string;
  options: readonly (readonly [string, string])[];
  hint?: string | undefined;
}) {
  return (
    <Field label={label} help={help} hint={hint}>
      {(id) => (
        <>
          <input
            id={id}
            value={fromList(value)}
            onChange={(event) => onChange(toList(event.target.value))}
            placeholder={placeholder}
          />
          <Picker
            label={label}
            pickerLabel={pickerLabel}
            options={options}
            onSelect={(token) => onChange([...(value ?? []), token])}
          />
        </>
      )}
    </Field>
  );
}

function Picker({
  label,
  pickerLabel,
  options,
  onSelect,
}: {
  label: string;
  pickerLabel: string;
  options: readonly (readonly [string, string])[];
  onSelect: (value: string) => void;
}) {
  return (
    <div className="pg-toolbar">
      <select
        aria-label={pickerLabel}
        value=""
        disabled={options.length === 0}
        onChange={(event) => {
          if (event.target.value) onSelect(event.target.value);
        }}
      >
        <option value="">{label}を選択…</option>
        {options.map(([token, text], index) => (
          <option key={`${token}:${index}`} value={token} title={token}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

type Kind = 'go' | 'random' | 'jump' | 'answer';

interface ChoiceDestination {
  id: string;
  labels: string[];
  summary: string;
  reason: string | null;
}

function choiceDestinationEntries(choice: Choice): { id: string; label: string }[] {
  if ('kind' in choice) {
    return choice.kind === 'jump'
      ? choice.allow.map((id) => ({ id, label: '' }))
      : [
          { id: choice.to, label: '正解' },
          { id: choice.else, label: '不正解' },
        ];
  }
  return choice.to.map((id) => ({ id, label: '' }));
}

function findPreviousScenes(scenario: Scenario, sceneId: string): Scene[] {
  const predecessors = new Map<string, Scene>();
  for (const candidate of scenario.scenes) {
    if (
      candidate.id === sceneId ||
      candidate.id === BACK_SCENE_ID ||
      predecessors.has(candidate.id)
    ) {
      continue;
    }
    if (
      candidate.choices.some((choice) =>
        choiceDestinationEntries(choice).some((destination) => destination.id === sceneId),
      )
    ) {
      predecessors.set(candidate.id, candidate);
    }
  }
  return [...predecessors.values()];
}

function choiceDestinations(choice: Choice, scenario: Scenario): ChoiceDestination[] {
  const entries = choiceDestinationEntries(choice);
  const destinations = new Map<string, ChoiceDestination>();
  const scenes = new Map<string, Scene>();
  for (const scene of scenario.scenes) {
    if (!scenes.has(scene.id)) scenes.set(scene.id, scene);
  }
  for (const { id, label } of entries) {
    const existing = destinations.get(id);
    if (existing) {
      if (label) existing.labels.push(label);
      continue;
    }
    const scene = scenes.get(id);
    const reason = !id.trim()
      ? '移動先が入力されていません。'
      : id === BACK_SCENE_ID
        ? '「戻る」はプレイ中に移動先が決まるため、編集画面からは開けません。'
        : !scene
          ? `移動先のシーン「${id}」がありません。`
          : null;
    destinations.set(id, {
      id,
      labels: label ? [label] : [],
      summary: scene?.summary || '（サマリーなし）',
      reason,
    });
  }
  return [...destinations.values()];
}

function ChoiceDestinationDialog({
  destinations,
  onClose,
  onSelect,
}: {
  destinations: ChoiceDestination[];
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div className="pg-dialog-backdrop" onClick={onClose}>
      <section
        className="pg-dialog pg-choice-destination-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-choice-destination-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header className="pg-dialog-head">
          <h2 id="pg-choice-destination-title">移動先を選択</h2>
          <span className="pg-spacer" />
          <button type="button" ref={closeButton} onClick={onClose}>
            閉じる
          </button>
        </header>
        <div className="pg-dialog-body">
          <ul className="pg-scene-search-results">
            {destinations.map((destination) => (
              <li key={destination.id}>
                <button
                  type="button"
                  disabled={destination.reason !== null}
                  onClick={() => onSelect(destination.id)}
                >
                  <strong>
                    {destination.labels.length > 0 && `${destination.labels.join('・')}：`}
                    {destination.id.trim() ? `§${destination.id}` : '（未入力）'}
                    {!destination.reason && `：${destination.summary}`}
                  </strong>
                  {destination.reason && <span>{destination.reason}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

function PreviousSceneDialog({
  scenes,
  onClose,
  onSelect,
}: {
  scenes: Scene[];
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div className="pg-dialog-backdrop" onClick={onClose}>
      <section
        className="pg-dialog pg-previous-scene-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pg-previous-scene-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header className="pg-dialog-head">
          <h2 id="pg-previous-scene-title">前のシーンを選択</h2>
          <span className="pg-spacer" />
          <button type="button" ref={closeButton} onClick={onClose}>
            閉じる
          </button>
        </header>
        <div className="pg-dialog-body">
          <ul className="pg-scene-search-results">
            {scenes.map((scene) => (
              <li key={scene.id}>
                <button type="button" onClick={() => onSelect(scene.id)}>
                  <strong>
                    §{scene.id}：{scene.summary || '（サマリーなし）'}
                  </strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

const KIND_LABELS: Record<Kind, string> = {
  go: '通常',
  random: 'ランダム',
  jump: '番号入力',
  answer: '文字入力',
};

function kindOf(c: Choice): Kind {
  if ('kind' in c) return c.kind;
  return c.to.length > 1 ? 'random' : 'go';
}

function ChoiceEditor({
  scenario,
  choice,
  navigationNotice,
  onNavigate,
  collapsed,
  dropPosition,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  onToggle,
  onChange,
  onMove,
  onRemove,
}: {
  scenario: Scenario;
  choice: Choice;
  navigationNotice: string | null;
  onNavigate: () => void;
  collapsed: boolean;
  dropPosition: 'before' | 'after' | null;
  onDragStart: (event: DragEvent<HTMLSpanElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onToggle: () => void;
  onChange: (c: Choice) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const kind = kindOf(choice);
  const sceneIds = scenario.scenes.map((s) => s.id);
  const label = 'label' in choice ? choice.label : '';
  const destination =
    'kind' in choice
      ? choice.kind === 'jump'
        ? fromList(choice.allow)
        : `正解: ${choice.to || '—'} / 不正解: ${choice.else || '—'}`
      : fromList(choice.to);
  const condition =
    'if' in choice
      ? typeof choice.if === 'string'
        ? choice.if
        : choice.if
          ? JSON.stringify(choice.if)
          : ''
      : '';
  const setKind = (k: Kind) => {
    const target =
      'kind' in choice ? (choice.kind === 'jump' ? choice.allow[0] : choice.to) : choice.to[0];
    const t = target ?? sceneIds[0] ?? '0';
    if (k === 'jump') onChange({ kind: 'jump', allow: [t] });
    else if (k === 'answer') onChange({ kind: 'answer', answer: '', to: t, else: t });
    else
      onChange({
        label: 'label' in choice ? choice.label : '次へ',
        to: k === 'random' ? [t, t] : [t],
      });
  };

  return (
    <div
      className={`pg-choice${dropPosition ? ` is-drop-${dropPosition}` : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="pg-choice-head">
        {collapsed ? (
          <>
            <span
              className="pg-choice-drag"
              draggable
              aria-hidden="true"
              title="ドラッグして並べ替え"
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            >
              ⋮⋮
            </span>
            <div
              className="pg-choice-summary"
              role="button"
              tabIndex={0}
              aria-label={`${KIND_LABELS[kind]}、文言: ${label || 'なし'}、遷移先: ${destination || 'なし'}、条件: ${condition || 'なし'}。Enter または Space で移動先を開く`}
              title="ダブルクリックまたは Enter／Space で移動先を開く"
              onDoubleClick={(event) => {
                event.currentTarget.focus();
                onNavigate();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onNavigate();
                }
              }}
            >
              <strong>{KIND_LABELS[kind]}</strong>
              <span title={`文言: ${label || '—'}`}>文言: {label || '—'}</span>
              <span title={`遷移先: ${destination || '—'}`}>遷移先: {destination || '—'}</span>
              <span title={`条件: ${condition || '—'}`}>条件: {condition || '—'}</span>
            </div>
          </>
        ) : (
          <>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as Kind)}
              aria-label="選択肢の種類"
            >
              <option value="go">通常</option>
              <option value="random">ランダム</option>
              <option value="jump">番号入力</option>
              <option value="answer">文字入力</option>
            </select>
            <HelpButton topic="choice.kind" />
            <span className="pg-spacer" />
          </>
        )}
        <button type="button" onClick={() => onMove(-1)} aria-label="上へ">
          ↑
        </button>
        <button type="button" onClick={() => onMove(1)} aria-label="下へ">
          ↓
        </button>
        <button type="button" onClick={onRemove} aria-label="この選択肢を削除">
          ✕
        </button>
        <button type="button" onClick={onToggle} aria-expanded={!collapsed}>
          {collapsed ? '開く' : '折り畳み'}
        </button>
      </div>
      {navigationNotice && (
        <p className="pg-hint" role="status">
          {navigationNotice}
        </p>
      )}
      {!collapsed && (
        <>
          {'kind' in choice && choice.kind === 'jump' ? (
            <TextField
              label="移動できる番号"
              help="choice.jump"
              value={fromList(choice.allow)}
              onChange={(v) => onChange({ ...choice, allow: toList(v) })}
              wide
            />
          ) : 'kind' in choice && choice.kind === 'answer' ? (
            <div className="pg-grid">
              <TextField
                label="正解"
                help="choice.answer"
                value={choice.answer}
                onChange={(v) => onChange({ ...choice, answer: v })}
              />
              <TextField
                label="正解のとき"
                help="choice.answer"
                value={choice.to}
                onChange={(v) => onChange({ ...choice, to: v })}
              />
              <TextField
                label="不正解のとき"
                help="choice.answer"
                value={choice.else}
                onChange={(v) => onChange({ ...choice, else: v })}
              />
            </div>
          ) : (
            <>
              <div className="pg-grid">
                <TextField
                  label="文言"
                  help="choice.label"
                  value={choice.label}
                  onChange={(v) => onChange({ ...choice, label: v })}
                  wide
                />
                <TextField
                  label={kind === 'random' ? '遷移先（ランダム）' : '遷移先'}
                  help="choice.to"
                  value={fromList(choice.to)}
                  onChange={(v) => onChange({ ...choice, to: toList(v).length ? toList(v) : [''] })}
                />
                {kind === 'random' && (
                  <TextField
                    label="結果を保持する日数"
                    help="choice.randomCacheDays"
                    value={choice.randomCacheDays}
                    onChange={(v) =>
                      onChange({
                        ...choice,
                        randomCacheDays: Number(v) > 0 ? Number(v) : undefined,
                      } as Choice)
                    }
                  />
                )}
              </div>
              <ConditionField
                scenario={scenario}
                value={
                  typeof choice.if === 'string'
                    ? choice.if
                    : choice.if
                      ? JSON.stringify(choice.if)
                      : ''
                }
                onChange={(v) => onChange({ ...choice, if: v === '' ? undefined : v } as Choice)}
              />
              <TextField
                label="選んだときに唱える魔法（星を消費）"
                help="choice.cast"
                value={fromList(choice.cast)}
                onChange={(v) =>
                  onChange({ ...choice, cast: toList(v).length ? toList(v) : undefined })
                }
                placeholder="HEAL"
                wide
              />
            </>
          )}
          <TextField
            label="選択肢の前に出す文章"
            help="choice.before"
            value={choice.before}
            onChange={(v) => onChange({ ...choice, before: v || undefined } as Choice)}
            wide
          />
        </>
      )}
    </div>
  );
}

/** 差し込み候補の表示名。「名前（説明）」の形にする */
function describe(name: string, text: string | undefined): string {
  const t = text?.replace(/\s+/g, ' ').trim();
  if (!t) return name;
  return `${name}（${t.length > 30 ? `${t.slice(0, 30)}…` : t}）`;
}

const CONDITION_STAT_NAMES: Record<StatKey, string> = {
  hp: 'HP',
  mp: 'MP',
  str: 'STR',
  int: 'INT',
  dex: 'DEX',
  krm: 'KRM',
  free1: 'FREEI',
  free2: 'FREEII',
  free3: 'FREEIII',
};

/** 表示条件の入力欄。旧 Playground の条件ビルダーのように、項目を選んで差し込める */
function ConditionField({
  scenario,
  value,
  onChange,
}: {
  scenario: Scenario;
  value: string;
  onChange: (v: string) => void;
}) {
  const parsed =
    value.trim() === ''
      ? null
      : value.trim().startsWith('{')
        ? { ok: true as const }
        : parseCondition(value, {
            flags: scenario.flags.map((f) => f.id),
            items: scenario.items.map((i) => i.id),
          });
  const add = (token: string) => {
    if (!token) return;
    const v = value.trim();
    onChange(v === '' || /[&|!(]$/.test(v) ? v + token : `${v}&${token}`);
  };
  const groups: [string, (string | [token: string, label: string])[]][] = [
    ['フラグ', scenario.flags.map((f) => [f.id, describe(f.id, f.text)])],
    ['アイテム', scenario.items.map((i) => [i.id, describe(i.name || i.id, i.text)])],
    [
      '実績',
      scenario.meta.id
        ? scenario.results.map((r) => [`${r.id}:${scenario.meta.id}`, describe(r.id, r.name)])
        : [],
    ],
    [
      'パラメーター',
      scenario.params.flatMap((p) => [
        [`${p.id}:@0`, `${describe(p.id, p.text)}（数値が0）`],
        [`${p.id}:0`, `${describe(p.id, p.text)}（数値が0以上）`],
        [`${p.id}:値`, `${describe(p.id, p.text)}（文字列が「値」）`],
      ]),
    ],
    ['魔法', MAGIC_NAMES.map((m) => `m${m}`)],
    [
      '星',
      [
        ['s10', '星の合計が10以上'],
        ['s1:0:0:0:0:0:0', '月の星が1以上'],
      ],
    ],
    [
      '能力値',
      STAT_KEYS.flatMap((key) => {
        const name = CONDITION_STAT_NAMES[key];
        return [
          [`o${name}10`, `${name}が10以上`],
          [`o${name}10+`, `${name}が10超`],
          [`o${name}10-`, `${name}が10未満`],
          [`o${name}11-`, `${name}が10以下`],
          [`o${name}10&o${name}11-`, `${name}が10`],
        ];
      }),
    ],
    [
      '基本情報',
      [
        'xFIGHTER',
        'xWIZARD',
        'xDWARF',
        'xELF',
        'xMALE',
        'xFEMALE',
        'xYOUNG',
        'xADULT',
        'xOLD',
        'xPOISON',
        'xFROZEN',
        'xSTONE',
        'xCURSE',
        'xFORGET',
      ],
    ],
    ['経過シーン数', [['e30', '30以上']]],
    ['その他', [['q01', '未定義 ID（フラグ／アイテム互換）']]],
    [
      '関数',
      CONDITION_FUNCTIONS.map(
        (f) =>
          ({
            rand: 'fn:rand(50)',
            include: 'fn:include(2,f01,f02)',
            range: 'fn:range(str,5,10)',
            cycle: 'fn:cycle(30,10,1)',
          })[f],
      ),
    ],
  ];
  return (
    <Field
      label="表示条件"
      help="choice.if"
      wide
      hint={
        parsed === null ? undefined : parsed.ok ? (
          <span className="pg-ok">✓ 条件として読めます</span>
        ) : (
          <span className="pg-error">{parsed.error}</span>
        )
      }
    >
      {(id) => (
        <>
          <input
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="f01&!i01"
            spellCheck={false}
          />
          <div className="pg-toolbar">
            {['&', '|', '!', '('].map((op) => (
              <button key={op} type="button" onClick={() => onChange(value + op)}>
                {op}
              </button>
            ))}
            <button type="button" onClick={() => onChange(value + ')')}>
              )
            </button>
            {groups.map(([label, tokens]) => (
              <select
                key={label}
                value=""
                onChange={(e) => add(e.target.value)}
                aria-label={`${label}を差し込む`}
                disabled={tokens.length === 0}
              >
                <option value="">{label}…</option>
                {tokens.map((t) => {
                  const [token, text] = typeof t === 'string' ? [t, t] : t;
                  return (
                    <option key={token} value={token} title={token}>
                      {text}
                    </option>
                  );
                })}
              </select>
            ))}
          </div>
        </>
      )}
    </Field>
  );
}
