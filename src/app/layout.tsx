import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SignaFlow — Digital Signage CMS',
  description: 'Platform Digital Signage Offline-First dengan Layout & Zona Dinamis',
  icons: {
    icon: '/signaflow-logo.png',
    apple: '/signaflow-logo.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
