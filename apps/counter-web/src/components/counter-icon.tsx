import type { SVGProps } from 'react';

const paths = {
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6',
  rooms: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  receipt: 'M5 3l2 2 3-2 2 2 2-2 3 2 2-2v18l-2-2-3 2-2-2-2 2-3-2-2 2ZM9 9h6m-6 4h6m-6 4h3',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4Zm0 0 9 4 9-4m-9 4v10m-5-16 9 4',
  user: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm2 0V7a4 4 0 0 1 8 0v3m-4 5v2',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Zm10-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  eyeOff:
    'm3 3 18 18M9 6.5c1-.3 2-.5 3-.5 6 0 10 6 10 6a15 15 0 0 1-3 3m-3 2.3c-1.2.5-2.6.7-4 .7-6 0-10-6-10-6a17 17 0 0 1 4-4',
  check: 'm5 12 4 4L19 6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  chart: 'M4 4v16h16M8 16v-4m4 4V8m4 8v-6',
  sliders: 'M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4',
  logout: 'M10 4H4v16h6m4-12 4 4-4 4m-6-4h12',
  menu: 'M4 6h16M4 12h16M4 18h16',
  sparkle: 'M12 2l2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3Z',
  tool: 'M20 7a5 5 0 0 1-6 6l-6 7 a2 2 0 0 1-3-3l7-6a5 5 0 0 1 6-6l-3 3 2 2Z',
};

export type CounterIconName = keyof typeof paths;

export function CounterIcon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: CounterIconName }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  );
}
