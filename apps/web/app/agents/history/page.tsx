"use client";

import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  FieldTimeOutlined,
  PauseCircleOutlined
} from "@ant-design/icons";
import { Typography } from "antd";
import Link from "next/link";
import { useState } from "react";
import { runStatusLabel, runs, workflows } from "../data";

export default function AgentHistoryPage() {
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(workflows[0]?.id ?? "");
  const selectedWorkflow = workflows.find((workflow) => workflow.id === selectedWorkflowId) ?? workflows[0];
  const selectedWorkflowRuns = selectedWorkflow ? runs.filter((run) => run.workflowId === selectedWorkflow.id) : [];

  return (
    <main className="page-frame agents-page agents-history-page">
      <section className="agents-header">
        <div>
          <span className="page-kicker">Agent console</span>
          <Typography.Title className="page-title">Workflow History</Typography.Title>
        </div>
      </section>

      <section className="agents-history-shell">
        <aside className="agents-management-panel agents-history-workflows-panel">
          <div className="agents-management-head">
            <div>
              <Typography.Title level={3}>Workflows</Typography.Title>
              <p>选择一个 workflow 查看运行历史</p>
            </div>
          </div>
          <div className="agents-history-workflow-list">
            {workflows.map((workflow) => {
              const workflowRuns = runs.filter((run) => run.workflowId === workflow.id);
              return (
                <button
                  className={`agents-history-workflow-item${workflow.id === selectedWorkflow?.id ? " is-active" : ""}`}
                  key={workflow.id}
                  type="button"
                  onClick={() => setSelectedWorkflowId(workflow.id)}
                >
                  <span>
                    <strong>{workflow.name}</strong>
                    <small>{workflow.nodes.length} 个节点 · {workflowRuns.length} runs</small>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="agents-management-panel agents-history-runs-panel">
          <div className="agents-management-head agents-history-head">
            <div>
              <Typography.Title level={3}>History</Typography.Title>
              <p>{selectedWorkflow?.name ?? "Workflow"} · {selectedWorkflowRuns.length} runs</p>
            </div>
          </div>
          <div className="agents-history-list agents-history-page-list">
            {selectedWorkflowRuns.length ? selectedWorkflowRuns.map((run) => (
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
        </section>
      </section>
    </main>
  );
}
