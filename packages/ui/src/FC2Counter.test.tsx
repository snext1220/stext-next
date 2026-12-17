// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { FC2Counter } from './FC2Counter.js';

it('moves the parser-loaded counter into its screen location and restores it on unmount', () => {
  const source = document.createElement('span');
  source.id = 'fc2-counter-source';
  document.body.append(source);
  const { container, unmount } = render(<FC2Counter />);

  expect(container.querySelector('.fc2-counter')?.contains(source)).toBe(true);
  expect(source.classList.contains('fc2-counter-active')).toBe(true);

  unmount();
  expect(document.body.contains(source)).toBe(true);
  expect(source.classList.contains('fc2-counter-active')).toBe(false);
  source.remove();
});
