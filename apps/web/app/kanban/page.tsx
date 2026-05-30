"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors
} from "@dnd-kit/core";
import type { DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  BulbOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  FileOutlined,
  LoadingOutlined,
  PaperClipOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined
} from "@ant-design/icons";
import { Button, Card, Descriptions, Drawer, Empty, Input, List, Select, Skeleton, Space, Tag, Typography, message } from "antd";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { attachmentDownloadUrl, approveWorkflowRun, getItem, getWorkflowRun, listTasks, listWorkflows, rejectWorkflowRun, startProductionRun, updateTaskStatus } from "../../lib/api";
import type { ItemDetail, Priority, TaskStatus, Workflow, WorkflowTestRunNodeRecord, WorkflowTestRunRecord } from "../../lib/types";

type TaskColumn = {
  key: TaskStatus;
  title: string;
  subtitle: string;
};

const TASK_COLUMNS: TaskColumn[] = [
  { key: "todo", title: "待办", subtitle: "Backlog" },
  { key: "doing", title: "进行中", subtitle: "In progress" },
  { key: "test", title: "验证", subtitle: "Review" },
  { key: "complete", title: "完成", subtitle: "Done" }
];

const priorityLabel: Record<Priority, string> = {
  low: "低",
  medium: "中",
  high: "高"
};

const statusLabel: Record<TaskStatus, string> = {
  todo: "待办",
  doing: "进行中",
  test: "验证",
  complete: "完成"
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return value === "todo" || value === "doing" || value === "test" || value === "complete";
}

function findTaskStatus(items: ItemDetail[], taskId: string): TaskStatus | null {
  return items.find((item) => item.id === taskId)?.taskStatus ?? null;
}

function moveTask(items: ItemDetail[], taskId: string, targetStatus: TaskStatus, overId: string | null): ItemDetail[] {
  const activeIndex = items.findIndex((item) => item.id === taskId);
  if (activeIndex < 0) return items;

  const activeItem = items[activeIndex];
  const nextActive = { ...activeItem, taskStatus: targetStatus };
  const withoutActive = items.filter((item) => item.id !== taskId);
  const overIndex = overId ? withoutActive.findIndex((item) => item.id === overId) : -1;

  if (overIndex < 0) {
    return [...withoutActive, nextActive];
  }

  return [...withoutActive.slice(0, overIndex), nextActive, ...withoutActive.slice(overIndex)];
}

function sortGroup(items: ItemDetail[], status: TaskStatus, activeId: string, overId: string): ItemDetail[] {
  const group = items.filter((item) => (item.taskStatus ?? "todo") === status);
  const oldIndex = group.findIndex((item) => item.id === activeId);
  const newIndex = group.findIndex((item) => item.id === overId);
  if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return items;

  const orderedIds = arrayMove(group, oldIndex, newIndex).map((item) => item.id);
  const ordered = new Map(orderedIds.map((id, index) => [id, index]));
  return [...items].sort((a, b) => {
    const aIndex = ordered.get(a.id);
    const bIndex = ordered.get(b.id);
    if (aIndex !== undefined && bIndex !== undefined) return aIndex - bIndex;
    return 0;
  });
}

function taskCopy(item: ItemDetail): string {
  return item.bodyText || item.summary || item.contentText || "等待 LLM 解析任务主体。";
}

function PriorityPill({ priority }: { priority: Priority | null }) {
  const value = priority ?? "medium";
  return <span className={`priority-pill priority-pill-${value}`}>P-{priorityLabel[value]}</span>;
}

