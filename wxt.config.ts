import { defineConfig } from 'wxt';

// TokenBurn — Phase 1, Claude only, zero backend.
// Permissions are deliberately minimal: storage for local aggregates, and
// host access to claude.ai only. Estimate mode processes completion text
// locally and persists aggregates only (CLAUDE.md conventions.)
export default defineConfig({
  manifest: {
    name: 'TokenBurn',
    description: 'Estimates Claude token use locally and stores counts, not conversation text.',
    permissions: ['storage'],
    host_permissions: ['*://claude.ai/*'],
  },
});
