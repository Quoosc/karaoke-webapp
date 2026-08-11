import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Karaoke Webapp',
    template: '%s · Karaoke Webapp',
  },
  description: 'Không gian karaoke và dịch vụ dành cho những buổi gặp gỡ đáng nhớ.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
