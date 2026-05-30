import { Injectable, Logger } from "@nestjs/common";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { appConfig } from "../config";
import type { ItemKind } from "../item/item.types";
import type { SearchHit } from "../search/search.types";

export type ItemAnalysis = {
  title: string;
  bodyText: string;
  summary: string;
  tags: string[];
  suggestions: string[];
};

export type SearchAnswer = {
  answer: string;
  suggestions: string[];
};

export type SkillMetadataFill = {
  summary: string;
  tags: string[];
  displayInput: string;
  displayOutput: string;
};

export type SkillRunResult = {
  output: string;
};

export type WorkflowNodeRunResult = {
  outputPath: string;
  content: string;
  notes: string;
};

const logger = new Logger("AiService");

function textFromMessageContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text: unknown }).text ?? "");
        }
        return "";
      })
      .join("\n");
  }
  return String(content ?? "");
}

function parseJsonObject<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return fallback;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return fallback;
    }
  }
}

function compactWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function fallbackTitle(text: string): string {
  const compact = compactWhitespace(text);
  return compact.slice(0, 48) || "未命名记录";
}

function normalizeVector(vector: number[]): number[] {
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / magnitude);
}

function localEmbedding(text: string, dimensions: number): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = compactWhitespace(text.toLowerCase()).split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
  const source = tokens.length > 0 ? tokens : [text || "empty"];

  for (const token of source) {
    let hash = 2166136261;
    for (let index = 0; index < token.length; index += 1) {
      hash ^= token.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    const bucket = Math.abs(hash) % dimensions;
    vector[bucket] += 1;
  }

  return normalizeVector(vector);
}

@Injectable()
export class AiService {
  private readonly embeddings?: OpenAIEmbeddings;
  private readonly llm?: ChatOpenAI;

  constructor() {
    if (appConfig.openaiApiKey) {
      this.embeddings = new OpenAIEmbeddings({
        apiKey: appConfig.openaiApiKey,
        model: appConfig.openaiEmbeddingModel,
        dimensions: appConfig.embeddingDim
      });
      this.llm = new ChatOpenAI({
        apiKey: appConfig.openaiApiKey,
        model: appConfig.openaiChatModel
      });
    } else {
      logger.warn("OPENAI_API_KEY is empty. Using local fallback embeddings and summaries.");
    }
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (!this.embeddings) {
      return texts.map((text) => localEmbedding(text, appConfig.embeddingDim));
    }
    return this.embeddings.embedDocuments(texts);
  }

  async embedQuery(query: string): Promise<number[]> {
    if (!this.embeddings) return localEmbedding(query, appConfig.embeddingDim);
    return this.embeddings.embedQuery(query);
  }