function TaskCard({ item }: { item: ItemDetail }) {
  const status = item.taskStatus ?? "todo";

  return (
    <Card className={`task-card task-card-${status}`}>
      <div className="task-card-label-row">
        <span className={`task-status-dot task-status-dot-${status}`} />
        <span className="task-status-text">{statusLabel[status]}</span>
        <span className="task-card-id">#{item.id.slice(0, 6).toUpperCase()}</span>
      </div>

      <Typography.Title className="task-card-title" level={5}>{item.title}</Typography.Title>
      <Typography.Paragraph className="task-card-copy" ellipsis={{ rows: 2 }}>
        {taskCopy(item)}
      </Typography.Paragraph>

      <div className="task-card-tags">
        {item.tags.slice(0, 3).map((tag) => <span className="soft-tag" key={tag}>{tag}</span>)}
        {item.tags.length === 0 ? <span className="soft-tag soft-tag-empty">无标签</span> : null}
      </div>

      <div className="task-card-foot">
        <span><ClockCircleOutlined /> {formatDate(item.createdAt)}</span>
        <span><PaperClipOutlined /> {item.attachments.length}</span>
        <PriorityPill priority={item.priority} />
      </div>
    </Card>
  );
}

function SortableTaskCard({ item, onOpen }: { item: ItemDetail; onOpen: (item: ItemDetail) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    data: { type: "task", taskStatus: item.taskStatus ?? "todo" }
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition
  };

  return (
    <div ref={setNodeRef} className={isDragging ? "task-draggable is-dragging" : "task-draggable"} style={style}>
      <div className="task-drag-handle" onDoubleClick={() => onOpen(item)} {...attributes} {...listeners}>
        <TaskCard item={item} />
      </div>
    </div>
  );
}

function DroppableTaskColumn({
  column,
  count,
  active,
  children,
  header
}: {
  column: TaskColumn;
  count: number;
  active: boolean;
  children: ReactNode;
  header?: boolean;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: column.key, data: { type: "column", taskStatus: column.key } });
  const className = [
    "task-column",
    `task-column-${column.key}`,
    isOver ? "task-column-over" : "",
    active ? "task-column-active" : ""
  ].filter(Boolean).join(" ");

  return (
    <div ref={header ? undefined : setNodeRef} className={className}>
      <div className="task-column-head">
        <div>
          <div className="task-column-title-row">
            <span className={`task-status-dot task-status-dot-${column.key}`} />
            <Typography.Title level={4}>{column.title}</Typography.Title>
          </div>
          <p>{column.subtitle}</p>
        </div>
        <span className="task-column-count">{count}</span>
      </div>

      {header ? null : <div className="task-stack">{children}</div>}
    </div>
  );
}

