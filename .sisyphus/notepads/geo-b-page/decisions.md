# Decisions - GEO B Page

## [2026-01-29] Architecture Decisions

### Tech Stack
- **Framework**: Vite + React 19 + TypeScript
- **Styling**: Tailwind CSS 4 + Custom CSS
- **State Management**: React hooks (useState, useEffect, useRef, useCallback, useMemo)
- **Storage**: localStorage/sessionStorage for persistence

### Payment Flow
- Mock mode enabled via `VITE_USE_MOCKS=true` while Alipay parameters are pending
- Async notify will be source of truth (backend implementation)
- Frontend polls status endpoint for UX feedback

### Visual Design
- Swiss design aesthetic matching `as_sample.html`
- Fonts: Montserrat/Inter/JetBrains Mono
- Bento Grid layout for value section
- Infinite scrolling logo wall with CSS keyframes
- Noise texture overlay for visual interest
