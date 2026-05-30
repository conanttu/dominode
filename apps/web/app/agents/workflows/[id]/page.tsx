"use client";

import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  FileTextOutlined,
  HolderOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SaveOutlined
} from "@ant-design/icons";
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Empty, Input, Modal, Select, Spin, Switch, Tag, message } from "antd";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  getWorkflowTestRun,
  getWorkflow,
  listSkills,
  runWorkflowTest,
  updateWorkflow
} from "../../../../lib/api";
import type { Skill, Workflow, WorkflowNode, WorkflowTestRunNodeRecord, WorkflowTestRunRecord, WorkflowTestRunResult } from "../../../../lib/types";

type WorkflowFormState = Omit<Workflow, "id" | "createdAt" | "updatedAt" | "isDraft">;

const EMPTY_FORM: WorkflowFormState = {
  name: "",
  description: "",
  runtimeStatus: "paused",
  nodes: []
};

const AUTO_SAVE_DELAY_MS = 30000;
const RUN_POLL_INTERVAL_MS = 2000;

type AutoSaveStatus = "idle" | "pending" | "saving" | "saved" | "error" | "waiting-name";
type RunPhase = "idle" | "running";

function workflowToForm(workflow: Workflow): WorkflowFormState {
  return {
    name: workflow.name,
    description: workflow.description,
    runtimeStatus: workflow.runtimeStatus,
    nodes: workflow.nodes
  };
}

function freshNodeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `node-${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

const NODE_CARD_TONES = [
  { border: "#bfdbfe", background: "#f8fbff", text: "#1d4f8f", muted: "#64748b", accent: "#60a5fa", chip: "#eff6ff" },
  { border: "#bae6fd", background: "#f6fcff", text: "#075985", muted: "#5b7180", accent: "#38bdf8", chip: "#e0f2fe" },
  { border: "#bbf7d0", background: "#f7fdf9", text: "#166534", muted: "#5d7464", accent: "#4ade80", chip: "#ecfdf3" },
  { border: "#ccfbf1", background: "#f5fdfa", text: "#0f766e", muted: "#5f7672", accent: "#2dd4bf", chip: "#ecfeff" },
  { border: "#ddd6fe", background: "#fbfaff", text: "#5b4ab0", muted: "#716a86", accent: "#a78bfa", chip: "#f3f0ff" },
  { border: "#fed7aa", background: "#fffaf5", text: "#9a4d16", muted: "#7b6a5b", accent: "#fb923c", chip: "#fff7ed" },
  { border: "#fecdd3", background: "#fff8fa", text: "#9f3850", muted: "#80646d", accent: "#fb7185", chip: "#fff1f5" }
];

function nodeCardTone(seed: string, index: number) {
  let hash = index + 17;
  for (let i = 0; i < seed.length; i += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return NODE_CARD_TONES[Math.abs(hash) % NODE_CARD_TONES.length];
}

function buildDisplayName(node: WorkflowNode, allNodes: WorkflowNode[], skillsById: Map<string, Skill>): string {
  if (node.nameOverride) return node.nameOverride;
  const skill = skillsById.get(node.skillId);
  const baseName = skill?.name ?? "未关联 skill";
  const sameSkill = allNodes.filter((item) => item.skillId === node.skillId && !item.nameOverride);
  if (sameSkill.length <= 1) return baseName;
  const indexAmongSame = sameSkill.findIndex((item) => item.id === node.id) + 1;
  return `${baseName} #${indexAmongSame}`;
}

function phaseFromRunStatus(status: WorkflowTestRunRecord["status"]): RunPhase {
  return status === "queued" || status === "running" ? "running" : "idle";
}

function runProgressText(record: WorkflowTestRunRecord | null): string {
  if (!record) return "正在提交测试任务...";
  const { progress } = record;
  if (record.status === "queued") return "测试任务已提交，等待执行。";
  if (record.status === "running" && progress.currentNodeName) {
    const current = typeof progress.currentNodeIndex === "number" ? progress.currentNodeIndex + 1 : progress.completedNodes + 1;
    return `正在运行 ${current}/${progress.totalNodes}：${progress.currentNodeName}`;
  }
  if (record.status === "running") {
    return `已完成 ${progress.completedNodes}/${progress.totalNodes}，正在准备下一个节点。`;
  }
  return "正在整理运行结果。";
}

function runNodeStatusIcon(node: WorkflowTestRunNodeRecord) {
  if (node.status === "completed") return <CheckCircleOutlined />;
  if (node.status === "failed") return <CloseCircleOutlined />;
  if (node.status === "running") return <PlayCircleOutlined />;
  return node.nodeIndex + 1;
}

