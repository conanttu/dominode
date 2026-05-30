import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Job, Queue, Worker } from "bullmq";
import { randomUUID } from "crypto";
import IORedis from "ioredis";
import { AiService } from "../ai/ai.service";
import { appConfig } from "../config";
import { DbService } from "../db/db.service";

export type WorkflowRuntimeStatus = "running" | "paused";

export type WorkflowNode = {
  id: string;
  skillId: string;
  nameOverride?: string;
  hint?: string;
  requiresApproval: boolean;
};

export type WorkflowRecord = {
  id: string;
  name: string;
  description: string;
  runtimeStatus: WorkflowRuntimeStatus;
  nodes: WorkflowNode[];
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowRunArtifact = {
  path: string;
  content: string;
};

export type WorkflowTestRunNodeStatus = "pending" | "running" | "completed" | "failed" | "skipped" | "awaiting_approval";

export type WorkflowRunNodeResultStatus = "completed" | "failed";

export type WorkflowRunNodeResult = {
  nodeId: string;
  nodeName: string;
  skillId: string;
  skillName: string;
  status: WorkflowRunNodeResultStatus;
  outputPath?: string;
  notes?: string;
  error?: string;
};

export type WorkflowTestRunResult = {
  status: "completed" | "failed";
  inputPath: string;
  artifacts: WorkflowRunArtifact[];
  nodes: WorkflowRunNodeResult[];
};

export type WorkflowTestRunStatus = "queued" | "running" | "completed" | "failed" | "paused";
export type WorkflowRunType = "test" | "production";

export type WorkflowTestRunProgress = {
  totalNodes: number;
  completedNodes: number;
  currentNodeIndex: number | null;
  currentNodeName: string | null;
  stage: WorkflowTestRunStatus;
  pausedAtNodeIndex: number | null;
};

export type WorkflowTestRunRecord = {
  id: string;
  workflowId: string;
  runType: WorkflowRunType;
  taskId: string | null;
  status: WorkflowTestRunStatus;
  inputPath: string;
  progress: WorkflowTestRunProgress;
  nodes: WorkflowTestRunNodeRecord[];
  artifacts: WorkflowTestRunArtifactRecord[];
  result: WorkflowTestRunResult | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowTestRunNodeRecord = {
  id: string;
  runId: string;
  nodeId: string;
  nodeIndex: number;
  nodeName: string;
  skillId: string;
  skillName: string;
  status: WorkflowTestRunNodeStatus;
  outputPath: string | null;
  notes: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowTestRunArtifactRecord = {
  id: string;
  runId: string;
  path: string;
  content: string;
  sourceNodeId: string | null;
  sourceRunNodeId: string | null;
  createdAt: string;
  updatedAt: string;
};

type RunnableSkillRecord = {
  id: string;
  rawMd: string;
  name: string;
};

type WorkflowTestRunJob = {
  runId: string;
  startNodeIndex?: number;
  isResume?: boolean;
};

const logger = new Logger("WorkflowService");
const WORKFLOW_TEST_QUEUE_NAME = "workflow-test-runs";

function compactWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isRuntimeStatus(value: unknown): value is WorkflowRuntimeStatus {
  return value === "running" || value === "paused";
}

function sanitizeNode(raw: unknown): WorkflowNode {
  if (!raw || typeof raw !== "object") throw new BadRequestException("invalid node payload");
  const obj = raw as Record<string, unknown>;
  const skillId = typeof obj.skillId === "string" ? obj.skillId.trim() : "";
  if (!skillId) throw new BadRequestException("node.skillId is required");
  const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : randomUUID();
  const nameOverride = typeof obj.nameOverride === "string" ? compactWhitespace(obj.nameOverride).slice(0, 80) : "";
  const hint = typeof obj.hint === "string" ? obj.hint.trim().slice(0, 600) : "";
  const requiresApproval = obj.requiresApproval === true;
  const node: WorkflowNode = { id, skillId, requiresApproval };
  if (nameOverride) node.nameOverride = nameOverride;
  if (hint) node.hint = hint;
  return node;
}

function sanitizeNodes(raw: unknown): WorkflowNode[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).map(sanitizeNode);
}

function slugify(value: string): string {
  return compactWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "node-output";
}

function inferOutputPath(rawMd: string, skillName: string, index: number): string {
  const outputSection = rawMd.match(/##\s+Output\b([\s\S]*?)(?=\n##\s+|\n#\s+|$)/i)?.[1] ?? rawMd;
  const pathMatch = outputSection.match(/\b(?:agent-test\/)?workspace\/[A-Za-z0-9._/-]+\.md\b/);
  if (pathMatch) return pathMatch[0].replace(/^agent-test\//, "");
  return `workspace/${String(index + 1).padStart(2, "0")}-${slugify(skillName)}.md`;
}

function buildNodeName(node: WorkflowNode, allNodes: WorkflowNode[], skill: RunnableSkillRecord): string {
  if (node.nameOverride) return node.nameOverride;
  const sameSkill = allNodes.filter((item) => item.skillId === node.skillId && !item.nameOverride);
  if (sameSkill.length <= 1) return skill.name;
  return `${skill.name} #${sameSkill.findIndex((item) => item.id === node.id) + 1}`;
}

function upsertArtifactSnapshot(
  artifacts: WorkflowTestRunArtifactRecord[],
  artifact: WorkflowTestRunArtifactRecord
): WorkflowTestRunArtifactRecord[] {
  const existingIndex = artifacts.findIndex((item) => item.path === artifact.path);
  if (existingIndex >= 0) {
    const next = [...artifacts];
    next[existingIndex] = artifact;
    return next;
  }
  return [...artifacts, artifact];
}

function mapRow(row: Record<string, unknown>): WorkflowRecord {
  const rawNodes = row.nodes;
  const nodes: WorkflowNode[] = Array.isArray(rawNodes) ? (rawNodes as WorkflowNode[]) : [];
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    runtimeStatus: isRuntimeStatus(row.runtime_status) ? row.runtime_status : "paused",
    nodes,
    isDraft: row.is_draft === true,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString()
  };
}

function isTestRunStatus(value: unknown): value is WorkflowTestRunStatus {
  return value === "queued" || value === "running" || value === "completed" || value === "failed" || value === "paused";
}

function isTestRunNodeStatus(value: unknown): value is WorkflowTestRunNodeStatus {
  return value === "pending" || value === "running" || value === "completed" || value === "failed" || value === "skipped" || value === "awaiting_approval";
}

function isWorkflowTestRunResult(value: unknown): value is WorkflowTestRunResult {
  return Boolean(value && typeof value === "object" && Array.isArray((value as WorkflowTestRunResult).artifacts));
}

function isRunProgressStage(value: unknown): value is WorkflowTestRunProgress["stage"] {
  return value === "queued" || value === "running" || value === "completed" || value === "failed" || value === "paused";
}

function mapRunProgress(raw: unknown): WorkflowTestRunProgress {
  const value = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const totalNodes = Number(value.totalNodes ?? 0);
  const completedNodes = Number(value.completedNodes ?? 0);
  const currentNodeIndex = typeof value.currentNodeIndex === "number" ? value.currentNodeIndex : null;
  const currentNodeName = typeof value.currentNodeName === "string" && value.currentNodeName ? value.currentNodeName : null;
  const stage = isRunProgressStage(value.stage) ? value.stage : "queued";
  const pausedAtNodeIndex = typeof value.pausedAtNodeIndex === "number" ? value.pausedAtNodeIndex : null;
  return {
    totalNodes: Number.isFinite(totalNodes) ? totalNodes : 0,
    completedNodes: Number.isFinite(completedNodes) ? completedNodes : 0,
    currentNodeIndex,
    currentNodeName,
    stage,
    pausedAtNodeIndex
  };
}

function mapRunNodeRow(row: Record<string, unknown>): WorkflowTestRunNodeRecord {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    nodeId: String(row.node_id),
    nodeIndex: Number(row.node_index ?? 0),
    nodeName: String(row.node_name ?? ""),
    skillId: String(row.skill_id ?? ""),
    skillName: String(row.skill_name ?? ""),
    status: isTestRunNodeStatus(row.status) ? row.status : "pending",
    outputPath: row.output_path ? String(row.output_path) : null,
    notes: row.notes ? String(row.notes) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    startedAt: row.started_at ? new Date(String(row.started_at)).toISOString() : null,
    completedAt: row.completed_at ? new Date(String(row.completed_at)).toISOString() : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString()
  };
}

function mapRunArtifactRow(row: Record<string, unknown>): WorkflowTestRunArtifactRecord {
  return {
    id: String(row.id),
    runId: String(row.run_id),
    path: String(row.path ?? ""),
    content: String(row.content ?? ""),
    sourceNodeId: row.source_node_id ? String(row.source_node_id) : null,
    sourceRunNodeId: row.source_run_node_id ? String(row.source_run_node_id) : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString()
  };
}

function buildResultFromRecords(
  status: "completed" | "failed",
  inputPath: string,
  nodes: WorkflowTestRunNodeRecord[],
  artifacts: WorkflowTestRunArtifactRecord[]
): WorkflowTestRunResult {
  return {
    status,
    inputPath,
    artifacts: artifacts.map((artifact) => ({ path: artifact.path, content: artifact.content })),
    nodes: nodes
      .filter((node) => node.status === "completed" || node.status === "failed")
      .map((node) => ({
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        skillId: node.skillId,
        skillName: node.skillName,
        status: node.status as WorkflowRunNodeResultStatus,
        outputPath: node.outputPath ?? undefined,
        notes: node.notes ?? undefined,
        error: node.errorMessage ?? undefined
      }))
  };
}

function mapRunRow(
  row: Record<string, unknown>,
  nodes: WorkflowTestRunNodeRecord[] = [],
  artifacts: WorkflowTestRunArtifactRecord[] = []
): WorkflowTestRunRecord {
  const result = isWorkflowTestRunResult(row.result) ? row.result : null;
  const status = isTestRunStatus(row.status) ? row.status : "queued";
  return {
    id: String(row.id),
    workflowId: String(row.workflow_id),
    runType: row.run_type === "production" ? "production" : "test",
    taskId: row.task_id ? String(row.task_id) : null,
    status,
    inputPath: String(row.input_path ?? "agent-test/inbox/raw-note.md"),
    progress: mapRunProgress(row.progress),
    nodes,
    artifacts,
    result,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString()
  };
}

@Injectable()
export class WorkflowService implements OnModuleInit, OnModuleDestroy {
  private queueConnection?: IORedis;
  private workerConnection?: IORedis;
  private testRunQueue?: Queue<WorkflowTestRunJob>;
  private testRunWorker?: Worker<WorkflowTestRunJob>;

  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(AiService) private readonly ai: AiService
  ) {}

  onModuleInit(): void {
    this.queueConnection = new IORedis(appConfig.redisUrl, { maxRetriesPerRequest: null });
    this.workerConnection = new IORedis(appConfig.redisUrl, { maxRetriesPerRequest: null });
    this.testRunQueue = new Queue<WorkflowTestRunJob>(WORKFLOW_TEST_QUEUE_NAME, { connection: this.queueConnection });
    this.testRunWorker = new Worker<WorkflowTestRunJob>(WORKFLOW_TEST_QUEUE_NAME, (job) => this.processTestRun(job), {
      connection: this.workerConnection,
      concurrency: 1
    });

    this.testRunWorker.on("failed", (job, error) => {
      logger.error(`Workflow test run job ${job?.id ?? "unknown"} failed: ${error.message}`, error.stack);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.testRunWorker?.close();
    await this.testRunQueue?.close();
    await this.workerConnection?.quit();
    await this.queueConnection?.quit();
  }

  async list(): Promise<WorkflowRecord[]> {
    const rows = await this.db.query(`SELECT * FROM agent_workflows WHERE is_draft = false ORDER BY created_at DESC`);
    return rows.map(mapRow);
  }

  async get(id: string): Promise<WorkflowRecord> {
    const rows = await this.db.query(`SELECT * FROM agent_workflows WHERE id = $1`, [id]);
    if (rows.length === 0) throw new NotFoundException("Workflow not found");
    return mapRow(rows[0]);
  }

  async create(input: {
    name?: string;
    description?: string;
    runtimeStatus?: WorkflowRuntimeStatus;
    nodes?: unknown;
  }): Promise<WorkflowRecord> {
    const name = compactWhitespace(input.name ?? "").slice(0, 120);
    const description = compactWhitespace(input.description ?? "").slice(0, 400);
    const runtimeStatus: WorkflowRuntimeStatus = isRuntimeStatus(input.runtimeStatus) ? input.runtimeStatus : "paused";
    const nodes = sanitizeNodes(input.nodes);
    const isDraft = !name;

    const id = randomUUID();
    const [row] = await this.db.query(
      `INSERT INTO agent_workflows (id, name, description, runtime_status, nodes, is_draft)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       RETURNING *`,
      [id, name, description, runtimeStatus, JSON.stringify(nodes), isDraft]
    );
    return mapRow(row);
  }

  async update(id: string, input: {
    name?: string;
    description?: string;
    runtimeStatus?: WorkflowRuntimeStatus;
    nodes?: unknown;
  }): Promise<WorkflowRecord> {
    const current = await this.get(id);
    const name = input.name !== undefined ? compactWhitespace(input.name).slice(0, 120) : current.name;
    if (!name) throw new BadRequestException("name is required");
    const description = input.description !== undefined ? compactWhitespace(input.description).slice(0, 400) : current.description;
    const runtimeStatus: WorkflowRuntimeStatus = isRuntimeStatus(input.runtimeStatus) ? input.runtimeStatus : current.runtimeStatus;
    const nodes = input.nodes !== undefined ? sanitizeNodes(input.nodes) : current.nodes;

    const [row] = await this.db.query(
      `UPDATE agent_workflows
          SET name = $2,
              description = $3,
              runtime_status = $4,
              nodes = $5::jsonb,
              is_draft = false,
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [id, name, description, runtimeStatus, JSON.stringify(nodes)]
    );
    return mapRow(row);
  }

  async enqueueTestRun(id: string, input: {
    inputText?: string;
    inputPath?: string;
  }): Promise<WorkflowTestRunRecord> {
    const workflow = await this.get(id);
    if (workflow.nodes.length === 0) throw new BadRequestException("workflow has no nodes");

    const inputText = String(input.inputText ?? "").trim();
    if (!inputText) throw new BadRequestException("inputText is required");

    const inputPath = compactWhitespace(input.inputPath || "agent-test/inbox/raw-note.md").slice(0, 220);
    const initialProgress: WorkflowTestRunProgress = {
      totalNodes: workflow.nodes.length,
      completedNodes: 0,
      currentNodeIndex: null,
      currentNodeName: null,
      stage: "queued",
      pausedAtNodeIndex: null
    };
    const runId = randomUUID();
    const [row] = await this.db.query(
      `INSERT INTO agent_workflow_test_runs (id, workflow_id, status, input_path, input_text, progress)
       VALUES ($1, $2, 'queued', $3, $4, $5::jsonb)
       RETURNING *`,
      [runId, workflow.id, inputPath, inputText, JSON.stringify(initialProgress)]
    );
    const skillsById = await this.getRunnableSkills(workflow.nodes.map((node) => node.skillId));
    await this.createTestRunNodeRecords(runId, workflow.nodes, skillsById);
    await this.upsertTestRunArtifact(runId, {
      path: inputPath,
      content: inputText,
      sourceNodeId: null,
      sourceRunNodeId: null
    });

    if (!this.testRunQueue) throw new Error("Workflow test run queue is not ready");
    try {
      await this.testRunQueue.add("workflow-test-run", { runId, startNodeIndex: 0, isResume: false }, {
        attempts: 1,
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 }
      });
    } catch (err) {
      await this.markTestRunFailed(runId, err instanceof Error ? err.message : "Failed to enqueue workflow test run");
      throw err;
    }

    return this.hydrateRunRow(row);
  }

  async getTestRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord> {
    const rows = await this.db.query(
      `SELECT id, workflow_id, status, input_path, progress, result, error_message, created_at, updated_at
         FROM agent_workflow_test_runs
        WHERE id = $1 AND workflow_id = $2`,
      [runId, workflowId]
    );
    if (rows.length === 0) throw new NotFoundException("Workflow test run not found");
    return this.hydrateRunRow(rows[0]);
  }

  private async processTestRun(job: Job<WorkflowTestRunJob>): Promise<void> {
    const { runId, startNodeIndex = 0, isResume = false } = job.data;
    const rows = await this.db.query(
      `SELECT id, workflow_id, input_path, input_text, run_type
         FROM agent_workflow_test_runs
        WHERE id = $1`,
      [runId]
    );
    if (rows.length === 0) return;

    const row = rows[0];
    const workflowId = String(row.workflow_id);
    const inputPath = String(row.input_path ?? "agent-test/inbox/raw-note.md");
    const inputText = String(row.input_text ?? "");
    const runType: WorkflowRunType = row.run_type === "production" ? "production" : "test";

    await this.markTestRunRunning(runId);
    try {
      const outcome = await this.executeTestRun(workflowId, { inputText, inputPath, runId, runType, startNodeIndex, isResume });
      if (outcome.action === "paused") return;
      await this.markTestRunFinished(runId, outcome.result.status, outcome.result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Workflow test run failed";
      await this.markTestRunFailed(runId, message);
      throw err;
    }
  }

  private async executeTestRun(id: string, input: {
    inputText: string;
    inputPath: string;
    runId: string;
    runType: WorkflowRunType;
    startNodeIndex: number;
    isResume: boolean;
  }): Promise<{ action: "complete"; result: WorkflowTestRunResult } | { action: "paused" }> {
    const workflow = await this.get(id);
    if (workflow.nodes.length === 0) throw new BadRequestException("workflow has no nodes");

    const inputText = String(input.inputText ?? "").trim();
    if (!inputText) throw new BadRequestException("inputText is required");

    const inputPath = compactWhitespace(input.inputPath || "agent-test/inbox/raw-note.md").slice(0, 220);
    const skillsById = await this.getRunnableSkills(workflow.nodes.map((node) => node.skillId));
    let artifacts = await this.listTestRunArtifacts(input.runId);
    let runNodes = await this.listTestRunNodes(input.runId);
    let previousOutputPath: string | undefined;

    // Derive previousOutputPath from already-completed nodes (on resume)
    if (input.startNodeIndex > 0) {
      const lastCompleted = runNodes
        .filter((n) => n.nodeIndex < input.startNodeIndex && n.status === "completed" && n.outputPath)
        .sort((a, b) => b.nodeIndex - a.nodeIndex)[0];
      if (lastCompleted?.outputPath) previousOutputPath = lastCompleted.outputPath;
    }

    for (let index = input.startNodeIndex; index < workflow.nodes.length; index += 1) {
      const node = workflow.nodes[index];
      const runNode = runNodes.find((item) => item.nodeIndex === index);
      if (!runNode) throw new Error(`Missing run node record for index ${index}`);

      // For production runs: pause before a requiresApproval node unless it's the just-approved resume node
      const isJustApproved = input.isResume && index === input.startNodeIndex;
      if (input.runType === "production" && node.requiresApproval && !isJustApproved) {
        await this.updateTestRunNode(runNode.id, { status: "awaiting_approval" });
        await this.markTestRunPaused(input.runId, index);
        return { action: "paused" };
      }

      const skill = skillsById.get(node.skillId);
      if (!skill) {
        await this.updateTestRunNode(runNode.id, {
          status: "failed",
          errorMessage: "Skill not found or not saved",
          completed: true
        });
        await this.updateTestRunProgress(input.runId, {
          totalNodes: workflow.nodes.length,
          completedNodes: await this.countCompletedRunNodes(input.runId),
          currentNodeIndex: index,
          currentNodeName: runNode.nodeName,
          stage: "failed",
          pausedAtNodeIndex: null
        });
        runNodes = await this.listTestRunNodes(input.runId);
        artifacts = await this.listTestRunArtifacts(input.runId);
        return { action: "complete", result: buildResultFromRecords("failed", inputPath, runNodes, artifacts) };
      }

      const nodeName = buildNodeName(node, workflow.nodes, skill);
      const expectedOutputPath = inferOutputPath(skill.rawMd, skill.name, index);
      await this.updateTestRunNode(runNode.id, { status: "running", started: true });
      await this.updateTestRunProgress(input.runId, {
        totalNodes: workflow.nodes.length,
        completedNodes: await this.countCompletedRunNodes(input.runId),
        currentNodeIndex: index,
        currentNodeName: nodeName,
        stage: "running",
        pausedAtNodeIndex: null
      });
      try {
        const result = await this.ai.runWorkflowNode({
          rawMd: skill.rawMd,
          nodeName,
          skillName: skill.name,
          hint: node.hint,
          artifacts: artifacts.map((artifact) => ({ path: artifact.path, content: artifact.content })),
          expectedOutputPath,
          previousOutputPath
        });
        const outputPath = result.outputPath || expectedOutputPath;
        const artifact = await this.upsertTestRunArtifact(input.runId, {
          path: outputPath,
          content: result.content,
          sourceNodeId: node.id,
          sourceRunNodeId: runNode.id
        });
        previousOutputPath = outputPath;
        const approvalNote = input.runType === "test" && node.requiresApproval
          ? compactWhitespace(`${result.notes || ""} test run ignored manual approval gate`)
          : result.notes;
        await this.updateTestRunNode(runNode.id, {
          status: "completed",
          outputPath,
          notes: approvalNote,
          completed: true
        });
        artifacts = upsertArtifactSnapshot(artifacts, artifact);
        await this.updateTestRunProgress(input.runId, {
          totalNodes: workflow.nodes.length,
          completedNodes: await this.countCompletedRunNodes(input.runId),
          currentNodeIndex: index + 1 < workflow.nodes.length ? index + 1 : null,
          currentNodeName: null,
          stage: index + 1 < workflow.nodes.length ? "running" : "completed",
          pausedAtNodeIndex: null
        });
      } catch (err) {
        await this.updateTestRunNode(runNode.id, {
          status: "failed",
          outputPath: expectedOutputPath,
          errorMessage: err instanceof Error ? err.message : "Node failed",
          completed: true
        });
        await this.updateTestRunProgress(input.runId, {
          totalNodes: workflow.nodes.length,
          completedNodes: await this.countCompletedRunNodes(input.runId),
          currentNodeIndex: index,
          currentNodeName: nodeName,
          stage: "failed",
          pausedAtNodeIndex: null
        });
        runNodes = await this.listTestRunNodes(input.runId);
        artifacts = await this.listTestRunArtifacts(input.runId);
        return { action: "complete", result: buildResultFromRecords("failed", inputPath, runNodes, artifacts) };
      }
    }

    runNodes = await this.listTestRunNodes(input.runId);
    artifacts = await this.listTestRunArtifacts(input.runId);
    return { action: "complete", result: buildResultFromRecords("completed", inputPath, runNodes, artifacts) };
  }

  private async markTestRunRunning(runId: string): Promise<void> {
    await this.db.query(
      `UPDATE agent_workflow_test_runs
          SET status = 'running',
              progress = progress || '{"stage":"running","pausedAtNodeIndex":null}'::jsonb,
              error_message = NULL,
              updated_at = now()
        WHERE id = $1`,
      [runId]
    );
  }

  private async markTestRunFinished(runId: string, status: "completed" | "failed", result: WorkflowTestRunResult): Promise<void> {
    const runNodes = await this.listTestRunNodes(runId);
    const finalProgress: WorkflowTestRunProgress = {
      totalNodes: runNodes.length || result.nodes.length,
      completedNodes: runNodes.filter((node) => node.status === "completed").length,
      currentNodeIndex: null,
      currentNodeName: null,
      stage: status,
      pausedAtNodeIndex: null
    };
    await this.db.query(
      `UPDATE agent_workflow_test_runs
          SET status = $2,
              result = $3::jsonb,
              progress = $4::jsonb,
              error_message = NULL,
              updated_at = now()
        WHERE id = $1`,
      [runId, status, JSON.stringify(result), JSON.stringify(finalProgress)]
    );
  }

  private async markTestRunFailed(runId: string, errorMessage: string): Promise<void> {
    await this.db.query(
      `UPDATE agent_workflow_test_runs
          SET status = 'failed',
              progress = jsonb_set(progress, '{stage}', '"failed"'::jsonb, true),
              error_message = $2,
              updated_at = now()
        WHERE id = $1`,
      [runId, errorMessage]
    );
  }

  private async updateTestRunProgress(runId: string, progress: WorkflowTestRunProgress): Promise<void> {
    await this.db.query(
      `UPDATE agent_workflow_test_runs
          SET progress = $2::jsonb,
              updated_at = now()
        WHERE id = $1`,
      [runId, JSON.stringify(progress)]
    );
  }

  private async hydrateRunRow(row: Record<string, unknown>): Promise<WorkflowTestRunRecord> {
    const runId = String(row.id);
    const nodes = await this.listTestRunNodes(runId);
    const artifacts = await this.listTestRunArtifacts(runId);
    const record = mapRunRow(row, nodes, artifacts);
    if (!record.result && (record.status === "completed" || record.status === "failed")) {
      record.result = buildResultFromRecords(record.status, record.inputPath, nodes, artifacts);
    }
    if (record.progress.totalNodes === 0 && nodes.length > 0) {
      record.progress = {
        ...record.progress,
        totalNodes: nodes.length,
        completedNodes: nodes.filter((node) => node.status === "completed").length
      };
    }
    return record;
  }

  private async createTestRunNodeRecords(
    runId: string,
    nodes: WorkflowNode[],
    skillsById: Map<string, RunnableSkillRecord>
  ): Promise<void> {
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      const skill = skillsById.get(node.skillId);
      const nodeName = skill ? buildNodeName(node, nodes, skill) : node.nameOverride || `Node ${index + 1}`;
      await this.db.query(
        `INSERT INTO agent_workflow_test_run_nodes
           (id, run_id, node_id, node_index, node_name, skill_id, skill_name, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
         ON CONFLICT (run_id, node_index) DO NOTHING`,
        [randomUUID(), runId, node.id, index, nodeName, node.skillId, skill?.name ?? "Missing skill"]
      );
    }
  }

  private async listTestRunNodes(runId: string): Promise<WorkflowTestRunNodeRecord[]> {
    const rows = await this.db.query(
      `SELECT *
         FROM agent_workflow_test_run_nodes
        WHERE run_id = $1
        ORDER BY node_index ASC`,
      [runId]
    );
    return rows.map(mapRunNodeRow);
  }

  private async listTestRunArtifacts(runId: string): Promise<WorkflowTestRunArtifactRecord[]> {
    const rows = await this.db.query(
      `SELECT *
         FROM agent_workflow_test_run_artifacts
        WHERE run_id = $1
        ORDER BY created_at ASC, path ASC`,
      [runId]
    );
    return rows.map(mapRunArtifactRow);
  }

  private async countCompletedRunNodes(runId: string): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS count
         FROM agent_workflow_test_run_nodes
        WHERE run_id = $1 AND status = 'completed'`,
      [runId]
    );
    return Number(row?.count ?? 0);
  }

  private async updateTestRunNode(nodeRecordId: string, updates: {
    status?: WorkflowTestRunNodeStatus;
    outputPath?: string;
    notes?: string;
    errorMessage?: string;
    started?: boolean;
    completed?: boolean;
  }): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [nodeRecordId];

    function addSet(column: string, value: unknown) {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    }

    if (updates.status) addSet("status", updates.status);
    if (updates.outputPath !== undefined) addSet("output_path", updates.outputPath);
    if (updates.notes !== undefined) addSet("notes", updates.notes);
    if (updates.errorMessage !== undefined) addSet("error_message", updates.errorMessage);
    if (updates.started) sets.push("started_at = COALESCE(started_at, now())");
    if (updates.completed) sets.push("completed_at = now()");

    if (sets.length === 0) return;
    await this.db.query(
      `UPDATE agent_workflow_test_run_nodes
          SET ${sets.join(", ")},
              updated_at = now()
        WHERE id = $1`,
      params
    );
  }

  private async upsertTestRunArtifact(runId: string, input: {
    path: string;
    content: string;
    sourceNodeId: string | null;
    sourceRunNodeId: string | null;
  }): Promise<WorkflowTestRunArtifactRecord> {
    const [row] = await this.db.query(
      `INSERT INTO agent_workflow_test_run_artifacts
         (id, run_id, path, content, source_node_id, source_run_node_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (run_id, path)
       DO UPDATE SET content = EXCLUDED.content,
                     source_node_id = EXCLUDED.source_node_id,
                     source_run_node_id = EXCLUDED.source_run_node_id,
                     updated_at = now()
       RETURNING *`,
      [randomUUID(), runId, input.path, input.content, input.sourceNodeId, input.sourceRunNodeId]
    );
    return mapRunArtifactRow(row);
  }

  private async markTestRunPaused(runId: string, nodeIndex: number): Promise<void> {
    await this.db.query(
      `UPDATE agent_workflow_test_runs
          SET status = 'paused',
              progress = progress || jsonb_build_object('stage', 'paused', 'pausedAtNodeIndex', $2::int),
              updated_at = now()
        WHERE id = $1`,
      [runId, nodeIndex]
    );
  }

  async enqueueProductionRun(workflowId: string, input: { taskId: string }): Promise<WorkflowTestRunRecord> {
    const workflow = await this.get(workflowId);
    if (workflow.nodes.length === 0) throw new BadRequestException("workflow has no nodes");

    const [taskRow] = await this.db.query(
      `SELECT title, content_text, body_text FROM chat_items WHERE id = $1`,
      [input.taskId]
    );
    if (!taskRow) throw new NotFoundException("Task not found");

    const title = String(taskRow.title || "");
    const contentText = String(taskRow.content_text || "");
    const bodyText = taskRow.body_text ? String(taskRow.body_text) : "";
    const inputText = [title, contentText, bodyText].filter(Boolean).join("\n\n");
    if (!inputText.trim()) throw new BadRequestException("Task has no content to process");
    const inputPath = "workspace/inbox/task-context.md";

    const initialProgress: WorkflowTestRunProgress = {
      totalNodes: workflow.nodes.length,
      completedNodes: 0,
      currentNodeIndex: null,
      currentNodeName: null,
      stage: "queued",
      pausedAtNodeIndex: null
    };

    const runId = randomUUID();
    const [row] = await this.db.query(
      `INSERT INTO agent_workflow_test_runs
         (id, workflow_id, status, input_path, input_text, progress, run_type, task_id)
       VALUES ($1, $2, 'queued', $3, $4, $5::jsonb, 'production', $6)
       RETURNING *`,
      [runId, workflowId, inputPath, inputText, JSON.stringify(initialProgress), input.taskId]
    );

    const skillsById = await this.getRunnableSkills(workflow.nodes.map((n) => n.skillId));
    await this.createTestRunNodeRecords(runId, workflow.nodes, skillsById);
    await this.upsertTestRunArtifact(runId, {
      path: inputPath,
      content: inputText,
      sourceNodeId: null,
      sourceRunNodeId: null
    });

    if (!this.testRunQueue) throw new Error("Workflow test run queue is not ready");
    try {
      await this.testRunQueue.add("workflow-test-run", { runId, startNodeIndex: 0, isResume: false }, {
        attempts: 1,
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 }
      });
    } catch (err) {
      await this.markTestRunFailed(runId, err instanceof Error ? err.message : "Failed to enqueue workflow production run");
      throw err;
    }

    return this.hydrateRunRow(row);
  }

  async approveRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord> {
    // Atomic status flip — prevents double-approval if two requests arrive simultaneously
    const rows = await this.db.query(
      `UPDATE agent_workflow_test_runs
          SET status = 'queued',
              progress = progress || '{"stage":"queued","pausedAtNodeIndex":null}'::jsonb,
              updated_at = now()
        WHERE id = $1 AND workflow_id = $2 AND status = 'paused'
        RETURNING *`,
      [runId, workflowId]
    );
    if (rows.length === 0) throw new BadRequestException("Run is not awaiting approval or does not exist");

    const updatedRow = rows[0];
    const progress = mapRunProgress(updatedRow.progress);
    const pausedAtNodeIndex = progress.pausedAtNodeIndex;
    if (pausedAtNodeIndex === null) throw new BadRequestException("No paused node index found");

    const allNodes = await this.listTestRunNodes(runId);
    const pausedRunNode = allNodes.find((n) => n.nodeIndex === pausedAtNodeIndex);
    if (pausedRunNode) {
      await this.updateTestRunNode(pausedRunNode.id, { status: "pending" });
    }

    if (!this.testRunQueue) throw new Error("Workflow test run queue is not ready");
    await this.testRunQueue.add("workflow-test-run",
      { runId, startNodeIndex: pausedAtNodeIndex, isResume: true },
      { attempts: 1, removeOnComplete: { count: 100 }, removeOnFail: { count: 100 } }
    );

    return this.getTestRun(workflowId, runId);
  }

  async rejectRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord> {
    const run = await this.getTestRun(workflowId, runId);
    if (run.status !== "paused") throw new BadRequestException("Run is not awaiting approval");

    const pausedAtNodeIndex = run.progress.pausedAtNodeIndex;
    const pausedRunNode = run.nodes.find((n) => n.nodeIndex === pausedAtNodeIndex);
    if (pausedRunNode) {
      await this.updateTestRunNode(pausedRunNode.id, {
        status: "failed",
        errorMessage: "Rejected by user",
        completed: true
      });
    }

    await this.markTestRunFailed(runId, "Rejected by user");
    return this.getTestRun(workflowId, runId);
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    await this.db.query(`DELETE FROM agent_workflows WHERE id = $1`, [id]);
  }

  private async getRunnableSkills(skillIds: string[]): Promise<Map<string, RunnableSkillRecord>> {
    const ids = Array.from(new Set(skillIds.filter(Boolean)));
    if (ids.length === 0) return new Map();
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT id, raw_md, name FROM agent_skills WHERE id = ANY($1::uuid[]) AND is_draft = false`,
      [ids]
    );
    return new Map(rows.map((row) => [String(row.id), {
      id: String(row.id),
      rawMd: String(row.raw_md ?? ""),
      name: String(row.name ?? "未命名 skill")
    }]));
  }
}
