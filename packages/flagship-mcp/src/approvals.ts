import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ExperimentPlanInput, RolloutDecisionPayload } from '@flagship/exp-client';

export type ProposalKind =
  | 'provision_experiment'
  | 'complete_experiment'
  | 'pause_experiment'
  | 'update_rollout';
export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'executed';

export interface ProvisionProposalPayload {
  kind: 'provision_experiment';
  projectId: string | number;
  envKey: string;
  plannerMode?: string;
  plan: ExperimentPlanInput;
  codeDiffPreview: string;
}

export interface CompleteProposalPayload {
  kind: 'complete_experiment';
  envKey: string;
  experimentId: number;
  experimentName: string;
  decision: RolloutDecisionPayload;
  rationale: string;
  cleanupDiffPreview?: string;
}

export interface PauseProposalPayload {
  kind: 'pause_experiment';
  envKey: string;
  experimentId: number;
  reason: string;
}

export interface RolloutUpdateProposalPayload {
  kind: 'update_rollout';
  envKey: string;
  experimentId: number;
  rolloutPercentage: number;
  controlValue: string;
  variants: Array<{ optionId: number; percentageAllocation: number }>;
}

export type ProposalPayload =
  | ProvisionProposalPayload
  | CompleteProposalPayload
  | PauseProposalPayload
  | RolloutUpdateProposalPayload;

export interface ProposalRecord {
  id: string;
  kind: ProposalKind;
  status: ProposalStatus;
  summary: string;
  payload: ProposalPayload;
  dryRun?: Record<string, unknown>;
  rollback?: Record<string, unknown>;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  rejectionReason?: string;
  executedAt?: string;
  executionResult?: unknown;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  proposalId?: string;
  detail: string;
}

export interface FlagshipStateStoreData {
  proposals: ProposalRecord[];
  auditLog: AuditEntry[];
  activeExperimentId?: number | null;
}

export class ApprovalRequiredError extends Error {
  readonly code = 'APPROVAL_REQUIRED';
  readonly proposalId: string;
  readonly currentStatus: string;

  constructor(proposalId: string, currentStatus: string, message?: string) {
    super(
      message ||
        `Human approval required before mutating Flagsmith (proposalId=${proposalId}, status=${currentStatus}).`
    );
    this.name = 'ApprovalRequiredError';
    this.proposalId = proposalId;
    this.currentStatus = currentStatus;
  }
}

export class ProposalStore {
  readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath = path.resolve(
      filePath || process.env.FLAGSHIP_STATE_FILE || path.join(process.cwd(), '.flagship-state.json')
    );
  }

  read(): FlagshipStateStoreData {
    if (!fs.existsSync(this.filePath)) {
      return { proposals: [], auditLog: [], activeExperimentId: null };
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<FlagshipStateStoreData>;
      return {
        proposals: Array.isArray(parsed.proposals) ? parsed.proposals : [],
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
        activeExperimentId: parsed.activeExperimentId ?? null,
      };
    } catch {
      return { proposals: [], auditLog: [], activeExperimentId: null };
    }
  }

  write(data: FlagshipStateStoreData): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }

  appendAudit(actor: string, action: string, detail: string, proposalId?: string): AuditEntry {
    const data = this.read();
    const entry: AuditEntry = {
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actor,
      action,
      proposalId,
      detail,
    };
    data.auditLog.unshift(entry);
    data.auditLog = data.auditLog.slice(0, 100);
    this.write(data);
    return entry;
  }

  createProposal(
    kind: ProposalKind,
    summary: string,
    payload: ProposalPayload,
    actor = 'ai-agent',
    meta?: { dryRun?: Record<string, unknown>; rollback?: Record<string, unknown> }
  ): ProposalRecord {
    const data = this.read();
    const record: ProposalRecord = {
      id: `prop_${crypto.randomBytes(5).toString('hex')}`,
      kind,
      status: 'pending',
      summary,
      payload,
      ...(meta?.dryRun ? { dryRun: meta.dryRun } : {}),
      ...(meta?.rollback ? { rollback: meta.rollback } : {}),
      createdAt: new Date().toISOString(),
    };
    data.proposals.unshift(record);
    data.auditLog.unshift({
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: record.createdAt,
      actor,
      action: `PROPOSE_${kind.toUpperCase()}`,
      proposalId: record.id,
      detail: summary,
    });
    this.write(data);
    return record;
  }

  getProposal(id: string): ProposalRecord | null {
    return this.read().proposals.find((p) => p.id === id) || null;
  }

  approveProposal(id: string, reviewer = 'human-operator'): ProposalRecord {
    const data = this.read();
    const record = data.proposals.find((p) => p.id === id);
    if (!record) throw new Error(`Proposal "${id}" not found.`);
    if (record.status === 'executed') return record;
    if (record.status === 'rejected') {
      throw new Error(`Proposal "${id}" was already rejected and cannot be approved.`);
    }
    record.status = 'approved';
    record.decidedAt = new Date().toISOString();
    record.decidedBy = reviewer;
    data.auditLog.unshift({
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: record.decidedAt,
      actor: reviewer,
      action: 'HUMAN_APPROVED',
      proposalId: id,
      detail: `Approved ${record.kind}: ${record.summary}`,
    });
    this.write(data);
    return record;
  }

  rejectProposal(id: string, reason: string, reviewer = 'human-operator'): ProposalRecord {
    const data = this.read();
    const record = data.proposals.find((p) => p.id === id);
    if (!record) throw new Error(`Proposal "${id}" not found.`);
    if (record.status === 'executed') {
      throw new Error(`Proposal "${id}" has already executed.`);
    }
    record.status = 'rejected';
    record.decidedAt = new Date().toISOString();
    record.decidedBy = reviewer;
    record.rejectionReason = reason;
    data.auditLog.unshift({
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: record.decidedAt,
      actor: reviewer,
      action: 'HUMAN_REJECTED',
      proposalId: id,
      detail: `Rejected ${record.kind}: ${reason}`,
    });
    this.write(data);
    return record;
  }

  assertApproved(id: string, expectedKind?: ProposalKind): ProposalRecord {
    const record = this.getProposal(id);
    if (!record) {
      throw new ApprovalRequiredError(id, 'missing', `Proposal "${id}" does not exist. Create a proposal first.`);
    }
    if (expectedKind && record.kind !== expectedKind) {
      throw new Error(`Proposal "${id}" has kind "${record.kind}", expected "${expectedKind}".`);
    }
    if (record.status !== 'approved') {
      throw new ApprovalRequiredError(id, record.status);
    }
    return record;
  }

  markExecuted(id: string, result: unknown, activeExperimentId?: number): ProposalRecord {
    const data = this.read();
    const record = data.proposals.find((p) => p.id === id);
    if (!record) throw new Error(`Proposal "${id}" not found.`);
    record.status = 'executed';
    record.executedAt = new Date().toISOString();
    record.executionResult = result;
    if (activeExperimentId !== undefined) {
      data.activeExperimentId = activeExperimentId;
    }
    data.auditLog.unshift({
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: record.executedAt,
      actor: 'flagship-executor',
      action: `EXECUTED_${record.kind.toUpperCase()}`,
      proposalId: id,
      detail: `Executed approved proposal ${id}`,
    });
    this.write(data);
    return record;
  }

  setActiveExperimentId(experimentId: number | null): void {
    const data = this.read();
    data.activeExperimentId = experimentId;
    this.write(data);
  }
}
