export type ItemStatus = "processing" | "indexed" | "failed";
export type ItemKind = "material" | "task";
export type TaskStatus = "todo" | "doing" | "test" | "complete";
export type MaterialType = "note" | "file" | "image" | "link";
export type Priority = "low" | "medium" | "high";

export type Attachment = {
  id: string;
  itemId: string;
  filename: string;
  mimeType: string;
  size: number;
  storageKey: string;
  extractedText: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ItemDetail = {
  id: string;
  itemKind: ItemKind;
  title: string;
  contentText: string;
  bodyText: string | null;
  summary: string | null;
  status: ItemStatus;
  taskStatus: TaskStatus | null;
  materialType: MaterialType | null;
  priority: Priority | null;
  dueAt: string | null;
  tags: string[];
  suggestions: string[];
  metadata: Record<string, unknown>;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  attachments: Attachment[];
};

export type SearchResult = {
  itemId: string;
  chunkId: string;
  itemKind: ItemKind;
  taskStatus: TaskStatus | null;
  materialType: MaterialType | null;
  title: string;
  summary: string | null;
  score: number;
  highlights: string[];
  createdAt: string;
  attachmentId: string | null;
  attachments: Array<Pick<Attachment, "id" | "filename" | "mimeType" | "size">>;
};

export type SearchResponse = {
  answer: string;
  suggestions: string[];
  results: SearchResult[];
};

export type Skill = {
  id: string;
  rawMd: string;
  name: string;
  description: string;
  summary: string;
  tags: string[];
  displayInput: string;
  displayOutput: string;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ParsedSkillMetadata = {
  name: string;
  description: string;
  summary: string;
  tags: string[];
  displayInput: string;
  displayOutput: string;
};

export type SkillRunResult = {
  output: string;
};

export type WorkflowRuntimeStatus = "running" | "paused";

export type WorkflowNode = {
  id: string;
  skillId: string;
  nameOverride?: string;
  hint?: string;
  requiresApproval: boolean;
};

export type Workflow = {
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

export type WorkflowRunNodeResult = {
  nodeId: string;
  nodeName: string;
  skillId: string;
  skillName: string;
  status: "completed" | "failed";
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
export type WorkflowTestRunNodeStatus = "pending" | "running" | "completed" | "failed" | "skipped" | "awaiting_approval";

export type WorkflowTestRunProgress = {
  totalNodes: number;
  completedNodes: number;
  currentNodeIndex: number | null;
  currentNodeName: string | null;
  stage: WorkflowTestRunStatus;
  pausedAtNodeIndex: number | null;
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
