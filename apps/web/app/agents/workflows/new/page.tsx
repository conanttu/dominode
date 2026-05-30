"use client";

import { ArrowLeftOutlined } from "@ant-design/icons";
import { Empty, Spin, message } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createWorkflowShell } from "../../../../lib/api";

let workflowShellPromise: Promise<string> | null = null;

function createShellOnce(): Promise<string> {
  if (!workflowShellPromise) {
    workflowShellPromise = createWorkflowShell()
      .then((workflow) => workflow.id)
      .finally(() => {
        workflowShellPromise = null;
      });
  }
  return workflowShellPromise;
}

export default function NewWorkflowPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    createShellOnce()
      .then((id) => {
        if (!cancelled) router.replace(`/agents/workflows/${id}`);
      })
      .catch((err) => {
        if (cancelled) return;
        setFailed(true);
        message.error(err instanceof Error ? err.message : "初始化 workflow 失败");
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="page-frame agents-page agent-workflow-detail-page">
      <section className="agents-management-panel">
        {failed ? (
          <div className="agents-empty-runs">
            <Empty description="初始化 workflow 失败，请返回后重试。" />
            <Link className="agent-workflow-back" href="/agents"><ArrowLeftOutlined /> Workflows</Link>
          </div>
        ) : (
          <div style={{ padding: 48, textAlign: "center" }}><Spin /> 正在初始化 workflow...</div>
        )}
      </section>
    </main>
  );
}
