export type SkillCategory = "context" | "search" | "reasoning" | "approval" | "write" | "mcp";
export type WorkflowRuntimeStatus = "running" | "paused";
export type RunStatus = "running" | "completed" | "paused";
export type RunNodeStatus = RunStatus | "pending";
export type McpStatus = "connected" | "disconnected";
export type McpTransport = "stdio" | "http" | "sse";

export type AgentSkill = {
  id: string;
  name: string;
  category: SkillCategory;
  description: string;
  standardDescription: string;
  input: string;
  output: string;
  defaultConfig: Array<{ label: string; value: string }>;
  enabled: boolean;
};

export type WorkflowNode = {
  id: string;
  name: string;
  skillId: string;
  input: string;
  output: string;
  requiresApproval?: boolean;
};

export type AgentWorkflow = {
  id: string;
  name: string;
  description: string;
  runtimeStatus: WorkflowRuntimeStatus;
  nodes: WorkflowNode[];
};

export type AgentRun = {
  id: string;
  workflowId: string;
  taskTitle: string;
  status: RunStatus;
  currentNode: string;
  startedAt: string;
  nodeExecutions: AgentRunNodeExecution[];
};

export type AgentRunNodeExecution = {
  nodeId: string;
  status: RunNodeStatus;
  startedAt?: string;
  endedAt?: string;
  duration?: string;
  summary: string;
  output?: string;
};

export type McpServer = {
  id: string;
  name: string;
  transport: McpTransport;
  status: McpStatus;
  tools: string[];
  lastSync: string;
};

export const skills: AgentSkill[] = [
  {
    id: "task-context-reader",
    name: "任务上下文读取",
    category: "context",
    description: "读取任务标题、正文、标签、附件摘要和相关历史记录。",
    standardDescription: "读取指定 taskId 对应的任务标题、正文、标签、附件摘要、评论和关联历史记录，整理为结构化 taskContext，供后续节点直接引用。该 Skill 只负责收集上下文，不修改任务内容。",
    input: "taskId",
    output: "taskContext",
    defaultConfig: [
      { label: "Include attachments", value: "yes" },
      { label: "Include comments", value: "yes" },
      { label: "Include related runs", value: "no" }
    ],
    enabled: true
  },
  {
    id: "semantic-material-search",
    name: "资料语义搜索",
    category: "search",
    description: "从 Materials 中检索和任务相关的资料、附件内容和历史线索。",
    standardDescription: "根据 query 或 taskContext 在 Materials 中进行语义检索，返回与当前任务最相关的资料、附件片段和历史线索。输出结果用于支持后续分析、计划生成或风险检查。",
    input: "query | taskContext",
    output: "relatedMaterials",
    defaultConfig: [
      { label: "Search scope", value: "Materials" },
      { label: "TopK", value: "5" },
      { label: "Similarity threshold", value: "0.72" }
    ],
    enabled: true
  },
  {
    id: "task-breakdown",
    name: "任务拆解",
    category: "reasoning",
    description: "把模糊任务拆成可执行步骤，并标记风险点和依赖项。",
    standardDescription: "基于任务上下文和相关资料生成可执行工作计划，拆分关键步骤、依赖关系、风险点和建议顺序。适合把模糊需求转化为后续节点可以继续处理的结构化方案。",
    input: "taskContext + relatedMaterials",
    output: "workPlan",
    defaultConfig: [
      { label: "Plan depth", value: "actionable" },
      { label: "Include risks", value: "yes" },
      { label: "Output format", value: "steps" }
    ],
    enabled: true
  },
  {
    id: "risk-review",
    name: "风险分析",
    category: "reasoning",
    description: "检查方案中的不确定性、遗漏场景和需要人工确认的地方。",
    standardDescription: "检查当前方案或执行计划中的不确定性、遗漏场景、边界条件和潜在回归风险，并输出需要人工确认或补充信息的风险报告。通常放在执行前或写回前。",
    input: "workPlan",
    output: "riskReport",
    defaultConfig: [
      { label: "Risk level", value: "medium+" },
      { label: "Check edge cases", value: "yes" },
      { label: "Require evidence", value: "yes" }
    ],
    enabled: true
  },
  {
    id: "human-approval",
    name: "人工确认",
    category: "approval",
    description: "在继续执行前暂停，等待用户确认方案或修改输入。",
    standardDescription: "在 workflow 运行到该节点时暂停，把上游计划、风险报告或关键结论提交给用户确认。用户确认、修改或拒绝后，workflow 再根据确认结果继续后续节点。",
    input: "workPlan | riskReport",
    output: "approvalResult",
    defaultConfig: [
      { label: "Timeout", value: "none" },
      { label: "Allow edit", value: "yes" },
      { label: "Resume on approval", value: "yes" }
    ],
    enabled: true
  },
  {
    id: "task-result-writer",
    name: "结果写回任务",
    category: "write",
    description: "把 Agent 的计划、结论和后续动作写回任务详情。",
    standardDescription: "把 Agent 生成的最终计划、分析结论、确认结果和后续动作写回任务详情，形成可追踪的执行记录。该 Skill 通常作为 workflow 的收尾节点使用。",
    input: "finalAnswer",
    output: "taskUpdate",
    defaultConfig: [
      { label: "Write target", value: "task detail" },
      { label: "Append mode", value: "yes" },
      { label: "Notify assignee", value: "no" }
    ],
    enabled: true
  }
];

