import type { GameState } from '@stext/core';
import { useEffect, useRef, useState } from 'react';
import { loadPreviewSave, writePreviewSave, type PreviewSave } from './store-persistence.js';

export function PreviewSaveDialog({
  projectId,
  scenarioJson,
  state,
  onLoad,
  onClose,
}: {
  projectId: string;
  scenarioJson: string;
  state?: GameState;
  onLoad: (state: GameState) => void;
  onClose: () => void;
}) {
  const [save, setSave] = useState<PreviewSave | null>(null);
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLElement>(null);
  const busyRef = useRef(true);

  useEffect(() => {
    let active = true;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!busyRef.current) onClose();
      } else if (event.key === 'Tab' && dialog.current) {
        const elements = Array.from(
          dialog.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
        );
        if (!elements.length) return;
        const first = elements[0]!;
        const last = elements[elements.length - 1]!;
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === dialog.current)
        ) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === dialog.current) {
          event.preventDefault();
          first.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    void loadPreviewSave(projectId).then(
      (loaded) => {
        if (active) {
          setSave(loaded);
          setReady(true);
          setBusy(false);
          busyRef.current = false;
        }
      },
      (cause: unknown) => {
        if (active) {
          setError(
            `セーブデータを読み込めません：${cause instanceof Error ? cause.message : String(cause)}`,
          );
          setBusy(false);
          busyRef.current = false;
        }
      },
    );
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
      opener?.focus();
    };
  }, [projectId, onClose]);

  const update = async (next: PreviewSave | null) => {
    setBusy(true);
    busyRef.current = true;
    setError(null);
    try {
      await writePreviewSave(projectId, next, save);
      setSave(next);
    } catch (cause) {
      setError(
        `セーブデータを更新できません：${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  };

  const load = () => {
    if (!save) return;
    const warning =
      save.scenarioJson !== scenarioJson
        ? 'シナリオが保存時から変更されているため、セーブデータが古い可能性があります。\n'
        : '';
    if (
      !window.confirm(
        `${warning}このデータをロードします。現在の試遊状態は置き換わります。よろしいですか？`,
      )
    )
      return;
    try {
      onLoad(save.state);
      onClose();
    } catch (cause) {
      setError(`ロードできません：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  };

  return (
    <div className="pg-dialog-backdrop">
      <section
        ref={dialog}
        className="pg-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-save-title"
        tabIndex={-1}
      >
        <header className="pg-dialog-head">
          <h2 id="preview-save-title">試遊のセーブ／ロード</h2>
          <span className="pg-spacer" />
          <button type="button" onClick={onClose} disabled={busy}>
            閉じる
          </button>
        </header>
        <div className="pg-dialog-body">
          <p>
            ロードすると戦闘中の敵やダイス、戦利品の取得状態は初期化されます。取得済みの戦利品は持ち物に残り、再取得できる場合があります。
          </p>
          {error && (
            <p className="pg-error" role="alert">
              {error}
            </p>
          )}
          {busy ? (
            <p>処理中…</p>
          ) : ready ? (
            <>
              <p>
                {save
                  ? `${new Date(save.savedAt).toLocaleString('ja-JP')} · ${save.state.chara.name} · 節 ${String(save.state.scene)}`
                  : '空き'}
              </p>
              <div className="pg-dialog-actions">
                {state && !state.isEnded && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!save || window.confirm('セーブデータを上書きしますか？'))
                        void update({
                          projectId,
                          savedAt: new Date().toISOString(),
                          scenarioJson,
                          state,
                        });
                    }}
                  >
                    セーブ
                  </button>
                )}
                <button type="button" disabled={!save} onClick={load}>
                  ロード
                </button>
                {save && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('セーブデータを削除しますか？')) void update(null);
                    }}
                  >
                    削除
                  </button>
                )}
              </div>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
