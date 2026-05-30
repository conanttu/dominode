"use client";

import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FieldTimeOutlined,
  PauseCircleOutlined
} from "@ant-design/icons";
import { Empty, Tag, Typography, message } from "antd";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { useState } from "react";
import { runNodeStatusLabel, runStatusLabel, runs, skills, workflows } from "../../data";
import type { RunNodeStatus } from "../../data";

function statusIcon(status: RunNodeStatus): ReactNode {
  if (status === "completed") return <CheckCircleOutlined />;
  if (status === "paused") return <PauseCircleOutlined />;
  if (status === "running") return <FieldTimeOutlined />;
  return <ClockCircleOutlined />;
}

export default function AgentRunDetailPage() {
  const params = useParams<{ id: string }>();
  const run = runs.find((item) => item.id === params.id) ?? null;
  const workflow = run ? workflows.find((item) => item.id === run.workflowId) ?? null : null;
  const initialNodeId = workflow?.nodes.find((node) => node.name === run?.currentNode)?.id ?? workflow?.nodes[0]?.id ?? "";
  const [selectedNodeId, setSelectedNodeId] = useState(initialNodeId);

  if (!run || !workflow) {
    return (
      <main className="page-frame agents-page agent-run-detail-page">
        <section className="agents-management-panel">
          <div className="agents-empty-runs"><Empty description="没有找到这次运行。" /></div>
        </section>
      </main>
    );
  }

  const nodeRows = workflow.nodes.map((node) => {
    const execution = run.nodeExecutions.find((item) => item.nodeId === node.id);
    const skill = skills.find((item) => item.id === node.skillId) ?? skills[0];

    return {
      node,
      skill,
      execution: execution ?? {
        nodeId: node.id,
        status: "pending" as RunNodeStatus,
        summary: "这个节点还没有开始运行。",
        output: node.output
      }
    };
  });
  const completedCount = nodeRows.filter((item) => item.execution.status === "completed").length;
  const selectedRow = nodeRows.find((item) => item.node.id === selectedNodeId) ?? nodeRows[0];
  const runTitle = run.taskTitle;

  function rerunTask() {
    message.success(`已发起 re-run：${runTitle}`);
  }

  function rerunNode() {
    message.success(`已发起 re-run：${selectedRow.node.name}`);
  }

  return (
    <main className="page-frame agents-page agent-run-detail-page">
      <section className="agents-header">
        <div>
          <span className="page-kicker">Run detail</span>
          <Typography.Title className="page-title">{run.taskTitle}</Typography.Title>
        </div>
        <div className="agents-header-meta">
          <span className={`agents-run-detail-status agents-run-detail-${run.status}`}>{runStatusLabel[run.status]}</span>
          <span>{run.id}</span>
          <span>{run.startedAt}</span>
        </div>
      </section>

      <section className="agent-run-detail-shell">
        <div className="agents-management-panel agent-run-timeline-panel">
          <div className="agents-management-head">
            <div>
              <Typography.Title level={3}>节点运行情况</Typography.Title>
              <p>{workflow.name} · {completedCount}/{workflow.nodes.length} 个节点已完成</p>
            </div>
            <button className="agent-run-rerun-button" type="button" onClick={rerunTask}>
              re-run
            </button>
          </div>

          <div className="agent-run-node-list">
            {nodeRows.map(({ node, skill, execution }, index) => (
              <button
                className={`agent-run-node-card agent-run-node-${execution.status}${selectedRow.node.id === node.id ? " is-active" : ""}`}
                key={node.id}
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
              >
                <span className="agent-run-node-rail">
                  <span className="agent-run-node-index">{index + 1}</span>
                </span>
                <div className="agent-run-node-main">
                  <div className="agent-run-node-head">
                    <div>
                      <strong>{node.name}</strong>
                      <small>{skill.name} · {node.input} → {execution.output ?? node.output}</small>
                    </div>
                    <Tag className={`agent-run-node-tag agent-run-node-tag-${execution.status}`}>
                      {statusIcon(execution.status)}
                      {runNodeStatusLabel[execution.status]}
                    </Tag>
                  </div>

                  <p>{execution.summary}</p>

                  <div className="agent-run-node-meta">
                    <span>开始：{execution.startedAt ?? "-"}</span>
                    <span>结束：{execution.endedAt ?? "-"}</span>
                    <span>耗时：{execution.duration ?? "-"}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <aside className="agents-config-card agent-run-side-card">
          <div className="agent-run-side-toolbar">
            <div className="agents-panel-title">节点详情</div>
            <button className="agent-run-rerun-button agent-run-node-rerun-button" type="button" onClick={rerunNode}>
              re-run
            </button>
          </div>
          <div className="agent-run-side-head">
            <div>
              <Typography.Title level={4}>{selectedRow.node.name}</Typography.Title>
              <small>{run.id} · {run.taskTitle}</small>
            </div>
            <Tag className={`agent-run-node-tag agent-run-node-tag-${selectedRow.execution.status}`}>
              {statusIcon(selectedRow.execution.status)}
              {runNodeStatusLabel[selectedRow.execution.status]}
            </Tag>
          </div>
          <div className="agent-run-side-body">
            <p className="agent-run-side-summary">{selectedRow.execution.summary}</p>
            <div className="agents-skill-info">
              <span><strong>Workflow</strong>{workflow.name}</span>
              <span><strong>Skill</strong>{selectedRow.skill.name}</span>
              <span><strong>节点输入</strong>{selectedRow.node.input}</span>
              <span><strong>节点输出</strong>{selectedRow.execution.output ?? selectedRow.node.output}</span>
              <span><strong>开始时间</strong>{selectedRow.execution.startedAt ?? "-"}</span>
              <span><strong>结束时间</strong>{selectedRow.execution.endedAt ?? "-"}</span>
              <span><strong>耗时</strong>{selectedRow.execution.duration ?? "-"}</span>
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
