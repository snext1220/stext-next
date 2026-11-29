// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerResponse } from '../scenarioZip.worker.js';
import { Merge } from './Merge.js';

class MockWorker {
  static current: MockWorker;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror = null;
  postMessage = vi.fn();
  terminate = vi.fn();

  constructor() {
    MockWorker.current = this;
  }

  send(data: WorkerResponse) {
    act(() => this.onmessage?.(new MessageEvent('message', { data })));
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('分冊シナリオ分割・統合所', () => {
  it('requires explicit confirmation before creating an output with conflicts', () => {
    vi.stubGlobal('Worker', MockWorker);
    render(<Merge />);
    fireEvent.click(screen.getByRole('button', { name: '統合' }));
    fireEvent.change(screen.getByLabelText('分冊ZIPを2件以上選択'), {
      target: { files: [new File(['a'], 'a.zip'), new File(['b'], 'b.zip')] },
    });
    const worker = MockWorker.current;
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    worker.send({
      type: 'inspected',
      summaries: [],
      conflicts: [{ description: '先頭を採用', details: ['a', 'b'] }],
      mergeIssues: [],
      mergeErrors: false,
    });
    const create = screen.getByRole('button', { name: '統合ZIPを作成' });
    expect((create as HTMLButtonElement).disabled).toBe(true);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('警告と競合の採用候補を確認しました'));
    fireEvent.click(create);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'merge' });
    fireEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(worker.terminate).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '統合ZIPを作成' })).toBeNull();
  });

  it('does not allow output when the merged scenario has errors', () => {
    vi.stubGlobal('Worker', MockWorker);
    render(<Merge />);
    fireEvent.click(screen.getByRole('button', { name: '統合' }));
    fireEvent.change(screen.getByLabelText('分冊ZIPを2件以上選択'), {
      target: { files: [new File(['a'], 'a.zip'), new File(['b'], 'b.zip')] },
    });
    MockWorker.current.send({
      type: 'inspected',
      summaries: [],
      conflicts: [],
      mergeIssues: ['エラー: 遷移先がありません'],
      mergeErrors: true,
    });
    expect(
      (screen.getByRole('button', { name: '統合ZIPを作成' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(MockWorker.current.postMessage).toHaveBeenCalledTimes(1);
  });
});
