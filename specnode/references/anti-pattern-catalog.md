---
name: anti-pattern-catalog
version: 1.0.0
description: "26 named anti-patterns across 5 categories that sanity check agents scan for and flag during feature evaluation"
domain: sanity-check
authority: "Feature evaluation anti-pattern detection and flagging"
token-estimate: 1900
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "26 anti-patterns for feature evaluation across architecture, product, process, estimation, and ego categories",
    "Detection heuristics for each pattern",
    "Pattern IDs (AP-01 through AP-26) for structured flagging"
  ]
  DOES_NOT_COVER: [
    "Code-level anti-patterns (see linting tools)",
    "Security vulnerabilities (see security references)",
    "Performance anti-patterns (see performance references)"
  ]
  CONSULT_WHEN: "Evaluating a feature proposal through the sanity check pipeline. All four sanity agents reference this catalog."
</scope>

## Architecture Patterns (6)

### AP-01: Astronaut Architecture
**Category:** architecture
**Detection:** Feature requires new abstraction layers with no concrete consumer yet.
**Description:** Building frameworks before building features. The abstraction serves future possibilities, not current needs. Results in over-engineered systems solving problems nobody has.

### AP-02: Dependency Magnet
**Category:** architecture
**Detection:** Feature adds 3+ new external dependencies or cross-module touchpoints.
**Description:** Each dependency is a liability. Features pulling in many dependencies create fragile systems where upstream changes cascade unpredictably.

### AP-03: Second System Effect
**Category:** architecture
**Detection:** Feature is a rewrite of something that already works.
**Description:** Rewriting working code to make it "better" rarely delivers proportional value. The replacement inherits none of the battle-tested edge case handling.

### AP-04: Golden Hammer
**Category:** architecture
**Detection:** Feature applies a specific technology or pattern regardless of fit.
**Description:** When you have a favorite tool, every problem looks like its use case. Results in solutions forcing the problem to fit the tool.

### AP-05: Inner Platform Effect
**Category:** architecture
**Detection:** Feature rebuilds functionality already provided by the platform or framework.
**Description:** Reimplementing standard library features or building custom ORMs over existing ones. The custom version is always worse and unmaintained.

### AP-06: Distributed Monolith
**Category:** architecture
**Detection:** Feature splits a component into services that still deploy and fail together.
**Description:** Adding network boundaries without independence. Worse than a monolith — complexity of distribution with none of the benefits.

## Product Patterns (6)

### AP-07: Resume-Driven Development
**Category:** product
**Detection:** Feature uses trendy technology with no business justification.
**Description:** Choosing technologies for resume value rather than problem fitness. The project inherits learning curves and ecosystem instability for zero user benefit.

### AP-08: Feature Factory
**Category:** product
**Detection:** Feature has no success metric beyond "shipped."
**Description:** Building features for the sake of shipping, not value. No measurement plan means no way to know if the feature was worth building.

### AP-09: Scope Creep Disguise
**Category:** product
**Detection:** Feature contains "while we're at it" or "might as well" rationale.
**Description:** Bundling unrelated work into a feature because the code is open. Each addition dilutes focus and increases blast radius.

### AP-10: Solution Looking for a Problem
**Category:** product
**Detection:** Feature description leads with implementation, not user pain.
**Description:** When the pitch starts with "we should use X" instead of "users struggle with Y," the feature exists to satisfy engineering curiosity.

### AP-11: Premature Optimization
**Category:** product
**Detection:** Feature addresses performance before measurement proves a bottleneck.
**Description:** Optimizing without evidence. Adds complexity to speed up something that might not be slow while the actual bottleneck remains unaddressed.

### AP-12: Shiny Object Syndrome
**Category:** product
**Detection:** Feature was proposed after reading a blog post, conference, or competitor announcement.
**Description:** Reactive feature planning driven by external stimuli rather than internal roadmap priorities. The excitement fades; the maintenance cost does not.

## Process Patterns (5)

### AP-13: Big Bang Delivery
**Category:** process
**Detection:** Feature cannot ship incrementally — all-or-nothing.
**Description:** No intermediate milestones means no early feedback, no course correction, and maximum risk. If the feature fails, all effort is wasted.

### AP-14: Bus Factor of One
**Category:** process
**Detection:** Feature requires knowledge that only one person holds.
**Description:** A feature that cannot be maintained or debugged by anyone else is a liability, not an asset.

### AP-15: Invisible Work
**Category:** process
**Detection:** Feature has no visible artifact until the very end.
**Description:** Long stretches with no demonstrable progress. Impossible to evaluate or course-correct.

### AP-16: Process Theater
**Category:** process
**Detection:** Feature adds process steps or gates with no measurable quality improvement.
**Description:** Adding ceremony that feels productive but produces no value. Meetings and checklists that exist to satisfy process, not catch problems.

### AP-17: Integration Afterthought
**Category:** process
**Detection:** Feature plan mentions integration with existing systems only in the last task.
**Description:** Building in isolation and hoping it connects. Integration is where most features fail, and planning it last guarantees the hardest problems are discovered last.

## Estimation Patterns (5)

### AP-18: Planning Fallacy
**Category:** estimation
**Detection:** Estimate assumes everything goes right on the first try.
**Description:** No buffer for debugging, edge cases, or learning curves. The estimate represents the best case, not the expected case.

### AP-19: Anchoring Bias
**Category:** estimation
**Detection:** Estimate closely matches a prior similar-sounding feature despite different technical reality.
**Description:** Using surface similarity to estimate effort. Two features can sound alike and differ by an order of magnitude in complexity.

### AP-20: Decomposition Neglect
**Category:** estimation
**Detection:** Feature estimated as one block rather than broken into individually estimated tasks.
**Description:** A single estimate for a multi-task feature hides the actual complexity distribution. The hardest subtask dominates and is invisible.

### AP-21: Mythical Man-Month
**Category:** estimation
**Detection:** Feature plan assumes adding people will proportionally reduce timeline.
**Description:** Communication overhead grows quadratically with team size. Parallelism works for independent tasks, not tightly coupled ones.

### AP-22: Ninety-Ninety Rule
**Category:** estimation
**Detection:** Feature is "90% done" with the remaining 10% undefined.
**Description:** The first 90% of code accounts for the first 90% of development time. The remaining 10% accounts for the other 90%.

## Ego Patterns (4)

### AP-23: Not Invented Here
**Category:** ego
**Detection:** Feature rejects existing solution in favor of custom implementation without technical justification.
**Description:** Preferring custom code over proven solutions because "we can do it better." Custom starts with zero users, zero docs, zero bug fixes.

### AP-24: Sunk Cost Commitment
**Category:** ego
**Detection:** Primary justification is "we've already invested X in it."
**Description:** Past investment is irrelevant to future decisions. The question is whether remaining effort produces proportional value.

### AP-25: Ego-Driven Complexity
**Category:** ego
**Detection:** Feature is more complex than necessary to demonstrate technical skill.
**Description:** Over-engineering to prove capability. The simplest solution that works is the best solution. Complexity is a cost, not a feature.

### AP-26: Confirmation Bias
**Category:** ego
**Detection:** Feature evaluation only considers evidence that supports building it.
**Description:** Ignoring reasons NOT to build. When every data point confirms the decision, the analysis is incomplete.