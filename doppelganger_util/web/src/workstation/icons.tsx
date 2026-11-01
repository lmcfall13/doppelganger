const stroke = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Icon = {
  check: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" {...stroke} strokeWidth={3}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  x: () => (
    <svg width="11" height="11" viewBox="0 0 24 24" {...stroke} strokeWidth={3}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  close: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  trash: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={2}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  ),
  refresh: () => (
    <svg width="17" height="17" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 4v7h-7" />
    </svg>
  ),
  play: () => (
    <svg width="12" height="12" viewBox="0 0 24 24">
      <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
    </svg>
  ),
  shield: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" {...stroke} strokeWidth={2}>
      <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.9-4.3-1.6-7.5-5.3-7.5-9.9V6z" />
    </svg>
  ),
  shieldSm: () => (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2l8.5 3.4v6.1c0 5.2-3.6 9.4-8.5 11-4.9-1.6-8.5-5.8-8.5-11V5.4z" />
    </svg>
  ),
  logo: () => (
    <svg width="26" height="26" viewBox="0 0 24 24" {...stroke} strokeWidth={2.6}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  plus: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  minus: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <path d="M5 12h14" />
    </svg>
  ),
  route: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" {...stroke} strokeWidth={2.4}>
      <path d="M4 12h13M12 6l6 6-6 6" />
    </svg>
  ),
  gate: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.9-4.3-1.6-7.5-5.3-7.5-9.9V6z" />
    </svg>
  ),
  db: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
    </svg>
  ),
  fn: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" {...stroke} strokeWidth={2.2}>
      <path d="M15 4h-1.5A2.5 2.5 0 0 0 11 6.5V18a2.5 2.5 0 0 1-2.5 2.5H7M7.5 10.5h7" />
    </svg>
  ),
  arrowUp: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={2.4}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  ),
  panelLeft: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={1.8}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
    </svg>
  ),
  graph: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={1.8}>
      <rect x="3" y="9.5" width="5" height="5" rx="1.2" />
      <rect x="16" y="4" width="5" height="5" rx="1.2" />
      <rect x="16" y="15" width="5" height="5" rx="1.2" />
      <path d="M8 12h4m0 0V6.5h4M12 12v5.5h4" />
    </svg>
  ),
  panelBottom: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke} strokeWidth={1.8}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 14.5h17" />
    </svg>
  ),
  chat: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" {...stroke} strokeWidth={1.9}>
      <path d="M20 12a7.5 7.5 0 0 1-11 6.6L4.5 20l1.4-4.2A7.5 7.5 0 1 1 20 12z" />
    </svg>
  ),
  fit: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" {...stroke} strokeWidth={2}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  ),
};