export default function KanbanPage() {
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ItemDetail | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const dragStartStatusRef = useRef<TaskStatus | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  async function load() {
    setLoading(true);
    try {
      setItems(await listTasks());
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载任务失败");
    } finally {
      setLoading(false);
    }
  }

  async function openDetail(task: ItemDetail) {
    setSelected(task);
    setDrawerOpen(true);
    try {
      setSelected(await getItem(task.id));
    } catch {
      // Keep the list snapshot visible if detail refresh fails.
    }
  }

  async function changeStatus(taskId: string, taskStatus: TaskStatus, optimistic = false) {
    const previous = items.find((item) => item.id === taskId);
    const previousStatus = previous?.taskStatus ?? "todo";
    if (optimistic) {
      setItems((current) => current.map((item) => item.id === taskId ? { ...item, taskStatus } : item));
      setSelected((current) => current?.id === taskId ? { ...current, taskStatus } : current);
    }

    try {
      const updated = await updateTaskStatus(taskId, taskStatus);
      setSelected((current) => current?.id === updated.id ? updated : current);
      setItems((current) => current.map((item) => item.id === updated.id ? updated : item));
      message.success("任务状态已更新");
    } catch (error) {
      if (optimistic) {
        setItems((current) => current.map((item) => item.id === taskId ? { ...item, taskStatus: previousStatus } : item));
        setSelected((current) => current?.id === taskId ? { ...current, taskStatus: previousStatus } : current);
      }
      message.error(error instanceof Error ? error.message : "更新失败");
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const taskId = String(event.active.id);
    dragStartStatusRef.current = findTaskStatus(items, taskId);
    setActiveTaskId(taskId);
  }

  function handleDragOver(event: DragOverEvent) {
    const activeId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    if (!overId || activeId === overId) return;

    setItems((current) => {
      const activeStatus = findTaskStatus(current, activeId);
      if (!activeStatus) return current;

      const overStatus = isTaskStatus(overId) ? overId : findTaskStatus(current, overId);
      if (!overStatus) return current;

      if (activeStatus !== overStatus) {
        return moveTask(current, activeId, overStatus, isTaskStatus(overId) ? null : overId);
      }

      return sortGroup(current, activeStatus, activeId, overId);
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const activeId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    const originalStatus = dragStartStatusRef.current;
    dragStartStatusRef.current = null;
    setActiveTaskId(null);
    if (!overId) return;

    const activeStatus = findTaskStatus(items, activeId);
    const overStatus = isTaskStatus(overId) ? overId : findTaskStatus(items, overId);
    if (!activeStatus || !overStatus) return;

    if (activeStatus === overStatus && activeId !== overId && !isTaskStatus(overId)) {
      setItems((current) => sortGroup(current, activeStatus, activeId, overId));
    }

    if (activeStatus !== overStatus) {
      setItems((current) => moveTask(current, activeId, overStatus, isTaskStatus(overId) ? null : overId));
    }

    if (originalStatus && originalStatus !== overStatus) {
      void changeStatus(activeId, overStatus, false);
    }
  }

  function handleDragCancel() {
    dragStartStatusRef.current = null;
    setActiveTaskId(null);
  }

  useEffect(() => {
    void load();
    const handler = () => void load();
    window.addEventListener("dominode:item-created", handler);
    return () => window.removeEventListener("dominode:item-created", handler);
  }, []);

  const visibleItems = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return items;
    return items.filter((item) => {
      const text = [item.title, item.bodyText, item.summary, item.contentText, ...item.tags].filter(Boolean).join(" ").toLowerCase();
      return text.includes(clean);
    });
  }, [items, query]);

  const groups = useMemo(() => {
    return TASK_COLUMNS.reduce<Record<TaskStatus, ItemDetail[]>>((acc, column) => {
      acc[column.key] = visibleItems.filter((item) => (item.taskStatus ?? "todo") === column.key);
      return acc;
    }, { todo: [], doing: [], test: [], complete: [] });
  }, [visibleItems]);

  const activeTask = useMemo(() => items.find((item) => item.id === activeTaskId) ?? null, [activeTaskId, items]);

  return (
    <main className="page-frame wide-frame kanban-page">
      <section className="kanban-header">
        <div>
          <span className="page-kicker">Workflow board</span>
          <Typography.Title className="page-title">Kanban</Typography.Title>
        </div>
        <div className="kanban-header-actions">
          <Input
            prefix={<SearchOutlined />}
            allowClear
            className="kanban-search"
            placeholder="搜索任务、标签、内容"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button className="kanban-refresh-icon" type="button" onClick={() => void load()} aria-label="刷新">
            <ReloadOutlined spin={loading} />
          </button>
        </div>
      </section>

      {loading ? (
        <Card className="board-loading-panel">
          <Skeleton active paragraph={{ rows: 6 }} />
        </Card>
      ) : null}

      {!loading && visibleItems.length === 0 ? (
        <Card className="empty-panel kanban-empty-panel">
          <Empty description="还没有任务，点击右侧 + 新增任务。" />
        </Card>
      ) : null}

      {!loading && visibleItems.length > 0 ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <section className="task-board-shell">
            <div className="task-board-headers">
              {TASK_COLUMNS.map((column) => (
                <DroppableTaskColumn
                  key={column.key}
                  column={column}
                  count={groups[column.key].length}
                  active={false}
                  header
                >
                  {null}
                </DroppableTaskColumn>
              ))}
            </div>
            <div className="task-board">
            {TASK_COLUMNS.map((column) => (
              <DroppableTaskColumn
                key={column.key}
                column={column}
                count={groups[column.key].length}
                active={groups[column.key].some((item) => item.id === activeTaskId)}
              >
                <SortableContext items={groups[column.key].map((item) => item.id)} strategy={verticalListSortingStrategy}>
                  {groups[column.key].map((item) => (
                    <SortableTaskCard key={item.id} item={item} onOpen={(task) => void openDetail(task)} />
                  ))}
                </SortableContext>
              </DroppableTaskColumn>
            ))}
            </div>
          </section>
          <DragOverlay>{activeTask ? <TaskCard item={activeTask} /> : null}</DragOverlay>
        </DndContext>
      ) : null}

      <Drawer className="detail-drawer task-detail-drawer" title={selected?.title ?? "任务详情"} width={640} open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {selected ? (
          <Space direction="vertical" size="large" style={{ width: "100%" }}>
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="任务状态">
                <Select
                  value={selected.taskStatus ?? "todo"}
                  style={{ minWidth: 180 }}
                  onChange={(value) => void changeStatus(selected.id, value)}
                  options={TASK_COLUMNS.map((column) => ({ label: column.title, value: column.key }))}
                />
              </Descriptions.Item>
              <Descriptions.Item label="创建时间">{new Date(selected.createdAt).toLocaleString("zh-CN")}</Descriptions.Item>
              <Descriptions.Item label="标签">{selected.tags.length ? selected.tags.map((tag) => <Tag key={tag}>{tag}</Tag>) : "-"}</Descriptions.Item>
            </Descriptions>

            <Card type="inner" title="AI 解析的内容主体">
              <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>
                {selected.bodyText || selected.summary || "还在解析任务主体。"}
              </Typography.Paragraph>
            </Card>

            <Card type="inner" title={<><BulbOutlined /> 参考建议</>}>
              {selected.suggestions.length ? (
                <List dataSource={selected.suggestions} renderItem={(item) => <List.Item>{item}</List.Item>} />
              ) : <Typography.Text type="secondary">还没有参考建议。</Typography.Text>}
            </Card>

            <Card type="inner" title="原始输入">
              <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>{selected.contentText || "没有直接输入文字。"}</Typography.Paragraph>
            </Card>

            <Card type="inner" title="附件">
              <List
                dataSource={selected.attachments}
                locale={{ emptyText: "没有附件" }}
                renderItem={(attachment) => (
                  <List.Item actions={[<a key="download" href={attachmentDownloadUrl(attachment.id)} target="_blank">下载</a>]}>
                    <List.Item.Meta
                      avatar={<FileOutlined />}
                      title={attachment.filename}
                      description={`${attachment.mimeType} · ${(attachment.size / 1024).toFixed(1)} KB`}
                    />
                  </List.Item>
                )}
              />
            </Card>

            <WorkflowRunPanel taskId={selected.id} />
          </Space>
        ) : null}
      </Drawer>
    </main>
  );
}

