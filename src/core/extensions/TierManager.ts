import type { TierLevel } from './types.js';

/**
 * Manages tier-based module access control.
 * Reads current tier from SPECNODE_TIER env var, defaults to 'enterprise' (all allowed).
 * Tier hierarchy: free < pro < business < enterprise.
 * This is scaffolding only — enforcement is deferred to v3.0.
 */
export class TierManager {
  private static readonly TIER_ORDER: Record<TierLevel, number> = {
    free: 0,
    pro: 1,
    business: 2,
    enterprise: 3,
  };

  private static readonly VALID_TIERS: ReadonlySet<string> = new Set([
    'free', 'pro', 'business', 'enterprise',
  ]);

  /**
   * Returns the current tier from SPECNODE_TIER env var.
   * Defaults to 'enterprise' if unset or invalid.
   */
  getCurrentTier(): TierLevel {
    const envTier = process.env.SPECNODE_TIER?.toLowerCase();
    if (envTier && TierManager.VALID_TIERS.has(envTier)) {
      return envTier as TierLevel;
    }
    return 'enterprise';
  }

  /**
   * Checks if a module with the given tier requirement is allowed
   * under the current tier. Returns true if current >= required.
   */
  isModuleAllowed(moduleTier: TierLevel): boolean {
    const currentLevel = TierManager.TIER_ORDER[this.getCurrentTier()];
    const requiredLevel = TierManager.TIER_ORDER[moduleTier];
    return currentLevel >= requiredLevel;
  }
}
