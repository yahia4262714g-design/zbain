/**
 * True in the build that runs as a page inside the Claude app (`npm run build:claude`).
 * There the records live in the page's own private store instead of on the phone; see src/claude/.
 */
export const IN_CLAUDE = typeof __CLAUDE__ !== 'undefined' && __CLAUDE__;