export const workflows: AgentWorkflow[] = [
  {
    id: "bug-analysis",
    name: "Bug 分析与修复计划",
    description: "适合从任务描述出发，检索资料、分析原因并生成可执行修复方案。",
    runtimeStatus: "running",
    nodes: [
      { id: "bug-context", name: "读取任务上下文", skillId: "task-context-reader", input: "taskId", output: "taskContext" },
      { id: "bug-search", name: "搜索相关资料", skillId: "semantic-material-search", input: "taskContext", output: "relatedMaterials" },
      { id: "bug-plan", name: "生成修复计划", skillId: "task-breakdown", input: "taskContext + relatedMaterials", output: "workPlan" },
      { id: "bug-risk", name: "检查风险", skillId: "risk-review", input: "workPlan", output: "riskReport" },
      { id: "bug-approval", name: "等待人工确认", skillId: "human-approval", input: "workPlan + riskReport", output: "approvalResult", requiresApproval: true },
      { id: "bug-write", name: "写回任务", skillId: "task-result-writer", input: "approvalResult", output: "taskUpdate" }
    ]
  },
  {
    id: "material-research",
    name: "资料整理与总结",
    description: "适合把一组资料整理成摘要、关键结论和下一步建议。",
    runtimeStatus: "paused",
    nodes: [
      { id: "research-context", name: "读取任务上下文", skillId: "task-context-reader", input: "taskId", output: "taskContext" },
      { id: "research-search", name: "搜索资料库", skillId: "semantic-material-search", input: "taskContext", output: "relatedMaterials" },
      { id: "research-plan", name: "整理结论", skillId: "task-breakdown", input: "relatedMaterials", output: "summaryPlan" },
      { id: "research-write", name: "写回任务", skillId: "task-result-writer", input: "summaryPlan", output: "taskUpdate" }
    ]
  },
  {
    id: "requirement-review",
    name: "需求评审",
    description: "适合评估需求是否清晰、是否缺少验收标准和关键约束。",
    runtimeStatus: "paused",
    nodes: [
      { id: "req-context", name: "读取需求上下文", skillId: "task-context-reader", input: "taskId", output: "requirementContext" },
      { id: "req-risk", name: "识别缺口", skillId: "risk-review", input: "requirementContext", output: "gapReport" },
      { id: "req-approval", name: "确认评审结论", skillId: "human-approval", input: "gapReport", output: "approvalResult", requiresApproval: true }
    ]
  }
];

export const mcps: McpServer[] = [
  {
    id: "github-mcp",
    name: "GitHub MCP",
    transport: "stdio",
    status: "connected",
    tools: ["search_code", "create_issue", "read_pull_request"],
    lastSync: "14:18"
  },
  {
    id: "filesystem-mcp",
    name: "Filesystem MCP",
    transport: "stdio",
    status: "connected",
    tools: ["read_file", "list_directory", "write_file"],
    lastSync: "13:42"
  },
  {
    id: "notion-mcp",
    name: "Notion MCP",
    transport: "http",
    status: "disconnected",
    tools: ["search_page", "append_block"],
    lastSync: "昨天"
  }
];

