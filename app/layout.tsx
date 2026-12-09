import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Inter, Playfair_Display } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair' });

export const metadata: Metadata = {
  title: 'Mark & Cruze | Events',
  description: 'Fitness, sports and special events by Mark & Cruze.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body>
        <header className="site-header border-b border-white/10">
          <div className="shell flex flex-wrap items-center justify-between gap-3 py-4">
            <Link href="/" aria-label="Mark & Cruze home">
              <Image src="/logo.png" width={60} height={60} alt="Mark & Cruze" className="logo" />
            </Link>
            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-4 text-sm sm:gap-6">
              <Link href="/">Home</Link>
              <Link href="/#events">Events</Link>
              <Link href="/#contact">Contact</Link>
            </nav>
            <Link className="button" href="/#events">Upcoming Events</Link>
          </div>
        </header>
        {children}
        <footer id="contact" className="site-footer border-t border-white/10">
          <div className="shell flex flex-wrap items-center justify-between gap-5 py-8 text-sm text-muted">
            <Image src="/logo.png" width={60} height={60} alt="Mark & Cruze" className="logo" />
            <a href="https://www.instagram.com/mark_cruze_3131/">@mark_cruze_3131</a>
            <span>Contact details coming soon</span>
            <span>© {new Date().getFullYear()} Mark &amp; Cruze</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