  async analyzeItem(itemKind: ItemKind, text: string, filenames: string[]): Promise<ItemAnalysis> {
    const fallback: ItemAnalysis = {
      title: fallbackTitle(text),
      bodyText: compactWhitespace(text).slice(0, 800),
      summary: compactWhitespace(text).slice(0, 280) || "这个记录暂时没有可提取的文本内容。",
      tags: filenames.length > 0 ? ["附件", "待整理"] : ["文本", "待整理"],
      suggestions: itemKind === "task" ? ["明确验收标准", "拆分下一步动作", "补充截止时间"] : []
    };

    if (!this.llm) return fallback;

    const clipped = text.slice(0, 12000);
    const taskInstruction = itemKind === "task"
      ? "这是一个任务。请解析任务标题、内容主体、120字以内摘要、3到6个标签，以及3到5条参考建议。参考建议要可执行，帮助用户推进任务。"
      : "这是一个物料/语料。请生成简洁标题、内容主体、120字以内摘要、3到6个标签，以及可选参考建议。";
    const response = await this.llm.invoke([
      new SystemMessage(
        "你是一个个人知识库和任务整理助手。只返回 JSON，不要使用 Markdown。字段：title string、bodyText string、summary string、tags string[]、suggestions string[]。"
      ),
      new HumanMessage(
        `${taskInstruction}\n文件名：${filenames.join(", ") || "无"}\n内容：\n${clipped}`
      )
    ]);

    const parsed = parseJsonObject<ItemAnalysis>(textFromMessageContent(response.content), fallback);
    return {
      title: compactWhitespace(parsed.title || fallback.title).slice(0, 80),
      bodyText: compactWhitespace(parsed.bodyText || fallback.bodyText).slice(0, 1600),
      summary: compactWhitespace(parsed.summary || fallback.summary).slice(0, 500),
      tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 8) : fallback.tags,
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.map(String).slice(0, 6) : fallback.suggestions
    };
  }

  async answerSearch(query: string, hits: SearchHit[]): Promise<SearchAnswer> {
    const fallback: SearchAnswer = {
      answer: hits.length
        ? `找到 ${hits.length} 条相关片段。最相关的是「${hits[0]?.title ?? "未命名记录"}」。`
        : "没有找到足够相关的内容，可以换一个关键词或先添加更多记录。",
      suggestions: hits.length ? ["查看最相关卡片", "补充更多上下文", "用更具体的关键词搜索"] : ["换一个关键词", "先新增任务或物料", "上传相关文件后再搜"]
    };

    if (!this.llm || hits.length === 0) return fallback;

    const contexts = hits.slice(0, 8).map((hit, index) => {
      return `#${index + 1} title=${hit.title} score=${hit.score.toFixed(3)}\n${hit.content.slice(0, 1000)}`;
    }).join("\n---\n");

    const response = await this.llm.invoke([
      new SystemMessage(
        "你是一个知识库搜索助手。基于给定片段回答，不要编造。只返回 JSON：answer string、suggestions string[]。"
      ),
      new HumanMessage(`用户搜索：${query}\n\n候选片段：\n${contexts}`)
    ]);

    const parsed = parseJsonObject<SearchAnswer>(textFromMessageContent(response.content), fallback);
    return {
      answer: compactWhitespace(parsed.answer || fallback.answer),
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.map(String).slice(0, 6) : fallback.suggestions
    };
  }

  async fillSkillMetadata(input: { rawMd: string; existingTags?: string[] }): Promise<SkillMetadataFill> {
    const fallback: SkillMetadataFill = {
      summary: "根据 Skill 文档执行指定能力。",
      tags: ["待分类"],
      displayInput: "未识别",
      displayOutput: "未识别"
    };

    if (!this.llm) return fallback;

    const tagPoolHint = input.existingTags && input.existingTags.length > 0
      ? `Prefer choosing from these existing tags to keep the catalog consistent. Add a new tag only if none of them fit: ${input.existingTags.join(", ")}.`
      : "There is no existing tag pool. You may create concise Chinese tags that match common software-agent capability categories.";

    const clipped = input.rawMd.slice(0, 8000);
    const response = await this.llm.invoke([
      new SystemMessage(
        [
          "You are a metadata extraction assistant for Claude Skills.",
          "The input is a Claude Skill markdown document with YAML frontmatter and an instruction body.",
          "Infer concise display metadata fields from the document body.",
          "Return JSON only. Do not wrap the JSON in markdown. Do not add explanations.",
          "Field definitions:",
          "- summary: one Chinese sentence, 20-80 Chinese characters, summarizing the skill's overall purpose and core capability. Do not just restate input/output.",
          "- tags: an array of 1-3 short Chinese category tags, each 2-6 Chinese characters, describing the skill capability. " + tagPoolHint,
          "- displayInput: 5-30 Chinese characters describing what input the skill expects. Use natural language, not variable names.",
          "- displayOutput: 5-30 Chinese characters describing what the skill produces.",
          "Rules: all fields are required. If information is incomplete, provide the most reasonable guess. Do not return null, empty strings, or \"unknown\".",
          "schema: { summary: string, tags: string[], displayInput: string, displayOutput: string }"
        ].join("\n")
      ),
      new HumanMessage(`---SKILL DOCUMENT START---\n${clipped}\n---SKILL DOCUMENT END---`)
    ]);

    const parsed = parseJsonObject<SkillMetadataFill>(textFromMessageContent(response.content), fallback);
    return {
      summary: compactWhitespace(String(parsed.summary || fallback.summary)).slice(0, 120),
      tags: Array.isArray(parsed.tags) && parsed.tags.length > 0
        ? parsed.tags.map((tag) => compactWhitespace(String(tag)).slice(0, 12)).filter(Boolean).slice(0, 3)
        : fallback.tags,
      displayInput: compactWhitespace(String(parsed.displayInput || fallback.displayInput)).slice(0, 40),
      displayOutput: compactWhitespace(String(parsed.displayOutput || fallback.displayOutput)).slice(0, 40)
    };
  }

  async runSkill(input: { rawMd: string; message: string }): Promise<SkillRunResult> {
    const prompt = compactWhitespace(input.message).slice(0, 12000);
    if (!this.llm) {
      return {
        output: `本地未配置 OPENAI_API_KEY，无法真实运行 skill。\n\n测试输入：${prompt || "无"}`
      };
    }

    const clippedSkill = input.rawMd.slice(0, 16000);
    const response = await this.llm.invoke([
      new SystemMessage(
        [
          "You are testing a Claude Skill.",
          "Strictly follow the instructions in the provided Skill markdown when handling the test input.",
          "This is a test run. Do not modify external systems, and do not claim that real side effects have been performed.",
          "If the skill requires external files, tools, or missing context, clearly state what is missing and provide a verifiable simulated output.",
          "The response language must follow the test input: if the test input is primarily Chinese, respond in Chinese; if it is primarily English, respond in English.",
          "Do not use unordered lists that start with hyphens, such as \"- item\", because downstream parsing may not recognize them. When listing items, use numbered format such as \"1. ...\", \"2. ...\", \"3. ...\"."
        ].join("\n")
      ),
      new HumanMessage(
        `---SKILL DOCUMENT START---\n${clippedSkill}\n---SKILL DOCUMENT END---\n\n---TEST INPUT START---\n${prompt}\n---TEST INPUT END---`
      )
    ]);

    return { output: textFromMessageContent(response.content).trim() || "运行完成，但没有返回内容。" };
  }

  async runWorkflowNode(input: {
    rawMd: string;
    nodeName: string;
    skillName: string;
    hint?: string;
    artifacts: Array<{ path: string; content: string }>;
    expectedOutputPath: string;
    previousOutputPath?: string;
  }): Promise<WorkflowNodeRunResult> {
    if (!this.llm) {
      return {
        outputPath: input.expectedOutputPath,
        content: [
          `# Simulated Output: ${input.nodeName}`,
          "",
          "本地未配置 OPENAI_API_KEY，无法真实运行 workflow 节点。",
          "",
          "## Available Artifacts",
          ...input.artifacts.map((artifact, index) => `${index + 1}. ${artifact.path}`)
        ].join("\n"),
        notes: "local fallback"
      };
    }

    const clippedSkill = input.rawMd.slice(0, 16000);
    const workspace = input.artifacts
      .map((artifact) => {
        return [
          `FILE: ${artifact.path}`,
          "<<CONTENT",
          artifact.content.slice(0, 24000),
          "CONTENT"
        ].join("\n");
      })
      .join("\n\n---\n\n")
      .slice(0, 52000);

    const response = await this.llm.invoke([
      new SystemMessage(
        [
          "You are executing one node in a test workflow using a virtual workspace.",
          "Strictly follow the provided Claude Skill markdown.",
          "Do not access the real filesystem. Do not claim real external side effects.",
          "Treat the virtual workspace files in the user message as the only readable files.",
          "When the skill says to write a file, simulate the write by returning that file path and full Markdown content.",
          "Write the artifact content in the same primary language as the source input unless the skill explicitly requires another language.",
          "Return JSON only. Do not wrap it in markdown. Do not add prose outside JSON.",
          "Schema: { \"outputPath\": string, \"content\": string, \"notes\": string }.",
          "Use the expected output path unless the skill clearly requires a more specific output path.",
          "The content field must contain the complete artifact content for the node output."
        ].join("\n")
      ),
      new HumanMessage(
        [
          `---SKILL DOCUMENT START---\n${clippedSkill}\n---SKILL DOCUMENT END---`,
          `Node name: ${input.nodeName}`,
          `Skill name: ${input.skillName}`,
          `Expected output path: ${input.expectedOutputPath}`,
          input.previousOutputPath ? `Previous node output path: ${input.previousOutputPath}` : "",
          input.hint ? `Additional node hint:\n${input.hint}` : "",
          `---VIRTUAL WORKSPACE START---\n${workspace || "No files."}\n---VIRTUAL WORKSPACE END---`
        ].filter(Boolean).join("\n\n")
      )
    ]);

    const raw = textFromMessageContent(response.content).trim();
    const parsed = parseJsonObject<WorkflowNodeRunResult>(raw, {
      outputPath: input.expectedOutputPath,
      content: raw,
      notes: "model response was not valid JSON; using raw content"
    });

    return {
      outputPath: compactWhitespace(String(parsed.outputPath || input.expectedOutputPath)).slice(0, 220),
      content: String(parsed.content || raw || "运行完成，但没有返回内容。").trim(),
      notes: compactWhitespace(String(parsed.notes || "")).slice(0, 500)
    };
  }
}
