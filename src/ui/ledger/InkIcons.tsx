// Small pen-drawn icons for the ledger, all in one hand: 24-unit grid, 1.6
// stroke, round joins, drawn in the current ink color.

type Tool = 'hum' | 'humOff' | 'bell' | 'bellOff' | 'pace' | 'paceFast' | 'leave' | 'sound' | 'rules';

const TOOL_PATHS: Record<Tool, React.ReactNode> = {
  // An open book: the book of rules.
  rules: (
    <>
      <path d="M12 6.5 C9.8 5 6.8 4.6 3.5 5 V18.5 C6.8 18.1 9.8 18.5 12 20 C14.2 18.5 17.2 18.1 20.5 18.5 V5 C17.2 4.6 14.2 5 12 6.5 Z" />
      <path d="M12 6.5 V20" />
      <path d="M6 9 C7.6 8.8 9 9 10 9.6 M6 12 C7.6 11.8 9 12 10 12.6 M14 9.6 C15 9 16.4 8.8 18 9" />
    </>
  ),
  // A tuning fork: the sound settings.
  sound: (
    <>
      <path d="M8.5 3.5 V10.5 C8.5 13 10 14.5 12 14.5 C14 14.5 15.5 13 15.5 10.5 V3.5" />
      <path d="M12 14.5 V20.5" />
      <path d="M18 6 C19.3 7.3 19.3 9.7 18 11 M5.9 6 C4.6 7.3 4.6 9.7 5.9 11" />
    </>
  ),
  // A singing bowl, steaming while the ambient hum plays.
  hum: (
    <>
      <path d="M4 13 H20 C20 17.5 16.5 20 12 20 C7.5 20 4 17.5 4 13 Z" />
      <path d="M9 10 C8 8.5 10 7.5 9 5.5 M12.5 10 C11.5 8.5 13.5 7.5 12.5 5.5 M16 10 C15 8.5 17 7.5 16 5.5" />
    </>
  ),
  humOff: <path d="M4 13 H20 C20 17.5 16.5 20 12 20 C7.5 20 4 17.5 4 13 Z" />,
  bell: (
    <>
      <path d="M12 3.5 C15.6 3.5 17.4 6.3 17.4 9.8 V13.6 L19.4 16.6 H4.6 L6.6 13.6 V9.8 C6.6 6.3 8.4 3.5 12 3.5 Z" />
      <path d="M10.2 19.2 C10.6 20.4 13.4 20.4 13.8 19.2" />
    </>
  ),
  bellOff: (
    <>
      <path d="M12 3.5 C15.6 3.5 17.4 6.3 17.4 9.8 V13.6 L19.4 16.6 H4.6 L6.6 13.6 V9.8 C6.6 6.3 8.4 3.5 12 3.5 Z" />
      <path d="M4 3.5 L20 20.5" />
    </>
  ),
  // An hourglass: the pace the bots play at. It leans into a run when they play fast.
  pace: <path d="M7 3.5 H17 M7 20.5 H17 M8.2 3.5 C8.2 9 15.8 15 15.8 20.5 M15.8 3.5 C15.8 9 8.2 15 8.2 20.5" />,
  paceFast: (
    <>
      <path d="M10 3.5 H20 M10 20.5 H20 M11.2 3.5 C11.2 9 18.8 15 18.8 20.5 M18.8 3.5 C18.8 9 11.2 15 11.2 20.5" />
      <path d="M3 8.5 H7 M2 12 H6.5 M3 15.5 H7" />
    </>
  ),
  // An open door.
  leave: (
    <>
      <path d="M4 20.5 H20 M6.5 20.5 V3.5 H15.5 V20.5" />
      <path d="M15.5 3.5 L11 5.2 V20.5" />
      <circle cx={12.6} cy={12.6} r={0.6} fill="currentColor" />
    </>
  ),
};

export function ToolIcon({ tool, size = 20 }: { tool: Tool; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {TOOL_PATHS[tool]}
    </svg>
  );
}

/** A manicule, the pointing hand scribes drew in margins. Marks whose turn it is. */
export function Manicule({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.58} viewBox="0 0 24 14" aria-hidden className="manicule">
      <path d="M0.8 2.6 H4.6 V12.4 H0.8 Z" fill="currentColor" />
      <path
        d="M5 3.6 C7 2.6 10 2.6 12 3.6 H21.2 C23.2 3.6 23.2 6.8 21.2 6.8 H13.2 C14.2 7.6 14.2 8.9 13.1 9.6 C14 10.6 13.2 12.4 11.6 12.4 H6 L5 11.8 Z"
        fill="currentColor"
      />
      <path d="M9.6 8.4 H13 M9.6 10.6 H12.4" stroke="var(--paper, #d9ccb0)" strokeWidth={0.8} strokeLinecap="round" />
    </svg>
  );
}