export default function WorkflowConfigPage() {
  const params = useParams<{ id: string }>();

  const [form, setForm] = useState<WorkflowFormState>(EMPTY_FORM);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [pendingSkillId, setPendingSkillId] = useState<string | null>(null);
  const [runOpen, setRunOpen] = useState(false);
  const [runInput, setRunInput] = useState("");
  const [runPhase, setRunPhase] = useState<RunPhase>("idle");
  const [runRecord, setRunRecord] = useState<WorkflowTestRunRecord | null>(null);
  const [runResult, setRunResult] = useState<WorkflowTestRunResult | null>(null);
  const [activeArtifactPath, setActiveArtifactPath] = useState<string | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const formRef = useRef<WorkflowFormState>(EMPTY_FORM);
  const changeVersionRef = useRef(0);

  const skillsById = useMemo(() => new Map(skills.map((skill) => [skill.id, skill])), [skills]);
  const selectedNode = useMemo(() => form.nodes.find((node) => node.id === selectedNodeId) ?? null, [form.nodes, selectedNodeId]);
  const selectedSkill = selectedNode ? skillsById.get(selectedNode.skillId) ?? null : null;
  const runNodes = runRecord?.nodes.length ? runRecord.nodes : runResult?.nodes.map((node, index) => ({
    id: node.nodeId,
    runId: runRecord?.id ?? "",
    nodeId: node.nodeId,
    nodeIndex: index,
    nodeName: node.nodeName,
    skillId: node.skillId,
    skillName: node.skillName,
    status: node.status,
    outputPath: node.outputPath ?? null,
    notes: node.notes ?? null,
    errorMessage: node.error ?? null,
    startedAt: null,
    completedAt: null,
    createdAt: "",
    updatedAt: ""
  } satisfies WorkflowTestRunNodeRecord)) ?? [];
  const runArtifacts = runRecord?.artifacts.length ? runRecord.artifacts : runResult?.artifacts.map((artifact) => ({
    id: artifact.path,
    runId: runRecord?.id ?? "",
    path: artifact.path,
    content: artifact.content,
    sourceNodeId: null,
    sourceRunNodeId: null,
    createdAt: "",
    updatedAt: ""
  })) ?? [];
  const selectedArtifact = useMemo(() => {
    if (!runArtifacts.length) return null;
    return runArtifacts.find((artifact) => artifact.path === activeArtifactPath) ?? runArtifacts[runArtifacts.length - 1];
  }, [activeArtifactPath, runArtifacts]);
  const running = runPhase !== "idle";
  const autoSaveHint = useMemo(() => {
    if (autoSaveStatus === "saving") return "正在自动保存...";
    if (autoSaveStatus === "waiting-name") return "填写名称后自动保存";
    if (autoSaveStatus === "error") return "自动保存失败，请手动保存";
    if (dirty) return "约 30s 后自动保存";
    if (lastSavedAt) {
      return `已保存 ${lastSavedAt.toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      })}`;
    }
    return "已保存";
  }, [autoSaveStatus, dirty, lastSavedAt]);
  const autoSaveClassName = [
    "agent-workflow-save-status",
    autoSaveStatus === "error" ? "is-error" : "",
    autoSaveStatus === "saving" ? "is-saving" : "",
    dirty && autoSaveStatus !== "error" && autoSaveStatus !== "saving" ? "is-pending" : ""
  ].filter(Boolean).join(" ");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setNotFound(false);
      try {
        const allSkills = await listSkills();
        if (!cancelled) setSkills(allSkills);
      } catch (err) {
        message.error(err instanceof Error ? err.message : "加载 skill 列表失败");
      }

      if (!params.id) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const workflow = await getWorkflow(params.id);
        if (cancelled) return;
        const nextForm = workflowToForm(workflow);
        setForm(nextForm);
        formRef.current = nextForm;
        changeVersionRef.current = 0;
        setSelectedNodeId(workflow.nodes[0]?.id ?? null);
        setDirty(false);
        setAutoSaveStatus("idle");
        setLastSavedAt(null);
      } catch (err) {
        if (!cancelled) {
          setNotFound(true);
          message.error(err instanceof Error ? err.message : "未找到该 workflow");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  function updateForm(updater: (prev: WorkflowFormState) => WorkflowFormState) {
    changeVersionRef.current += 1;
    setForm((prev) => {
      const next = updater(prev);
      formRef.current = next;
      return next;
    });
    setDirty(true);
    setAutoSaveStatus((status) => (status === "saving" ? status : "pending"));
  }

  const persistWorkflow = useCallback(async (source: "manual" | "auto") => {
    const snapshot = formRef.current;
    if (!snapshot.name.trim()) {
      if (source === "manual") message.warning("请填写 workflow 名称。");
      setAutoSaveStatus("waiting-name");
      return false;
    }

    const saveVersion = changeVersionRef.current;
    if (source === "auto") setAutoSaveStatus("saving");
    setSaving(true);
    try {
      const updated = await updateWorkflow(params.id, snapshot);
      const nextForm = workflowToForm(updated);
      const hasChangedDuringSave = changeVersionRef.current !== saveVersion;

      if (!hasChangedDuringSave) {
        setForm(nextForm);
        formRef.current = nextForm;
        setDirty(false);
        setAutoSaveStatus(source === "auto" ? "saved" : "idle");
      } else {
        setAutoSaveStatus("pending");
      }

      setLastSavedAt(new Date());
      if (source === "manual") message.success("已保存。");
      return true;
    } catch (err) {
      setAutoSaveStatus("error");
      if (source === "manual") message.error(err instanceof Error ? err.message : "保存失败");
      return false;
    } finally {
      setSaving(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (!dirty) return undefined;
    if (!form.name.trim()) {
      setAutoSaveStatus("waiting-name");
      return undefined;
    }

    setAutoSaveStatus((status) => (status === "saving" ? status : "pending"));
    const timer = window.setTimeout(() => {
      void persistWorkflow("auto");
    }, AUTO_SAVE_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [dirty, form, persistWorkflow]);

  const activeRunId = runRecord && (runRecord.status === "queued" || runRecord.status === "running") ? runRecord.id : null;

  useEffect(() => {
    if (!runOpen || !activeRunId) return undefined;

    let cancelled = false;
    const poll = async () => {
      try {
        const latest = await getWorkflowTestRun(params.id, activeRunId);
        if (cancelled) return;
        setRunRecord(latest);
        setRunPhase(phaseFromRunStatus(latest.status));
        if (latest.result) {
          setRunResult(latest.result);
        }
        const latestArtifacts = latest.artifacts.length ? latest.artifacts : latest.result?.artifacts ?? [];
        setActiveArtifactPath((current) => {
          if (current && latestArtifacts.some((artifact) => artifact.path === current)) return current;
          return latestArtifacts.at(-1)?.path ?? null;
        });
        if (latest.status === "completed") {
          message.success("Workflow 测试运行完成。");
        } else if (latest.status === "failed") {
          message.warning(latest.errorMessage || "Workflow 测试运行中断，请查看节点结果。");
        }
      } catch (err) {
        if (cancelled) return;
        setRunPhase("idle");
        message.error(err instanceof Error ? err.message : "查询测试运行状态失败");
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, RUN_POLL_INTERVAL_MS);
    void poll();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeRunId, params.id, runOpen]);

  function updateNode(nodeId: string, updates: Partial<WorkflowNode>) {
    updateForm((prev) => ({
      ...prev,
      nodes: prev.nodes.map((node) => (node.id === nodeId ? { ...node, ...updates } : node))
    }));
  }

  function deleteNode(nodeId: string) {
    if (!confirm("删除这个节点？")) return;
    updateForm((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((node) => node.id !== nodeId)
    }));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  }

  function reorder(activeId: string, overId: string) {
    if (activeId === overId) return;
    const oldIndex = form.nodes.findIndex((node) => node.id === activeId);
    const newIndex = form.nodes.findIndex((node) => node.id === overId);
    if (oldIndex < 0 || newIndex < 0) return;
    updateForm((prev) => ({ ...prev, nodes: arrayMove(prev.nodes, oldIndex, newIndex) }));
  }

  function openAddNode() {
    setPendingSkillId(skills[0]?.id ?? null);
    setAddOpen(true);
  }

  function confirmAddNode() {
    if (!pendingSkillId) {
      message.warning("请选择一个 skill。");
      return;
    }
    const newNode: WorkflowNode = {
      id: freshNodeId(),
      skillId: pendingSkillId,
      requiresApproval: false
    };
    updateForm((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(newNode.id);
    setAddOpen(false);
    setPendingSkillId(null);
  }

  async function handleSave() {
    await persistWorkflow("manual");
  }

  function openRunDialog() {
    if (!form.name.trim()) {
      message.warning("请先填写 workflow 名称并保存。");
      return;
    }
    if (dirty) {
      message.warning("请先保存 workflow，再进行测试运行。");
      return;
    }
    if (form.nodes.length === 0) {
      message.warning("请先添加至少一个节点。");
      return;
    }
    setRunRecord(null);
    setRunResult(null);
    setRunPhase("idle");
    setActiveArtifactPath(null);
    setRunOpen(true);
  }

  async function handleRunWorkflow() {
    if (dirty) {
      message.warning("请先保存 workflow，再进行测试运行。");
      return;
    }
    if (!runInput.trim()) {
      message.warning("请输入原始笔记。");
      return;
    }
    setRunPhase("running");
    setRunRecord(null);
    setRunResult(null);
    setActiveArtifactPath(null);
    try {
      const record = await runWorkflowTest(params.id, {
        inputText: runInput,
        inputPath: "agent-test/inbox/raw-note.md"
      });
      setRunRecord(record);
      setRunPhase(phaseFromRunStatus(record.status));
      if (record.result) {
        setRunResult(record.result);
      }
      const artifacts = record.artifacts.length ? record.artifacts : record.result?.artifacts ?? [];
      setActiveArtifactPath(artifacts.at(-1)?.path ?? null);
      message.success("测试任务已提交。");
    } catch (err) {
      setRunPhase("idle");
      message.error(err instanceof Error ? err.message : "测试运行失败");
    }
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    reorder(String(active.id), String(over.id));
  }

  if (loading) {
    return (
      <main className="page-frame agents-page agent-workflow-detail-page">
        <section className="agents-management-panel"><div style={{ padding: 48, textAlign: "center" }}>加载中...</div></section>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="page-frame agents-page agent-workflow-detail-page">
        <section className="agents-management-panel">
          <div className="agents-empty-runs"><Empty description="没有找到这个 workflow。" /></div>
        </section>
      </main>
    );
  }

  return (
    <main className="page-frame agents-page agent-workflow-detail-page">
      <section className="agents-management-panel agent-skill-detail-panel">
        <div className="agents-management-head agent-skill-editor-head agent-workflow-editor-head">
          <Link className="agent-workflow-back" href="/agents"><ArrowLeftOutlined /> Workflows</Link>
          <div className="agent-workflow-head-fields">
            <Input
              className="agent-workflow-head-name"
              value={form.name}
              onChange={(event) => updateForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="Workflow 名称"
            />
            <Input
              className="agent-workflow-head-description"
              value={form.description}
              onChange={(event) => updateForm((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="描述"
            />
          </div>
          <div className="agent-workflow-editor-actions">
            <span className={autoSaveClassName}>
              <span className="agent-workflow-save-status-dot" />
              {autoSaveHint}
            </span>
            <button
              type="button"
              className="agent-skill-action-button agent-skill-action-test"
              disabled={saving}
              onClick={openRunDialog}
            >
              <PlayCircleOutlined /> 测试运行
            </button>
            <button
              type="button"
              className="agent-skill-action-button agent-skill-action-save"
              disabled={saving || !form.name.trim()}
              onClick={handleSave}
            >
              <SaveOutlined /> {saving ? "保存中…" : "保存"}
              {dirty && <span className="agent-skill-dirty-dot" aria-label="有未保存改动" />}
            </button>
          </div>
        </div>

        <div className="agent-workflow-config-body">
          <div className="agent-workflow-nodes-shell">
            <aside className="agent-workflow-nodes-list-card">
              <div className="agent-workflow-nodes-list-head">
                <strong>节点</strong>
                <span>{form.nodes.length}</span>
              </div>

              {form.nodes.length === 0 ? (
                <div className="agent-workflow-empty">
                  <Empty description="还没有节点" />
                  <button type="button" className="agent-skill-action-button agent-skill-action-test" onClick={openAddNode}>
                    <PlusOutlined /> 添加首个节点
                  </button>
                </div>
              ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                  <SortableContext items={form.nodes.map((node) => node.id)} strategy={verticalListSortingStrategy}>
                    <div className="agent-workflow-nodes-list">
                      {form.nodes.map((node, index) => (
                        <SortableNodeRow
                          key={node.id}
                          node={node}
                          index={index}
                          displayName={buildDisplayName(node, form.nodes, skillsById)}
                          skill={skillsById.get(node.skillId) ?? null}
                          active={node.id === selectedNodeId}
                          onSelect={() => setSelectedNodeId(node.id)}
                          onDelete={() => deleteNode(node.id)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}

              {form.nodes.length > 0 && (
                <button type="button" className="agent-workflow-add-node-button" onClick={openAddNode}>
                  <PlusOutlined /> 添加节点
                </button>
              )}
            </aside>

            <section className="agent-workflow-node-config-card">
              {!selectedNode ? (
                <div className="agent-workflow-empty">
                  <Empty description={form.nodes.length === 0 ? "添加节点后在此配置" : "从左侧选择一个节点"} />
                </div>
              ) : (
                <NodeConfigPanel
                  node={selectedNode}
                  skill={selectedSkill}
                  skills={skills}
                  onChange={(updates) => updateNode(selectedNode.id, updates)}
                />
              )}
            </section>
          </div>
        </div>
      </section>

      <Modal
        title="添加节点"
        open={addOpen}
        onCancel={() => setAddOpen(false)}
        onOk={confirmAddNode}
        okText="添加"
        cancelText="取消"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ margin: 0, color: "#6b7280", fontSize: 12 }}>选择一个 skill 作为新节点的能力。后续可以在节点设置里修改。</p>
          <Select
            value={pendingSkillId ?? undefined}
            onChange={setPendingSkillId}
            placeholder="请选择 skill"
            options={skills.map((skill) => ({ label: skill.name, value: skill.id }))}
            style={{ width: "100%" }}
          />
          {skills.length === 0 && (
            <div style={{ fontSize: 12, color: "#ef4444" }}>
              还没有任何 skill。请先到 <Link href="/agents/skills">Skills</Link> 创建。
            </div>
          )}
        </div>
      </Modal>

      <Modal
        title="测试运行"
        open={runOpen}
        onCancel={() => setRunOpen(false)}
        footer={null}
        width="min(1180px, calc(100vw - 48px))"
        destroyOnHidden
        className="agent-workflow-run-dialog"
      >
        <div className="agent-workflow-run-modal">
          <section className="agent-workflow-run-input-panel">
            <div className="agent-workflow-run-input-actions">
              <button
                type="button"
                className="agent-skill-action-button agent-skill-action-test"
                disabled={running || !runInput.trim()}
                onClick={handleRunWorkflow}
              >
                <PlayCircleOutlined /> {running ? "运行中..." : "运行"}
              </button>
            </div>
            <Input.TextArea
              value={runInput}
              onChange={(event) => setRunInput(event.target.value)}
              placeholder="粘贴一段原始笔记，测试 workflow 如何依次生成 cleaned note、insights、action plan 和 review。"
            />
          </section>

          <section className="agent-workflow-run-result-panel">
            <aside className="agent-workflow-run-sidebar">
              <div className="agents-panel-title">节点状态</div>
              <div className="agent-workflow-run-node-list">
                {runNodes.length ? (
                  runNodes.map((node) => (
                    <div className={`agent-workflow-run-node agent-workflow-run-node-${node.status}`} key={node.nodeId}>
                      <span>{runNodeStatusIcon(node)}</span>
                      <div>
                        <strong>{node.nodeIndex + 1}. {node.nodeName}</strong>
                        <small>{node.outputPath || node.errorMessage || node.skillName}</small>
                      </div>
                    </div>
                  ))
                ) : runRecord?.status === "failed" ? (
                  <p>{runRecord.errorMessage || "测试任务失败。"}</p>
                ) : (
                  <p>运行完成后会在这里展示每个节点的执行结果。</p>
                )}
              </div>

              <div className="agents-panel-title">Artifacts</div>
              <div className="agent-workflow-artifact-list">
                {runArtifacts.length ? runArtifacts.map((artifact) => (
                  <button
                    type="button"
                    key={artifact.path}
                    className={artifact.path === selectedArtifact?.path ? "is-active" : ""}
                    onClick={() => setActiveArtifactPath(artifact.path)}
                  >
                    <FileTextOutlined />
                    <span>{artifact.path}</span>
                  </button>
                )) : (
                  <p>暂无产物。</p>
                )}
              </div>
            </aside>

            <section className="agent-workflow-artifact-preview">
              <div className="agent-workflow-artifact-preview-head">
                <span>{selectedArtifact?.path ?? "运行结果"}</span>
                {runResult && <Tag color={runResult.status === "completed" ? "success" : "error"}>{runResult.status}</Tag>}
              </div>
              {selectedArtifact ? (
                <pre>{selectedArtifact.content}</pre>
              ) : runRecord?.status === "failed" ? (
                <p>{runRecord.errorMessage || "测试任务失败，没有生成运行结果。"}</p>
              ) : running ? (
                <div className="agent-workflow-run-placeholder"><Spin /> <span>{runProgressText(runRecord)}</span></div>
              ) : (
                <p>运行后选择一个 artifact 查看内容。</p>
              )}
            </section>
          </section>
        </div>
      </Modal>
    </main>
  );
}

type SortableNodeRowProps = {
  node: WorkflowNode;
  index: number;
  displayName: string;
  skill: Skill | null;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
};

function SortableNodeRow({ node, index, displayName, skill, active, onSelect, onDelete }: SortableNodeRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: node.id });
  const tone = nodeCardTone(`${node.id}-${node.skillId}`, index);
  const style: CSSProperties & Record<`--workflow-node-${string}`, string> = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    "--workflow-node-border": tone.border,
    "--workflow-node-bg": tone.background,
    "--workflow-node-text": tone.text,
    "--workflow-node-muted": tone.muted,
    "--workflow-node-accent": tone.accent,
    "--workflow-node-chip": tone.chip
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={active ? "agent-workflow-node-row is-active" : "agent-workflow-node-row"}
      onClick={onSelect}
    >
      <span className="agent-workflow-node-handle" {...attributes} {...listeners} onClick={(event) => event.stopPropagation()}>
        <HolderOutlined />
      </span>
      <span className="agent-workflow-node-index">{index + 1}</span>
      <div className="agent-workflow-node-copy">
        <strong>{displayName}</strong>
        <small>{skill ? skill.summary || "未生成摘要，请重新解析并保存该 skill" : "未关联 skill"}</small>
        <div className="agent-workflow-node-tags">
          {skill?.tags.slice(0, 3).map((tag) => <Tag key={tag}>{tag}</Tag>)}
          {node.requiresApproval && <Tag>人工确认</Tag>}
          {node.hint && <Tag>含业务提示</Tag>}
        </div>
      </div>
      <button
        type="button"
        className="agent-workflow-node-delete"
        aria-label="删除节点"
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <DeleteOutlined />
      </button>
    </div>
  );
}

type NodeConfigPanelProps = {
  node: WorkflowNode;
  skill: Skill | null;
  skills: Skill[];
  onChange: (updates: Partial<WorkflowNode>) => void;
};

function NodeConfigPanel({ node, skill, skills, onChange }: NodeConfigPanelProps) {
  return (
    <div className="agent-workflow-node-config">
      <section className="agent-skill-console-section">
        <div className="agent-skill-section-head"><span>Skill</span></div>
        <div className="agent-workflow-skill-picker-row">
          <Select
            value={node.skillId}
            onChange={(value) => onChange({ skillId: value })}
            options={skills.map((item) => ({ label: item.name, value: item.id }))}
            style={{ width: "100%" }}
          />
          <Input
            value={node.nameOverride ?? ""}
            onChange={(event) => onChange({ nameOverride: event.target.value })}
            placeholder={skill ? `显示名，默认：${skill.name}` : "显示名"}
          />
        </div>
        {skill && (
          <div className="agent-workflow-skill-preview">
            <p>{skill.description}</p>
            <div className="agent-skill-flow agent-skill-flow-compact">
              <div className="agent-skill-flow-item">
                <span className="agent-skill-flow-index">输入</span>
                <strong>{skill.displayInput || "无"}</strong>
              </div>
              <div className="agent-skill-flow-item">
                <span className="agent-skill-flow-index">输出</span>
                <strong>{skill.displayOutput || "无"}</strong>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="agent-skill-console-section">
        <div className="agent-skill-section-head"><span>业务上下文（hint）</span></div>
        <Input.TextArea
          value={node.hint ?? ""}
          onChange={(event) => onChange({ hint: event.target.value })}
          autoSize={{ minRows: 3, maxRows: 8 }}
          placeholder="（可选）一段业务化的额外指令，例如「这是 bug 流程，输出请聚焦修复方案」。运行时会作为第二段 system prompt 追加到 skill 之后。"
        />
      </section>

      <section className="agent-skill-console-section agent-workflow-approval-section">
        <div className="agent-skill-section-head"><span>运行控制</span></div>
        <div className="agent-workflow-approval-row">
          <Switch
            checked={node.requiresApproval}
            onChange={(checked) => onChange({ requiresApproval: checked })}
          />
          <div>
            <strong>运行前需要人工确认</strong>
            <p>开启后，workflow 跑到这个节点会暂停，等待用户确认。</p>
          </div>
        </div>
      </section>
    </div>
  );
}
