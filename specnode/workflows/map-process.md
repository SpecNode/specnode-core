---
name: map-process
version: 1.0.0
description: Guided process mapping workflow
trigger: sn process map <name>
---

# Map Process Workflow

Guided process mapping with 4 discovery rounds + best practice suggestions.

## Workflow Steps

### 1. Validate Input
- Check process map name (slug format, 2-60 chars)
- Check for existing map with same name
- Resolve codebase path if provided

### 2. Framework Detection (if codebase provided)
- Scan package.json dependencies
- Check config file patterns
- Grep import patterns in source files
- Report detected framework with confidence

### 3. Process Discovery (4 rounds)

**Round 1: Entry Points & Triggers**
- HTTP routes, webhooks, queue consumers
- File watchers, cron schedules
- Manual/CLI entry points

**Round 2: Data Flow & Transformations**
- Input/output data types per entry point
- Data transformations between steps
- External service calls

**Round 3: Actors & Responsibilities**
- Who initiates each process?
- Which systems are involved?
- External dependencies

**Round 4: Failure Modes & Observability**
- What can go wrong at each step?
- How are failures detected?
- Logging, metrics, alerting

### 4. Gray Area Deep-Dive (2-4 rounds)
- Clarify ambiguous decision points
- Explore edge cases
- Document assumptions

### 5. Best Practice Analysis
- Run catalog rules (25+ deterministic checks)
- Run pattern analysis (structural anti-patterns)
- Present suggestions after each round

### 6. Output
- Write ProcessMap YAML to .specnode/process-maps/{name}.yaml
- Advisory SQLite recording
- Display terminal summary

## YOLO Mode
When --yolo is specified, skip interactive rounds:
1. Auto-detect framework
2. AST extraction of all patterns
3. Build ProcessMap from extraction
4. Run best practice analysis
5. Output artifacts
