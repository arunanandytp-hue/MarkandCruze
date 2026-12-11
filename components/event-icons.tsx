import type { Facility } from '../lib/event-details';

type IconProps = { className?: string };

const base = 'size-5 shrink-0';

export function FacilityIcon({ facility, className = base }: { facility: Facility; className?: string }) {
  switch (facility) {
    case 'parking':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <path d="M9 17V7h4a3 3 0 0 1 0 6H9" />
        </svg>
      );
    case 'food':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M16 3v18M16 3c2.5 0 4 2 4 5s-1.5 5-4 5" />
        </svg>
      );
    case 'wheelchair':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="10" cy="4.5" r="1.5" />
          <path d="M10 8v5h5l2 5h2" />
          <path d="M13 11H9.5" />
          <path d="M13.5 16.5a4.5 4.5 0 1 1-6.3-4.1" />
        </svg>
      );
    case 'medical':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="3" y="5" width="18" height="15" rx="3" />
          <path d="M8 5V3h8v2M12 9.5v6M9 12.5h6" />
        </svg>
      );
    case 'water':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 2.5s6 6.8 6 11.2a6 6 0 1 1-12 0C6 9.3 12 2.5 12 2.5Z" />
          <path d="M9.5 15.5a2.5 2.5 0 0 0 2.5 2" />
        </svg>
      );
    case 'restrooms':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="7.5" cy="5.5" r="1.5" />
          <path d="M5 10h5l-1 5v5H6v-5l-1-5Z" />
          <circle cx="16.5" cy="5.5" r="1.5" />
          <path d="M14 10h5v4h-1.5v6h-2v-6H14v-4Z" />
        </svg>
      );
    case 'cloakroom':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 7a2 2 0 1 0-2-2c0 1 2 2 2 3.5" />
          <path d="M12 8.5 3.8 14.2A1.5 1.5 0 0 0 4.7 17h14.6a1.5 1.5 0 0 0 .9-2.8L12 8.5Z" />
        </svg>
      );
    case 'seating':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 4v10h12V4" />
          <path d="M4 14h16v3H4zM6 17v3M18 17v3" />
        </svg>
      );
  }
}

export function HighlightIcon({ icon, className = 'size-5 shrink-0' }: { icon: string } & IconProps) {
  switch (icon) {
    case '🏆':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 4h12v4a6 6 0 0 1-12 0V4Z" />
          <path d="M6 6H3v2a3 3 0 0 0 3 3M18 6h3v2a3 3 0 0 1-3 3M12 14v5M8 20h8" />
        </svg>
      );
    case '🎵':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M9 18V6l10-2v12" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="16.5" cy="16" r="2.5" />
        </svg>
      );
    case '🎤':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <rect x="9" y="3" width="6" height="10" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
        </svg>
      );
    case '⚡':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
        </svg>
      );
    case '🎉':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m4 20 5.5-13L17 14.5 4 20Z" />
          <path d="M15 4v2M20 9h-2M18.5 5.5 17 7M11 3l1 2" />
        </svg>
      );
    case '⭐':
    default:
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
        </svg>
      );
  }
}

export const highlightLabels: Record<string, string> = {
  '⭐': 'Featured highlight',
  '🏆': 'Competition / Award',
  '🎵': 'Music & Vibe',
  '🎤': 'Host / Speaker',
  '⚡': 'High Energy',
  '🎉': 'Celebration',
};
