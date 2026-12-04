// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SceneActionInputs } from './SceneActionInputs.js';

afterEach(cleanup);

it('uses parameter names and falls back to IDs when names are missing', () => {
  render(
    <SceneActionInputs
      inputs={[
        { param: 'p01', value: '0' },
        { param: 'p02', value: '0' },
        { param: 'p03', value: '0' },
        { param: 'p04', value: '0' },
      ]}
      params={[{ id: 'p01', text: '暗号' }, { id: 'p02' }, { id: 'p03', text: '' }]}
      prefix="test"
      onParamChange={vi.fn()}
    />,
  );
  expect(screen.getByRole('textbox', { name: '暗号' })).toBeTruthy();
  expect(screen.getByRole('textbox', { name: 'パラメーター p02' })).toBeTruthy();
  expect(screen.getByRole('textbox', { name: 'パラメーター p03' })).toBeTruthy();
  expect(screen.getByRole('textbox', { name: 'パラメーター p04' })).toBeTruthy();
});