export const runs: AgentRun[] = [
  {
    id: "RUN-1042",
    workflowId: "bug-analysis",
    taskTitle: "看板拖拽体验优化",
    status: "running",
    currentNode: "检查风险",
    startedAt: "14:26",
    nodeExecutions: [
      { nodeId: "bug-context", status: "completed", startedAt: "14:26", endedAt: "14:27", duration: "38s", summary: "读取任务描述、最近反馈和看板页面上下文。", output: "taskContext" },
      { nodeId: "bug-search", status: "completed", startedAt: "14:27", endedAt: "14:28", duration: "51s", summary: "找到拖拽、滚动、占位相关历史资料。", output: "relatedMaterials" },
      { nodeId: "bug-plan", status: "completed", startedAt: "14:28", endedAt: "14:30", duration: "1m 42s", summary: "拆出布局、拖拽命中区、排序持久化三类修复点。", output: "workPlan" },
      { nodeId: "bug-risk", status: "running", startedAt: "14:30", duration: "运行中", summary: "正在检查首尾位置交换、跨列投放和滚动容器边界风险。", output: "riskReport" },
      { nodeId: "bug-approval", status: "pending", summary: "等待风险检查完成后进入人工确认。", output: "approvalResult" },
      { nodeId: "bug-write", status: "pending", summary: "确认后写回任务详情和后续动作。", output: "taskUpdate" }
    ]
  },
  {
    id: "RUN-1039",
    workflowId: "material-research",
    taskTitle: "整理用户反馈材料",
    status: "completed",
    currentNode: "写回任务",
    startedAt: "11:12",
    nodeExecutions: [
      { nodeId: "research-context", status: "completed", startedAt: "11:12", endedAt: "11:13", duration: "34s", summary: "读取资料整理任务的目标、范围和关联附件。", output: "taskContext" },
      { nodeId: "research-search", status: "completed", startedAt: "11:13", endedAt: "11:14", duration: "46s", summary: "检索到搜索页、资料页、看板页相关反馈。", output: "relatedMaterials" },
      { nodeId: "research-plan", status: "completed", startedAt: "11:14", endedAt: "11:16", duration: "2m 05s", summary: "按页面和问题类型整理摘要、结论与优先级。", output: "summaryPlan" },
      { nodeId: "research-write", status: "completed", startedAt: "11:16", endedAt: "11:17", duration: "39s", summary: "已将整理结果写回任务。", output: "taskUpdate" }
    ]
  },
  {
    id: "RUN-1037",
    workflowId: "bug-analysis",
    taskTitle: "搜索结果抽屉信息整理",
    status: "paused",
    currentNode: "等待人工确认",
    startedAt: "10:48",
    nodeExecutions: [
      { nodeId: "bug-context", status: "completed", startedAt: "10:48", endedAt: "10:49", duration: "42s", summary: "读取搜索页抽屉信息层级和用户反馈。", output: "taskContext" },
      { nodeId: "bug-search", status: "completed", startedAt: "10:49", endedAt: "10:50", duration: "57s", summary: "找到 Materials 抽屉和物料详情页的展示规范。", output: "relatedMaterials" },
      { nodeId: "bug-plan", status: "completed", startedAt: "10:50", endedAt: "10:52", duration: "1m 28s", summary: "生成减少重复信息、保留命中片段、增加完整物料入口的方案。", output: "workPlan" },
      { nodeId: "bug-risk", status: "completed", startedAt: "10:52", endedAt: "10:53", duration: "44s", summary: "确认抽屉只做快速确认，完整内容进入物料详情页。", output: "riskReport" },
      { nodeId: "bug-approval", status: "paused", startedAt: "10:53", duration: "待确认", summary: "等待人工确认是否同步新增物料详情页。", output: "approvalResult" },
      { nodeId: "bug-write", status: "pending", summary: "确认后写回搜索页与物料详情页的实现记录。", output: "taskUpdate" }
    ]
  }
];

export const categoryLabel: Record<SkillCategory, string> = {
  context: "上下文",
  search: "检索",
  reasoning: "推理",
  approval: "确认",
  write: "写回",
  mcp: "MCP"
};

export const workflowRuntimeLabel: Record<WorkflowRuntimeStatus, string> = {
  running: "运行",
  paused: "暂停"
};

export const runStatusLabel: Record<RunStatus, string> = {
  running: "运行中",
  completed: "已完成",
  paused: "待确认"
};

export const runNodeStatusLabel: Record<RunNodeStatus, string> = {
  running: "运行中",
  completed: "已完成",
  paused: "待确认",
  pending: "未开始"
};
