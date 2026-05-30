import type { ItemDetail, MaterialType, ParsedSkillMetadata, SearchResponse, Skill, SkillRunResult, TaskStatus, Workflow, WorkflowTestRunRecord } from "./types";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3014/v1";

const REQUEST_TIMEOUT_MS = 12000;

async function requestWithTimeout(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed with ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function createItem(formData: FormData): Promise<ItemDetail> {
  const response = await requestWithTimeout(`${API_BASE_URL}/items`, {
    method: "POST",
    body: formData
  });
  return parseResponse<ItemDetail>(response);
}

export async function listItems(): Promise<ItemDetail[]> {
  const response = await requestWithTimeout(`${API_BASE_URL}/items`, { cache: "no-store" });
  const payload = await parseResponse<{ items: ItemDetail[] }>(response);
  return payload.items;
}

export async function listTasks(): Promise<ItemDetail[]> {
  const response = await requestWithTimeout(`${API_BASE_URL}/tasks`, { cache: "no-store" });
  const payload = await parseResponse<{ items: ItemDetail[] }>(response);
  return payload.items;
}

export async function listMaterials(type?: MaterialType | "all"): Promise<ItemDetail[]> {
  const suffix = type && type !== "all" ? `?type=${encodeURIComponent(type)}` : "";
  const response = await requestWithTimeout(`${API_BASE_URL}/materials${suffix}`, { cache: "no-store" });
  const payload = await parseResponse<{ items: ItemDetail[] }>(response);
  return payload.items;
}

export async function getItem(itemId: string): Promise<ItemDetail> {
  const response = await requestWithTimeout(`${API_BASE_URL}/items/${itemId}`, { cache: "no-store" });
  return parseResponse<ItemDetail>(response);
}

export async function updateTaskStatus(itemId: string, taskStatus: TaskStatus): Promise<ItemDetail> {
  const response = await requestWithTimeout(`${API_BASE_URL}/tasks/${itemId}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskStatus })
  });
  return parseResponse<ItemDetail>(response);
}

export async function searchMemory(query: string, limit = 8): Promise<SearchResponse> {
  const response = await requestWithTimeout(`${API_BASE_URL}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit })
  });
  return parseResponse<SearchResponse>(response);
}

export function attachmentDownloadUrl(attachmentId: string): string {
  return `${API_BASE_URL}/attachments/${attachmentId}/download`;
}

const SKILL_PARSE_TIMEOUT_MS = 30000;

async function requestWithCustomTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function listSkills(): Promise<Skill[]> {
  const response = await requestWithTimeout(`${API_BASE_URL}/skills`, { cache: "no-store" });
  const payload = await parseResponse<{ items: Skill[] }>(response);
  return payload.items;
}

export async function getSkill(id: string): Promise<Skill> {
  const response = await requestWithTimeout(`${API_BASE_URL}/skills/${id}`, { cache: "no-store" });
  return parseResponse<Skill>(response);
}

export async function parseSkill(rawMd: string): Promise<ParsedSkillMetadata> {
  const response = await requestWithCustomTimeout(`${API_BASE_URL}/skills/parse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rawMd })
  }, SKILL_PARSE_TIMEOUT_MS);
  return parseResponse<ParsedSkillMetadata>(response);
}

export async function runSkill(rawMd: string, message: string): Promise<SkillRunResult> {
  const response = await requestWithCustomTimeout(`${API_BASE_URL}/skills/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rawMd, message })
  }, SKILL_PARSE_TIMEOUT_MS);
  return parseResponse<SkillRunResult>(response);
}

export async function createSkill(payload: Omit<Skill, "id" | "createdAt" | "updatedAt" | "isDraft">): Promise<Skill> {
  const response = await requestWithTimeout(`${API_BASE_URL}/skills`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseResponse<Skill>(response);
}

export async function createSkillShell(): Promise<Skill> {
  return createSkill({
    rawMd: "",
    name: "",
    description: "",
    summary: "",
    tags: [],
    displayInput: "",
    displayOutput: ""
  });
}

export async function updateSkill(id: string, payload: Partial<Omit<Skill, "id" | "createdAt" | "updatedAt" | "isDraft">>): Promise<Skill> {
  const response = await requestWithTimeout(`${API_BASE_URL}/skills/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseResponse<Skill>(response);
}

export async function deleteSkill(id: string): Promise<void> {
  const response = await requestWithTimeout(`${API_BASE_URL}/skills/${id}`, { method: "DELETE" });
  await parseResponse<{ ok: true }>(response);
}

export async function listWorkflows(): Promise<Workflow[]> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows`, { cache: "no-store" });
  const payload = await parseResponse<{ items: Workflow[] }>(response);
  return payload.items;
}

export async function getWorkflow(id: string): Promise<Workflow> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${id}`, { cache: "no-store" });
  return parseResponse<Workflow>(response);
}

export async function createWorkflow(payload: Omit<Workflow, "id" | "createdAt" | "updatedAt" | "isDraft">): Promise<Workflow> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseResponse<Workflow>(response);
}

export async function createWorkflowShell(): Promise<Workflow> {
  return createWorkflow({
    name: "",
    description: "",
    runtimeStatus: "paused",
    nodes: []
  });
}

export async function updateWorkflow(id: string, payload: Partial<Omit<Workflow, "id" | "createdAt" | "updatedAt" | "isDraft">>): Promise<Workflow> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseResponse<Workflow>(response);
}

export async function runWorkflowTest(id: string, payload: { inputText: string; inputPath?: string }): Promise<WorkflowTestRunRecord> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${id}/test-run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseResponse<WorkflowTestRunRecord>(response);
}

export async function getWorkflowTestRun(id: string, runId: string): Promise<WorkflowTestRunRecord> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${id}/test-run/${runId}`, { cache: "no-store" });
  return parseResponse<WorkflowTestRunRecord>(response);
}

export async function startProductionRun(workflowId: string, taskId: string): Promise<WorkflowTestRunRecord> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${workflowId}/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskId })
  });
  return parseResponse<WorkflowTestRunRecord>(response);
}

export async function getWorkflowRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${workflowId}/runs/${runId}`, { cache: "no-store" });
  return parseResponse<WorkflowTestRunRecord>(response);
}

export async function approveWorkflowRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${workflowId}/runs/${runId}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" }
  });
  return parseResponse<WorkflowTestRunRecord>(response);
}

export async function rejectWorkflowRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${workflowId}/runs/${runId}/reject`, {
    method: "POST",
    headers: { "Content-Type": "application/json" }
  });
  return parseResponse<WorkflowTestRunRecord>(response);
}

export async function deleteWorkflow(id: string): Promise<void> {
  const response = await requestWithTimeout(`${API_BASE_URL}/workflows/${id}`, { method: "DELETE" });
  await parseResponse<{ ok: true }>(response);
}
