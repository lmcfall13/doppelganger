/** Arrow markers, referenced by id from the canvas. */
export function FlowDefs() {
  return (
    <svg className="ws-defs" aria-hidden="true">
      <defs>
        <marker id="ws-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M1,1.5 L9,5 L1,8.5 Q2.6,5 1,1.5 z" className="ws-arrow" />
        </marker>
        <marker id="ws-arrow-lit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M1,1.5 L9,5 L1,8.5 Q2.6,5 1,1.5 z" className="ws-arrow ws-lit" />
        </marker>
        <marker id="ws-arrow-add" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M1,1.5 L9,5 L1,8.5 Q2.6,5 1,1.5 z" className="ws-arrow ws-add" />
        </marker>
        <marker id="ws-arrow-table" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M1,1.5 L9,5 L1,8.5 Q2.6,5 1,1.5 z" className="ws-arrow ws-table-change" />
        </marker>
        <marker id="ws-arrow-remove" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M1,1.5 L9,5 L1,8.5 Q2.6,5 1,1.5 z" className="ws-arrow ws-remove" />
        </marker>
      </defs>
    </svg>
  );
}

/** Keeps fitted content clear of the floating toolbar along the top edge. */
export const FIT_PAD = { top: '84px', bottom: '44px', left: '44px', right: '44px' } as const;
export const FIT_PAD_FOCUS = { top: '104px', bottom: '64px', left: '72px', right: '72px' } as const;

/** Must stay referentially stable: React Flow copies this prop into its store on change, clobbering queued fits. */
export const FIT_OPTIONS = { padding: FIT_PAD };
