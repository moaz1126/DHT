import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const ibmPlexArabic = localFont({
  src: [
    { path: './fonts/IBMPlexSansArabic-Regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/IBMPlexSansArabic-Medium.ttf', weight: '500', style: 'normal' },
    { path: './fonts/IBMPlexSansArabic-SemiBold.ttf', weight: '600', style: 'normal' },
    { path: './fonts/IBMPlexSansArabic-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-ibm-arabic',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'DHT – Digital Health Twin | Hospital Portal',
  description: 'Monitor your patients with AI-powered health insights',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={ibmPlexArabic.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
