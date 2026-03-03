import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired';

export interface RiskRule {
  /** Pattern that triggers this rule. */
  pattern: RegExp;
  /** Risk level assigned when matched. */
  level: RiskLevel;
  /** Human-readable reason for the risk classification. */
  reason: string;
  /** Category for grouping. */
  category: string;
}

export interface ApprovalRequest {
  id: string;
  command: string;
  riskLevel: RiskLevel;
  matchedRules: Array<{ reason: string; category: string; level: RiskLevel }>;
  status: ApprovalStatus;
  /** Who or what requested the command. */
  requestedBy: string;
  createdAt: string;
  resolvedAt?: string;
  /** Reason provided by the approver/denier. */
  resolution?: string;
}

export interface ApprovalGateConfig {
  /** Minimum risk level that requires approval. Default: 'medium'. */
  minApprovalLevel?: RiskLevel;
  /** Approval timeout in milliseconds. Default: 300000 (5 min). */
  approvalTimeoutMs?: number;
  /** Whether to auto-deny on timeout. Default: true. */
  autoDenyOnTimeout?: boolean;
  /** Additional custom risk rules. */
  customRules?: RiskRule[];
  /** Commands to always allow regardless of risk. */
  allowlist?: RegExp[];
}

/** Built-in risk rules for common dangerous operations. */
const BUILTIN_RULES: RiskRule[] = [
  // Critical
  { pattern: /rm\s+(-rf?|--force)\s+\//, level: 'critical', reason: 'Recursive delete from root', category: 'filesystem' },
  { pattern: /mkfs\./, level: 'critical', reason: 'Filesystem format command', category: 'filesystem' },
  { pattern: /dd\s+if=.*of=\/dev\//, level: 'critical', reason: 'Raw device write', category: 'filesystem' },
  { pattern: /drop\s+(database|table|schema)/i, level: 'critical', reason: 'Database drop command', category: 'database' },
  { pattern: /truncate\s+table/i, level: 'critical', reason: 'Table truncation', category: 'database' },
  { pattern: /:()\s*\{\s*:|:&\s*\};:/, level: 'critical', reason: 'Fork bomb', category: 'system' },
  { pattern: /shutdown|poweroff|halt\s+-[fp]|init\s+0/, level: 'critical', reason: 'System shutdown', category: 'system' },

  // High
  { pattern: /git\s+push\s+--force/, level: 'high', reason: 'Force push (may overwrite history)', category: 'git' },
  { pattern: /git\s+reset\s+--hard/, level: 'high', reason: 'Hard reset (discards changes)', category: 'git' },
  { pattern: /git\s+clean\s+-[a-z]*f/, level: 'high', reason: 'Git clean with force', category: 'git' },
  { pattern: /chmod\s+(-R\s+)?[0-7]*7[0-7]*\s+\//, level: 'high', reason: 'Recursive permission change on root', category: 'filesystem' },
  { pattern: /curl\s+[^|]*\|\s*(bash|sh|zsh)/, level: 'high', reason: 'Pipe from curl to shell', category: 'network' },
  { pattern: /npm\s+publish/, level: 'high', reason: 'Package publish', category: 'package' },
  { pattern: /docker\s+system\s+prune/, level: 'high', reason: 'Docker system prune', category: 'container' },
  { pattern: /kubectl\s+delete/, level: 'high', reason: 'Kubernetes resource deletion', category: 'container' },

  // Medium
  { pattern: /rm\s+-r/, level: 'medium', reason: 'Recursive delete', category: 'filesystem' },
  { pattern: /git\s+push/, level: 'medium', reason: 'Git push (modifies remote)', category: 'git' },
  { pattern: /git\s+branch\s+-[dD]/, level: 'medium', reason: 'Branch deletion', category: 'git' },
  { pattern: /npm\s+install\s+-g/, level: 'medium', reason: 'Global package install', category: 'package' },
  { pattern: /pip\s+install/, level: 'medium', reason: 'Python package install', category: 'package' },
  { pattern: /delete\s+from\s+/i, level: 'medium', reason: 'SQL delete', category: 'database' },
  { pattern: /update\s+\w+\s+set\s+/i, level: 'medium', reason: 'SQL update', category: 'database' },
  { pattern: /docker\s+rm/, level: 'medium', reason: 'Docker container removal', category: 'container' },
];

const RISK_LEVELS: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

const DEFAULT_APPROVAL_TIMEOUT = 300_000; // 5 minutes

/**
 * ApprovalGate intercepts dangerous commands and requires human approval.
 *
 * - Evaluates commands against built-in + custom risk rules
 * - Assigns a composite risk level (highest matched rule wins)
 * - Commands at or above minApprovalLevel require explicit approval
 * - Approval requests emit events and can timeout with auto-deny
 * - Full audit trail via request history
 */
export class ApprovalGate extends EventEmitter {
  private rules: RiskRule[];
  private config: Required<Omit<ApprovalGateConfig, 'customRules' | 'allowlist'>> & {
    allowlist: RegExp[];
  };
  private requests: Map<string, ApprovalRequest> = new Map();
  private pendingResolvers: Map<string, (approved: boolean) => void> = new Map();

  constructor(config: ApprovalGateConfig = {}) {
    super();
    this.rules = [...BUILTIN_RULES, ...(config.customRules ?? [])];
    this.config = {
      minApprovalLevel: config.minApprovalLevel ?? 'medium',
      approvalTimeoutMs: config.approvalTimeoutMs ?? DEFAULT_APPROVAL_TIMEOUT,
      autoDenyOnTimeout: config.autoDenyOnTimeout ?? true,
      allowlist: config.allowlist ?? [],
    };
  }

  /**
   * Evaluates a command and returns its risk assessment.
   */
  assess(command: string): { level: RiskLevel; matchedRules: ApprovalRequest['matchedRules'] } {
    const matched: ApprovalRequest['matchedRules'] = [];

    for (const rule of this.rules) {
      if (rule.pattern.test(command)) {
        matched.push({
          reason: rule.reason,
          category: rule.category,
          level: rule.level,
        });
      }
    }

    // Highest risk wins
    let level: RiskLevel = 'low';
    for (const m of matched) {
      if (RISK_LEVELS[m.level] > RISK_LEVELS[level]) {
        level = m.level;
      }
    }

    return { level, matchedRules: matched };
  }

  /**
   * Checks whether a command requires approval based on its risk level.
   */
  requiresApproval(command: string): boolean {
    // Check allowlist first
    if (this.config.allowlist.some((pattern) => pattern.test(command))) {
      return false;
    }

    const { level } = this.assess(command);
    return RISK_LEVELS[level] >= RISK_LEVELS[this.config.minApprovalLevel];
  }

  /**
   * Creates an approval request and waits for resolution.
   * Returns true if approved, false if denied or expired.
   *
   * The caller must resolve the request via approve() or deny()
   * (typically from a UI handler listening to the 'approval:requested' event).
   */
  async requestApproval(command: string, requestedBy: string): Promise<boolean> {
    const { level, matchedRules } = this.assess(command);

    const request: ApprovalRequest = {
      id: randomUUID(),
      command,
      riskLevel: level,
      matchedRules,
      status: 'pending',
      requestedBy,
      createdAt: new Date().toISOString(),
    };

    this.requests.set(request.id, request);

    return new Promise<boolean>((resolve) => {
      // Register resolver BEFORE emitting event so sync handlers can resolve immediately
      this.pendingResolvers.set(request.id, (approved) => {
        request.status = approved ? 'approved' : 'denied';
        request.resolvedAt = new Date().toISOString();
        this.pendingResolvers.delete(request.id);
        resolve(approved);
      });

      // Timeout handling
      const timer = setTimeout(() => {
        if (request.status !== 'pending') return;
        request.status = 'expired';
        request.resolvedAt = new Date().toISOString();
        request.resolution = 'Timed out';
        this.pendingResolvers.delete(request.id);
        this.emit('approval:expired', request);
        resolve(!this.config.autoDenyOnTimeout);
      }, this.config.approvalTimeoutMs);

      if (timer.unref) timer.unref();

      // Emit after resolver is registered
      this.emit('approval:requested', request);
    });
  }

  /** Approves a pending request by ID. */
  approve(requestId: string, reason?: string): boolean {
    const request = this.requests.get(requestId);
    if (!request || request.status !== 'pending') return false;

    request.resolution = reason;
    const resolver = this.pendingResolvers.get(requestId);
    if (resolver) {
      resolver(true);
      this.emit('approval:approved', request);
    }
    return true;
  }

  /** Denies a pending request by ID. */
  deny(requestId: string, reason?: string): boolean {
    const request = this.requests.get(requestId);
    if (!request || request.status !== 'pending') return false;

    request.resolution = reason;
    const resolver = this.pendingResolvers.get(requestId);
    if (resolver) {
      resolver(false);
      this.emit('approval:denied', request);
    }
    return true;
  }

  /** Returns a specific request by ID. */
  getRequest(id: string): ApprovalRequest | undefined {
    return this.requests.get(id);
  }

  /** Returns all approval requests. */
  getRequests(): ApprovalRequest[] {
    return Array.from(this.requests.values());
  }

  /** Returns only pending requests. */
  getPendingRequests(): ApprovalRequest[] {
    return this.getRequests().filter((r) => r.status === 'pending');
  }

  /** Returns the number of pending requests. */
  pendingCount(): number {
    return this.pendingResolvers.size;
  }
}