const RUN_POLL_INTERVAL_MS = 2000;

function runNodeIcon(node: WorkflowTestRunNodeRecord) {
  if (node.status === "completed") return <CheckCircleOutlined style={{ color: "#12b76a" }} />;
  if (node.status === "failed") return <CloseCircleOutlined style={{ color: "#f04438" }} />;
  if (node.status === "running") return <LoadingOutlined style={{ color: "#175cd3" }} />;
  if (node.status === "awaiting_approval") return <ClockCircleOutlined style={{ color: "#f79009" }} />;
  return <span style={{ color: "#98a2b3" }}>{node.nodeIndex + 1}</span>;
}

function WorkflowRunPanel({ taskId }: { taskId: string }) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [selectedWfId, setSelectedWfId] = useState<string | null>(null);
  const [run, setRun] = useState<WorkflowTestRunRecord | null>(null);
  const [starting, setStarting] = useState(false);
  const [actioning, setActioning] = useState(false);
  const runRef = useRef<WorkflowTestRunRecord | null>(null);

  useEffect(() => {
    listWorkflows()
      .then((list) => {
        setWorkflows(list);
        if (list.length > 0) setSelectedWfId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const activeRunId = run && (run.status === "queued" || run.status === "running") ? run.id : null;

  useEffect(() => {
    if (!activeRunId) return undefined;
    let cancelled = false;

    const poll = async () => {
      try {
        const latest = await getWorkflowRun(run!.workflowId, activeRunId);
        if (cancelled) return;
        runRef.current = latest;
        setRun(latest);
      } catch {
        if (!cancelled) setRun((prev) => prev);
      }
    };

    const timer = window.setInterval(() => { void poll(); }, RUN_POLL_INTERVAL_MS);
    void poll();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeRunId, run]);

  const handleStart = useCallback(async () => {
    if (!selectedWfId || starting) return;
    setStarting(true);
    setRun(null);
    runRef.current = null;
    try {
      const record = await startProductionRun(selectedWfId, taskId);
      runRef.current = record;
      setRun(record);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "启动 workflow 失败");
    } finally {
      setStarting(false);
    }
  }, [selectedWfId, taskId, starting]);

  const handleApprove = useCallback(async () => {
    if (!run || actioning) return;
    setActioning(true);
    try {
      const updated = await approveWorkflowRun(run.workflowId, run.id);
      setRun(updated);
      runRef.current = updated;
    } catch (err) {
      message.error(err instanceof Error ? err.message : "操作失败");
    } finally {
      setActioning(false);
    }
  }, [run, actioning]);

  const handleReject = useCallback(async () => {
    if (!run || actioning) return;
    setActioning(true);
    try {
      const updated = await rejectWorkflowRun(run.workflowId, run.id);
      setRun(updated);
      runRef.current = updated;
    } catch (err) {
      message.error(err instanceof Error ? err.message : "操作失败");
    } finally {
      setActioning(false);
    }
  }, [run, actioning]);

  const isRunning = run?.status === "queued" || run?.status === "running";
  const isPaused = run?.status === "paused";
  const pausedNode = isPaused && run
    ? run.nodes.find((n) => n.nodeIndex === run.progress.pausedAtNodeIndex)
    : null;

  return (
    <Card
      type="inner"
      title={<><PlayCircleOutlined /> Agent Workflow</>}
      extra={
        !run || run.status === "completed" || run.status === "failed" ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Select
              size="small"
              value={selectedWfId ?? undefined}
              onChange={setSelectedWfId}
              options={workflows.map((wf) => ({ label: wf.name || "未命名", value: wf.id }))}
              style={{ minWidth: 160 }}
              placeholder="选择 workflow"
            />
            <Button
              size="small"
              type="primary"
              icon={starting ? <LoadingOutlined /> : <PlayCircleOutlined />}
              disabled={!selectedWfId || starting}
              onClick={handleStart}
            >
              运行
            </Button>
          </div>
        ) : null
      }
    >
      {!run && <Typography.Text type="secondary" style={{ fontSize: 12 }}>选择一个 workflow 并点击「运行」，在当前任务上执行 Agent。</Typography.Text>}

      {run && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {isPaused && pausedNode && (
            <div className="task-workflow-approval-banner">
              <ClockCircleOutlined style={{ color: "#f79009" }} />
              <div>
                <strong>等待人工确认：{pausedNode.nodeName}</strong>
                <p>该节点需要在执行前确认。继续后 workflow 将从此节点开始执行。</p>
              </div>
              <div className="task-workflow-approval-actions">
                <Button size="small" type="primary" loading={actioning} onClick={handleApprove}>继续</Button>
                <Button size="small" danger loading={actioning} onClick={handleReject}>终止</Button>
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {run.nodes.map((node) => (
              <div key={node.nodeId} className={`task-workflow-run-node task-workflow-run-node-${node.status}`}>
                <span>{runNodeIcon(node)}</span>
                <span>{node.nodeIndex + 1}. {node.nodeName}</span>
                {node.status === "running" && <span style={{ marginLeft: "auto", fontSize: 11, color: "#475467" }}>运行中…</span>}
              </div>
            ))}
          </div>

          {(run.status === "completed" || run.status === "failed") && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 4 }}>
              <Tag color={run.status === "completed" ? "success" : "error"}>
                {run.status === "completed" ? "已完成" : "失败"}
              </Tag>
              {run.errorMessage && <span style={{ fontSize: 12, color: "#b42318" }}>{run.errorMessage}</span>}
              <Button
                size="small"
                icon={<ReloadOutlined />}
                style={{ marginLeft: "auto" }}
                onClick={() => { setRun(null); runRef.current = null; }}
              >
                重新运行
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
