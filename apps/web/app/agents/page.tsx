"use client";

import {
  ArrowRightOutlined,
  BranchesOutlined,
  CheckCircleOutlined,
  CloudServerOutlined,
  ClockCircleOutlined,
  FieldTimeOutlined,
  HistoryOutlined,
  LoadingOutlined,
  PauseCircleOutlined,
  PlusOutlined,
  ToolOutlined
} from "@ant-design/icons";
import { Drawer, Empty, Spin, Switch, Typography, message } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createWorkflowShell, listSkills, listWorkflows, updateWorkflow } from "../../lib/api";
import type { Workflow, WorkflowRuntimeStatus } from "../../lib/types";
import { mcps, runStatusLabel, runs } from "./data";

const RUNTIME_LABEL: Record<WorkflowRuntimeStatus, string> = {
  running: "运行",
  paused: "暂停"
};

export default function AgentsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [skillsCount, setSkillsCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyWorkflowId, setHistoryWorkflowId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [creatingWorkflow, setCreatingWorkflow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [allWorkflows, allSkills] = await Promise.all([listWorkflows(), listSkills()]);
        if (cancelled) return;
        setWorkflows(allWorkflows);
        setSkillsCount(allSkills.length);
      } catch (err) {
        if (!cancelled) {
          message.error(err instanceof Error ? err.message : "加载 workflow 失败");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleRuntime(workflow: Workflow, next: WorkflowRuntimeStatus) {
    const previous = workflow.runtimeStatus;
    setWorkflows((current) => current.map((item) => (item.id === workflow.id ? { ...item, runtimeStatus: next } : item)));
    setTogglingId(workflow.id);
    try {
      const updated = await updateWorkflow(workflow.id, { runtimeStatus: next });
      setWorkflows((current) => current.map((item) => (item.id === workflow.id ? updated : item)));
    } catch (err) {
      setWorkflows((current) => current.map((item) => (item.id === workflow.id ? { ...item, runtimeStatus: previous } : item)));
      message.error(err instanceof Error ? err.message : "更新运行状态失败");
    } finally {
      setTogglingId(null);
    }
  }

  function openWorkflow(workflowId: string) {
    router.push(`/agents/workflows/${workflowId}`);
  }

  async function openNewWorkflow() {
    if (creatingWorkflow) return;
    setCreatingWorkflow(true);
    try {
      const workflow = await createWorkflowShell();
      router.push(`/agents/workflows/${workflow.id}`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "初始化 workflow 失败");
    } finally {
      setCreatingWorkflow(false);
    }
  }

  const historyWorkflow = workflows.find((workflow) => workflow.id === historyWorkflowId) ?? null;
  const historyRuns = historyWorkflow ? runs.filter((run) => run.workflowId === historyWorkflow.id) : [];

  return (
    <main className="page-frame agents-page agents-index-page">
      <section className="agents-header">
        <div>
          <span className="page-kicker">Agent console</span>
          <Typography.Title className="page-title">Workflows</Typography.Title>
        </div>
        <div className="agents-header-meta agents-header-actions">
          <Link href="/agents/skills"><ToolOutlined /> Skills{skillsCount !== null ? ` (${skillsCount})` : ""}</Link>
          <Link href="/agents/mcps"><CloudServerOutlined /> MCPs ({mcps.length})</Link>
          <button type="button" disabled={creatingWorkflow} onClick={openNewWorkflow}>
            {creatingWorkflow ? <LoadingOutlined /> : <PlusOutlined />} New Workflow
          </button>
        </div>
      </section>

      <section className="agents-management-panel agents-workflows-home">
        <div className="agents-management-head">
          <div>
            <Typography.Title level={3}>Agent Workflows</Typography.Title>
          </div>
          <Link className="agents-history-icon-link" href="/agents/history" aria-label="Workflow history">
            <HistoryOutlined />
          </Link>
        </div>

        {loading ? (
          <div style={{ padding: 48, textAlign: "center" }}><Spin /></div>
        ) : workflows.length === 0 ? (
          <div className="agents-empty-runs">
            <Empty description="还没有任何 workflow，点击右上角「New Workflow」开始。" />
          </div>
        ) : (
          <div className="agents-management-grid agents-workflow-home-grid">
            {workflows.map((workflow) => {
              const workflowRuns = runs.filter((run) => run.workflowId === workflow.id);
              const latestRun = workflowRuns[0];
              const runtimeStatus = workflow.runtimeStatus;
              return (
                <div
                  key={workflow.id}
                  className="agents-management-card agents-workflow-home-card"
                  role="link"
                  tabIndex={0}
                  onClick={() => openWorkflow(workflow.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openWorkflow(workflow.id);
                    }
                  }}
                >
                  <span className="agents-management-card-head">
                    <strong>{workflow.name || "未命名 workflow"}</strong>
                    <span
                      className={`agents-runtime-switch agents-runtime-${runtimeStatus}`}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <span>{RUNTIME_LABEL[runtimeStatus]}</span>
                      <Switch
                        size="small"
                        checked={runtimeStatus === "running"}
                        loading={togglingId === workflow.id}
                        onChange={(checked) => toggleRuntime(workflow, checked ? "running" : "paused")}
                      />
                    </span>
                  </span>
                  <span>{workflow.description || "暂无描述"}</span>
                  <div className="agents-workflow-home-meta">
                    <div className="agents-workflow-home-meta-row">
                      <span><BranchesOutlined/> {workflow.nodes.length} 个节点</span>
                      <span><ClockCircleOutlined/> {latestRun ? `${latestRun.id} · ${latestRun.startedAt}` : "暂无运行"}</span>
                    </div>
                    {latestRun ? <span><CheckCircleOutlined/> {latestRun.currentNode}</span> : null}
                  </div>
                  <button
                    className="agents-workflow-history-button"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setHistoryWorkflowId(workflow.id);
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    查看历史
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Drawer
        title={historyWorkflow ? `${historyWorkflow.name} · 运行历史` : "运行历史"}
        width={540}
        open={Boolean(historyWorkflow)}
        onClose={() => setHistoryWorkflowId(null)}
      >
        <div className="agents-history-list agents-history-drawer-list">
          {historyRuns.length ? historyRuns.map((run) => (
            <Link className={`agents-run-row agents-run-${run.status} agents-run-entry`} href={`/agents/runs/${run.id}`} key={run.id}>
              <span className="agents-run-icon">
                {run.status === "completed" ? <CheckCircleOutlined /> : run.status === "paused" ? <PauseCircleOutlined /> : <FieldTimeOutlined />}
              </span>
              <span>
                <strong>{run.taskTitle}</strong>
                <small>{run.id} · {run.startedAt} · {runStatusLabel[run.status]} · {run.currentNode}</small>
              </span>
              <ArrowRightOutlined className="agents-run-open-icon" />
            </Link>
          )) : <div className="agents-empty-runs">还没有运行记录</div>}
        </div>
      </Drawer>
    </main>
  );
}
