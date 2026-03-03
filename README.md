# SpecNode

<!-- Badges: npm version, CI status, license badge will be added after first publish -->

> Deterministic AI orchestrator — from spec to validated commit.

## What is SpecNode?

SpecNode is a local-first, model-agnostic AI orchestrator built in TypeScript/Node.js. It manages the software lifecycle from feature specification to validated, committed code using a deterministic SQLite-backed state machine, tiered LLM routing, and automated validation loops.

## Installation

```bash
npm install -g specnode
```

Or use with npx:

```bash
npx specnode
```

## Quick Start

```bash
sn init          # Initialize a new project
sn plan          # Generate execution plan
sn run           # Execute the plan
sn doctor        # Diagnose issues
```

## Requirements

- Node.js >= 20.0.0
- At least one LLM provider configured (OpenAI, Anthropic, Google, or Ollama)

## Features

- Deterministic SQLite-backed state machine
- Multi-provider LLM routing with cost tracking
- DAG-based execution with wave scheduling
- Automated validation and debug retry loops
- MCP (Model Context Protocol) integration
- Context compression for long sessions

## Documentation

For full documentation, visit the [GitHub repository](https://github.com/SpecNode/specnode).

## License

MIT
