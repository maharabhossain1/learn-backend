import type { Metadata } from 'next';
import { IBM_Plex_Sans, JetBrains_Mono } from 'next/font/google';

import '@/app/globals.css';

import { SearchDialog } from '@/components/features/search/search-dialog';

const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-plex',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'learn-backend',
    template: `%s | learn-backend`,
  },
  description: 'Interactive, visual backend engineering curriculum — networking first.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plex.variable} ${jetbrains.variable} h-full dark`}>
      <body className="min-h-full">
        {children}
        <SearchDialog />
      </body>
    </html>
  );
}
