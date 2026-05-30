"use client";

import { ArrowLeftOutlined, LoadingOutlined, PlayCircleOutlined, ReloadOutlined, SaveOutlined } from "@ant-design/icons";
import { Alert, Input, Modal, Spin, Tag, message } from "antd";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseSkill, runSkill } from "../../../lib/api";
import type { ParsedSkillMetadata, Skill } from "../../../lib/types";

type SkillFormState = {
  rawMd: string;
  name: string;
  description: string;
  summary: string;
  tags: string[];
  displayInput: string;
  displayOutput: string;
};

type Props = {
  initial?: Skill;
  saving: boolean;
  onSave: (state: SkillFormState) => Promise<void> | void;
};

const EMPTY_STATE: SkillFormState = {
  rawMd: "",
  name: "",
  description: "",
  summary: "",
  tags: [],
  displayInput: "",
  displayOutput: ""
};

export default function SkillEditor({ initial, saving, onSave }: Props) {
  const [state, setState] = useState<SkillFormState>(() => mapInitial(initial));
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [runInput, setRunInput] = useState("");
  const [runOutput, setRunOutput] = useState("");
  const [running, setRunning] = useState(false);
  const autoParsedRef = useRef(false);

  useEffect(() => {
    setState(mapInitial(initial));
    autoParsedRef.current = Boolean(initial?.rawMd.trim());
    setDirty(false);
  }, [initial?.id]);

  const runParse = useCallback(async (rawMd: string, mode: "auto" | "manual") => {
    setParsing(true);
    setParseError(null);
    try {
      const parsed = await parseSkill(rawMd);
      setState((prev) => applyParsedToState(prev, parsed, mode));
      if (mode === "manual") {
        setDirty(true);
        message.success("已用模型重新解析元数据。");
      }
    } catch (error) {
      setParseError(error instanceof Error ? error.message : "解析失败");
    } finally {
      setParsing(false);
    }
  }, []);

  function handlePaste(value: string) {
    setState((prev) => ({ ...prev, rawMd: value }));
    setDirty(true);
    if (!value.trim()) {
      autoParsedRef.current = false;
      return;
    }
    if (autoParsedRef.current) return;
    autoParsedRef.current = true;
    void runParse(value, "auto");
  }

  function updateField<K extends keyof SkillFormState>(key: K, value: SkillFormState[K]) {
    setState((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  async function handleSave() {
    if (!state.rawMd.trim()) {
      message.warning("请先粘贴 skill 文档。");
      return;
    }
    if (!state.name.trim()) {
      message.warning("名称不能为空。");
      return;
    }
    await onSave(state);
    setDirty(false);
  }

  async function handleRunSkill() {
    if (!state.rawMd.trim()) {
      message.warning("请先粘贴 skill 文档。");
      return;
    }
    if (!runInput.trim()) {
      message.warning("请输入测试对话。");
      return;
    }
    setRunning(true);
    setRunOutput("");
    try {
      const result = await runSkill(state.rawMd, runInput);
      setRunOutput(result.output);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "运行失败");
    } finally {
      setRunning(false);
    }
  }

  const visibleTags = state.tags.slice(0, 3);
  const hiddenTagCount = state.tags.length - visibleTags.length;

  return (
    <>
      <div className="agents-management-head agent-skill-editor-head">
        <Link className="agent-workflow-back" href="/agents/skills"><ArrowLeftOutlined /> Skills</Link>
        <div className="agent-skill-editor-actions">
          <button
            type="button"
            className="agent-skill-action-button agent-skill-action-parse"
            disabled={parsing || !state.rawMd.trim()}
            onClick={() => runParse(state.rawMd, "manual")}
          >
            {parsing ? <LoadingOutlined /> : <ReloadOutlined />} {parsing ? "解析中…" : "解析"}
          </button>
          <button
            type="button"
            className="agent-skill-action-button agent-skill-action-test"
            disabled={!state.rawMd.trim()}
            onClick={() => setRunOpen(true)}
          >
            <PlayCircleOutlined /> 测试运行
          </button>
          <button
            type="button"
            className="agent-skill-action-button agent-skill-action-save"
            disabled={saving || parsing || !state.rawMd.trim() || !state.name.trim()}
            onClick={handleSave}
          >
            <SaveOutlined /> {saving ? "保存中…" : "保存"}
            {dirty && <span className="agent-skill-dirty-dot" aria-label="有未保存改动" />}
          </button>
        </div>
      </div>

      <div className="agent-skill-editor-body">
        <section className="agent-skill-editor-main">
          <section className="agent-skill-editor-card agent-skill-document-card">
            <Input.TextArea
              value={state.rawMd}
              onChange={(event) => handlePaste(event.target.value)}
              autoSize={{ minRows: 18, maxRows: 40 }}
              placeholder={`---\nname: my-skill\ndescription: ...\n---\n\n# Instructions\n...`}
              spellCheck={false}
            />
          </section>
        </section>

        <aside className="agent-skill-editor-side">
          {parseError && (
            <Alert
              type="error"
              showIcon
              message="解析失败"
              description={parseError}
              style={{ marginBottom: 12 }}
            />
          )}

          <div className="agent-skill-editor-card agent-skill-meta-card">
            <section className="agent-skill-console-section agent-skill-meta-fields">
              <div className="agent-skill-section-head"></div>
              <div className="agent-skill-field">
                <span>名称</span>
                <Input
                  value={state.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  placeholder="例：任务上下文读取"
                />
              </div>

              <div className="agent-skill-field">
                <span>描述</span>
                <Input.TextArea
                  value={state.description}
                  onChange={(event) => updateField("description", event.target.value)}
                  autoSize={{ minRows: 2, maxRows: 4 }}
                  placeholder="一句话说明这个 skill 的用途和适用场景。"
                />
              </div>

              <div className="agent-skill-field">
                <span>摘要</span>
                <div className="agent-skill-summary-box">
                  {state.summary || "解析后会在这里展示 workflow 节点使用的摘要。"}
                </div>
              </div>
            </section>

            <section className="agent-skill-console-section agent-skill-readonly-card">
              <div className="agent-skill-flow">
                <div className="agent-skill-flow-item">
                  <span className="agent-skill-flow-index">1</span>
                  <div className="agent-skill-flow-copy">
                    <small>标签</small>
                    <div className="agent-skill-tags agent-skill-tags-readonly">
                      {visibleTags.length === 0 ? <Tag color="default">未分类</Tag> : visibleTags.map((tag, index) => <Tag key={tag} color={skillTagColor(tag, index)}>{tag}</Tag>)}
                      {hiddenTagCount > 0 && <Tag>+{hiddenTagCount}</Tag>}
                    </div>
                  </div>
                </div>
                <div className="agent-skill-flow-item">
                  <span className="agent-skill-flow-index">2</span>
                  <div className="agent-skill-flow-copy">
                    <small>输入</small>
                    <strong>{state.displayInput || "无"}</strong>
                  </div>
                </div>
                <div className="agent-skill-flow-item">
                  <span className="agent-skill-flow-index">3</span>
                  <div className="agent-skill-flow-copy">
                    <small>输出</small>
                    <strong>{state.displayOutput || "无"}</strong>
                  </div>
                </div>
              </div>
            </section>

          </div>
        </aside>
      </div>

      <Modal
        title="测试运行"
        open={runOpen}
        onCancel={() => setRunOpen(false)}
        footer={null}
        width="min(1080px, calc(100vw - 48px))"
        destroyOnHidden
        className="agent-skill-run-dialog"
      >
        <div className="agent-skill-run-modal">
          <section className="agent-skill-run-input-panel">
            <div className="agent-skill-section-head">
              <span>用户输入</span>
              <button
                type="button"
                className="agent-skill-action-button agent-skill-action-test"
                disabled={running || !runInput.trim() || !state.rawMd.trim()}
                onClick={handleRunSkill}
              >
                <PlayCircleOutlined /> {running ? "运行中…" : "运行"}
              </button>
            </div>
            <Input.TextArea
              value={runInput}
              onChange={(event) => setRunInput(event.target.value)}
              placeholder="输入一段你希望这个 skill 处理的用户消息..."
            />
          </section>

          <section className="agent-skill-run-result">
            <div className="agents-panel-title">运行结果</div>
            {running ? (
              <div className="agent-skill-run-loading"><Spin /> 正在运行 skill...</div>
            ) : runOutput ? (
              <pre>{runOutput}</pre>
            ) : (
              <p>运行后会在这里展示输出。</p>
            )}
          </section>
        </div>
      </Modal>
    </>
  );
}

function mapInitial(initial?: Skill): SkillFormState {
  if (!initial) return EMPTY_STATE;
  return {
    rawMd: initial.rawMd,
    name: initial.name,
    description: initial.description,
    summary: initial.summary ?? "",
    tags: initial.tags,
    displayInput: initial.displayInput,
    displayOutput: initial.displayOutput
  };
}

function applyParsedToState(prev: SkillFormState, parsed: ParsedSkillMetadata, mode: "auto" | "manual"): SkillFormState {
  if (mode === "manual") {
    return {
      ...prev,
      name: parsed.name,
      description: parsed.description,
      summary: parsed.summary,
      tags: parsed.tags,
      displayInput: parsed.displayInput,
      displayOutput: parsed.displayOutput
    };
  }
  return {
    ...prev,
    name: prev.name || parsed.name,
    description: prev.description || parsed.description,
    summary: prev.summary || parsed.summary,
    tags: prev.tags.length > 0 ? prev.tags : parsed.tags,
    displayInput: prev.displayInput || parsed.displayInput,
    displayOutput: prev.displayOutput || parsed.displayOutput
  };
}

const SKILL_TAG_COLORS = ["blue", "cyan", "green", "gold", "orange", "volcano", "magenta", "geekblue"];

function skillTagColor(tag: string, index: number): string {
  const seed = Array.from(tag).reduce((sum, char) => sum + char.charCodeAt(0), index);
  return SKILL_TAG_COLORS[seed % SKILL_TAG_COLORS.length];
}
