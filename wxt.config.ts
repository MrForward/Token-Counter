import { defineConfig } from 'wxt';

// TokenBurn — Phase 1, Claude only, zero backend.
// Permissions are deliberately minimal: storage for local aggregates, and
// host access to claude.ai only. The permission explainer headline is
// "reads token counts, not your conversations." (CLAUDE.md conventions.)
export default defineConfig({
  manifest: {
    name: 'TokenBurn',
    description: 'Reads token counts, not your conversations.',
    permissions: ['storage'],
    host_permissions: ['*://claude.ai/*'],
  },
});
