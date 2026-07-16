export const siteConfig = {
  name: 'learn-backend',
  description: 'learn-backend — built with next-op-cli',
  url: process.env.NEXTAUTH_URL ?? 'http://localhost:3000',
  nav: [{ title: 'SQL Practice Hub', href: '/practice' }],
} as const;

export type SiteConfig = typeof siteConfig;
