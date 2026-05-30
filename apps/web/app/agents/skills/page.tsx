"use client";

import { ArrowLeftOutlined, ArrowRightOutlined, DeleteOutlined, LoadingOutlined, PlusOutlined } from "@ant-design/icons";
import { Empty, Modal, Spin, Tag, Typography, message } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createSkillShell, deleteSkill, listSkills } from "../../../lib/api";
import type { Skill } from "../../../lib/types";

export default function AgentSkillsPage() {
  const router = useRouter();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creatingSkill, setCreatingSkill] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const items = await listSkills();
        if (!cancelled) setSkills(items);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "加载失败";
        if (!cancelled) {
          setError(msg);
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
  }, []);

  function openSkill(id: string) {
    router.push(`/agents/skills/${id}`);
  }

  async function openNewSkill() {
    if (creatingSkill) return;
    setCreatingSkill(true);
    try {
      const skill = await createSkillShell();
      router.push(`/agents/skills/${skill.id}`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "初始化 skill 失败");
    } finally {
      setCreatingSkill(false);
    }
  }

  function handleCardKeyDown(event: React.KeyboardEvent<HTMLDivElement>, id: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openSkill(id);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      await deleteSkill(deleteTarget.id);
      setSkills((items) => items.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      message.success("Skill 已删除。");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "删除失败");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <main className="page-frame agents-page agents-index-page">
      <section className="agents-management-panel">
        <div className="agents-management-head agents-skills-management-head">
          <div>
            <Link className="agent-workflow-back" href="/agents"><ArrowLeftOutlined /> Workflows</Link>
            <div className="agents-skills-title-row">
              <Typography.Title level={3}>Skill 管理</Typography.Title>
              {!loading && !error && <span className="agents-skills-count">{skills.length} 个</span>}
            </div>
          </div>
          <div className="agents-skills-head-actions">
            <button
              type="button"
              className="agent-skill-action-button agent-skill-action-test"
              disabled={creatingSkill}
              onClick={openNewSkill}
            >
              {creatingSkill ? <LoadingOutlined /> : <PlusOutlined />} New Skill
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 48, textAlign: "center" }}><Spin /></div>
        ) : error ? (
          <div className="agents-empty-runs"><Empty description={`加载失败：${error}`} /></div>
        ) : skills.length === 0 ? (
          <div className="agents-empty-runs">
            <Empty description="还没有 skill。点击右上角新建吧。" />
          </div>
        ) : (
          <div className="agents-management-grid agents-skill-grid">
            {skills.map((skill) => {
              const visibleTags = skill.tags.slice(0, 3);
              const hiddenTagCount = skill.tags.length - visibleTags.length;

              return (
                <div
                  key={skill.id}
                  className="agents-management-card agents-skill-card agents-skill-card-link"
                  role="link"
                  tabIndex={0}
                  onClick={() => openSkill(skill.id)}
                  onKeyDown={(event) => handleCardKeyDown(event, skill.id)}
                >
                  <div className="agents-skill-card-top">
                    <div>
                      <strong>{skill.name || "未命名 skill"}</strong>
                      <p>{skill.summary || skill.description || "暂无摘要"}</p>
                    </div>
                    <button
                      type="button"
                      className="agents-skill-delete-button"
                      aria-label={`删除 ${skill.name || "未命名 skill"}`}
                      disabled={deletingId === skill.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDeleteTarget(skill);
                      }}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <DeleteOutlined />
                    </button>
                  </div>
                  <div className="agents-skill-card-meta">
                    {visibleTags.length === 0 ? <Tag color="default">未分类</Tag> : visibleTags.map((tag, index) => <Tag key={tag} color={skillTagColor(tag, index)}>{tag}</Tag>)}
                    {hiddenTagCount > 0 && <Tag>+{hiddenTagCount}</Tag>}
                  </div>
                  <div className="agents-skill-card-io agents-skill-card-io-flow">
                    <span className="agents-skill-card-io-text">{skill.displayInput || "输入未解析"}</span>
                    <ArrowRightOutlined />
                    <span className="agents-skill-card-io-text">{skill.displayOutput || "输出未解析"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        title="删除 Skill？"
        open={Boolean(deleteTarget)}
        okText="删除"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={Boolean(deleteTarget && deletingId === deleteTarget.id)}
        onOk={handleDelete}
        onCancel={() => {
          if (!deletingId) setDeleteTarget(null);
        }}
        destroyOnHidden
      >
        <p>将删除「{deleteTarget?.name}」，此操作不可恢复。</p>
      </Modal>
    </main>
  );
}

const SKILL_TAG_COLORS = ["blue", "cyan", "green", "gold", "orange", "volcano", "magenta", "geekblue"];

function skillTagColor(tag: string, index: number): string {
  const seed = Array.from(tag).reduce((sum, char) => sum + char.charCodeAt(0), index);
  return SKILL_TAG_COLORS[seed % SKILL_TAG_COLORS.length];
}
