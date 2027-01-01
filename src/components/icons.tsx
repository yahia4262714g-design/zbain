import type { Channel } from '../lib/types.ts';

/** Simple channel marks drawn in the same line style as the other icons. */
export function ChannelIcon({ channel, size = 20 }: { channel: Channel; size?: number }) {
  const common = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  };
  if (channel === 'whatsapp') {
    return (
      <svg {...common}>
        <path d="M3.5 20.5l1.3-4.4A8.5 8.5 0 1 1 8 19.3z" />
        <path d="M9 8.6c-.5 2.8 3.2 6.6 6.3 6.3l.9-1.5-2.1-1.2-.9.9c-1-.4-2-1.4-2.4-2.4l.9-.9L10.5 7.700z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="16.8" cy="7.2" r="0.6" fill="currentColor" />
    </svg>
  );
}

/**
 * The plant that grows with the client: a seed before sending, then one leaf for each step,
 * and a honey flower when you reach a deal.
 */
export function Growth({ stage, size = 26 }: { stage: number; size?: number }) {
  const on = 'var(--accent)';
  const off = 'var(--dormant)';
  const leaf = (n: number) => (stage >= n ? on : off);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {stage < 0 ? (
        <path d="M12 21.5C12 15 11.500 11 7 8.500" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" />
      ) : (
        <>
          <path d="M12 21.500V8" stroke={stage > 0 ? on : off} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12.200 20.500c0-3.400 2.200-5.300 6.300-5.500.1 3.700-2.100 5.500-6.300 5.500Z" fill={leaf(1)} />
          <path d="M11.800 17c0-3.400-2.200-5.300-6.300-5.500-.1 3.700 2.100 5.500 6.300 5.500Z" fill={leaf(2)} />
          <path d="M12.200 13c0-3.100 2-4.800 5.700-5 .1 3.300-1.900 5-5.700 5Z" fill={leaf(3)} />
          <circle cx="12" cy="5" r="3.100" fill={stage >= 4 ? 'var(--honey)' : stage === 0 ? off : 'none'} />
        </>
      )}
    </svg>
  );
}
