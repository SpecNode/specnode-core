---
name: sn:util-wishlist
cli: sn util wishlist
version: 2.0.0
description: "REDIRECTED — this command moved to top-level `sn wishlist` in Phase 16"
scope: PROJECT
allowed-tools:
  - Read
---

## <intent>
  This command has been superseded by the top-level `sn wishlist` command (Phase 16).
  The old LLM-based auditor approach was replaced by a deterministic three-component
  pipeline: FeatureInventoryParser + GapScorer + WishlistReporter.
</intent>

## <logic>
  1. Display redirect message:
     ```
     `sn util wishlist` has moved to `sn wishlist` (top-level command).

     Run `/sn:util-wishlist` → redirects here.
     Run `sn wishlist` for the full delta report.
     Run `sn wishlist gaps` for gap list only.
     Run `sn wishlist suggest` for prioritized recommendations.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "User informed of redirect to sn wishlist"
  ARTIFACTS: []
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 1.0
  VALIDATION: ["Redirect message displayed"]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
