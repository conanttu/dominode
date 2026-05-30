"use client";

import { ArrowLeftOutlined } from "@ant-design/icons";
import { Empty, Spin, message } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createSkillShell } from "../../../../lib/api";

let skillShellPromise: Promise<string> | null = null;

function createShellOnce(): Promise<string> {
  if (!skillShellPromise) {
    skillShellPromise = createSkillShell()
      .then((skill) => skill.id)
      .finally(() => {
        skillShellPromise = null;
      });
  }
  return skillShellPromise;
}

export default function NewSkillPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    createShellOnce()
      .then((id) => {
        if (!cancelled) router.replace(`/agents/skills/${id}`);
      })
      .catch((err) => {
        if (cancelled) return;
        setFailed(true);
        message.error(err instanceof Error ? err.message : "初始化 skill 失败");
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="page-frame agents-page agent-skill-detail-page">
      <section className="agents-management-panel">
        {failed ? (
          <div className="agents-empty-runs">
            <Empty description="初始化 skill 失败，请返回后重试。" />
            <Link className="agent-workflow-back" href="/agents/skills"><ArrowLeftOutlined /> Skills</Link>
          </div>
        ) : (
          <div style={{ padding: 48, textAlign: "center" }}><Spin /> 正在初始化 skill...</div>
        )}
      </section>
    </main>
  );
}
