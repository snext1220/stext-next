import { useEffect, useRef, useState } from 'react';
import type { WorkerResponse } from '../scenarioZip.worker.js';

type Inspection = Extract<WorkerResponse, { type: 'inspected' }>;
type Output = Extract<WorkerResponse, { type: 'output' }>;

export function Merge() {
  const [mode, setMode] = useState<'split' | 'merge'>('split');
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [output, setOutput] = useState<Output | null>(null);
  const [boundaries, setBoundaries] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const reset = () => {
    worker.current?.terminate();
    worker.current = null;
    setInspection(null);
    setOutput(null);
    setConfirmed(false);
    setProgress('');
    setError('');
  };

  const inspect = (files: File[]) => {
    reset();
    if (!files.length) return;
    const next = new Worker(new URL('../scenarioZip.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.current = next;
    next.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'progress') setProgress(message.message);
      else if (message.type === 'inspected') {
        setInspection(message);
        setProgress('');
      } else if (message.type === 'output') {
        setOutput(message);
        setProgress('');
      } else {
        setError(message.message);
        setProgress('');
      }
    };
    next.onerror = (event) => {
      setError(`処理を続けられません: ${event.message}`);
      setProgress('');
      next.terminate();
      worker.current = null;
      setInspection(null);
    };
    setProgress('ZIPを読み込んでいます');
    next.postMessage({ type: 'inspect', files, mode });
  };

  const execute = () => {
    setError('');
    setOutput(null);
    setProgress(mode === 'split' ? '分割しています' : '統合しています');
    worker.current?.postMessage(
      mode === 'split' ? { type: 'split', boundaries } : { type: 'merge' },
    );
  };

  const download = (file: Output['files'][number]) => {
    const url = URL.createObjectURL(file.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const needsConfirmation =
    !!inspection &&
    mode === 'merge' &&
    (inspection.conflicts.length > 0 || inspection.mergeIssues.length > 0);

  return (
    <div>
      <div className="eyebrow">Scenario tools</div>
      <h1>分冊シナリオ分割・統合所</h1>
      <p className="lede">
        大きなシナリオを分冊に分けて編集し、完成後に一つのZIPに統合します。
        ファイルはこの端末内だけで処理し、送信・保存しません。
      </p>
      <p>
        分冊ZIPを展開し、Playgroundでscenario.jsonを開いて素材を登録してください。
        登録しない素材はPlaygroundから再出力するZIPには含まれません。
      </p>
      <p>
        全体定義や素材の変更は先頭分冊で行い、削除は全分冊に反映してください。
        分冊間の参照は統合後に検査します。
      </p>
      <div className="end-actions">
        <button
          type="button"
          className={`btn ${mode === 'split' ? '' : 'ghost'}`}
          aria-pressed={mode === 'split'}
          onClick={() => {
            reset();
            setMode('split');
          }}
        >
          分割
        </button>
        <button
          type="button"
          className={`btn ${mode === 'merge' ? '' : 'ghost'}`}
          aria-pressed={mode === 'merge'}
          onClick={() => {
            reset();
            setMode('merge');
          }}
        >
          統合
        </button>
        <button type="button" className="btn ghost" onClick={reset}>
          リセット
        </button>
      </div>
      <p>
        ZIPは1件あたり64 MiB、合計256 MiBまで。統合は最大32分冊、エントリーは合計4096件までです。
      </p>
      <label>
        {mode === 'split' ? '全体ZIPを選択' : '分冊ZIPを2件以上選択'}
        <input
          key={mode}
          type="file"
          accept=".zip,application/zip"
          multiple={mode === 'merge'}
          disabled={!!progress}
          onChange={(event) => {
            inspect(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
      </label>
      {progress && <p role="status">{progress}</p>}
      {error && (
        <div className="error-box" role="alert" style={{ whiteSpace: 'pre-wrap' }}>
          {error}
        </div>
      )}
      {inspection && (
        <>
          <h2>入力と検査結果</h2>
          {inspection.summaries.map((item, index) => (
            <section key={`${item.name}-${index}`}>
              <h3>{item.name}</h3>
              <p>
                {item.title}（ID: {item.id}）／ シーン {item.scenes} ／ 選択肢 {item.choices} ／
                素材 {item.resources}
              </p>
              {item.issues.length ? (
                <details open={mode === 'split'}>
                  <summary>入力の指摘 {item.issues.length} 件</summary>
                  <ul>
                    {item.issues.map((issue, i) => (
                      <li key={i}>{issue}</li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p>検査の指摘はありません。</p>
              )}
            </section>
          ))}
          {mode === 'split' ? (
            <>
              <label>
                分割境界（各範囲の上限を昇順・カンマ区切りで入力）
                <input
                  type="text"
                  value={boundaries}
                  onChange={(event) => setBoundaries(event.target.value)}
                  placeholder="1200, 2999, 9000"
                  disabled={!!progress}
                />
              </label>
              {inspection.summaries.some((item) => item.conditionError) && (
                <p>解釈できない条件を修正してから分割してください。</p>
              )}
            </>
          ) : (
            <>
              <h2>統合後の検査結果</h2>
              {inspection.mergeIssues.length ? (
                <ul>
                  {inspection.mergeIssues.map((issue, i) => (
                    <li key={i}>{issue}</li>
                  ))}
                </ul>
              ) : (
                <p>検査の指摘はありません。</p>
              )}
              {!!inspection.conflicts.length && (
                <>
                  <h2>競合と採用候補</h2>
                  {inspection.conflicts.map((conflict, i) => (
                    <details key={i} open>
                      <summary>{conflict.description}</summary>
                      <ul>
                        {conflict.details.map((detail, j) => (
                          <li key={j} style={{ overflowWrap: 'anywhere' }}>
                            {detail}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </>
              )}
              {needsConfirmation && !inspection.mergeErrors && (
                <label className="readset">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                  />
                  警告と競合の採用候補を確認しました
                </label>
              )}
            </>
          )}
          <div className="end-actions">
            <button
              type="button"
              className="btn"
              onClick={execute}
              disabled={
                !!progress ||
                (mode === 'split' && inspection.summaries.some((item) => item.conditionError)) ||
                (mode === 'merge' && (inspection.mergeErrors || (needsConfirmation && !confirmed)))
              }
            >
              {mode === 'split' ? '分冊ZIPを作成' : '統合ZIPを作成'}
            </button>
          </div>
        </>
      )}
      {output && (
        <section>
          <h2>作成結果</h2>
          {output.notes.length > 0 && (
            <>
              <p>分割後の指摘（元の検査結果とは別に表示）</p>
              <ul>
                {output.notes.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </>
          )}
          <div className="end-actions">
            {output.files.map((file) => (
              <button
                type="button"
                className="btn ghost"
                key={file.name}
                onClick={() => download(file)}
              >
                {file.name} を保存
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
