"use client";

import { Empty, Spin, message } from "antd";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getSkill, updateSkill } from "../../../../lib/api";
import type { Skill } from "../../../../lib/types";
import SkillEditor from "../SkillEditor";

export default function AgentSkillDetailPage() {
  const params = useParams<{ id: string }>();

  const [skill, setSkill] = useState<Skill | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setNotFound(false);
      if (!params.id) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const result = await getSkill(params.id);
        if (!cancelled) setSkill(result);
      } catch (err) {
        if (!cancelled) {
          setNotFound(true);
          const msg = err instanceof Error ? err.message : "未找到";
          message.error(msg);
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

  async function handleSave(payload: {
    rawMd: string;
    name: string;
    description: string;
    summary: string;
    tags: string[];
    displayInput: string;
    displayOutput: string;
  }) {
    setSaving(true);
    try {
      const updated = await updateSkill(params.id, payload);
      setSkill(updated);
      message.success("已保存。");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="page-frame agents-page agent-skill-detail-page">
        <section className="agents-management-panel"><div style={{ padding: 48, textAlign: "center" }}><Spin /></div></section>
      </main>
    );
  }

  if (notFound || !skill) {
    return (
      <main className="page-frame agents-page agent-skill-detail-page">
        <section className="agents-management-panel">
          <div className="agents-empty-runs"><Empty description="没有找到这个 skill。" /></div>
        </section>
      </main>
    );
  }

  return (
    <main className="page-frame agents-page agent-skill-detail-page">
      <section className="agents-management-panel agent-skill-detail-panel">
        <SkillEditor
          initial={skill ?? undefined}
          saving={saving}
          onSave={handleSave}
        />
      </section>
    </main>
  );
}
