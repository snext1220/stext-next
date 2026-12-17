import { useEffect, useRef } from 'react';

export function FC2Counter() {
  const target = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const source = document.getElementById('fc2-counter-source');
    const destination = target.current;
    if (!source || !destination)
      throw new Error('FC2 counter source or destination is missing from the page');

    destination.append(source);
    source.classList.add('fc2-counter-active');
    return () => {
      document.body.append(source);
      source.classList.remove('fc2-counter-active');
    };
  }, []);

  return <span className="fc2-counter" aria-hidden="true" ref={target} />;
}
