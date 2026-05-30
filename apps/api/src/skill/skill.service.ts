import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "crypto";
import { AiService, SkillRunResult } from "../ai/ai.service";
import { DbService } from "../db/db.service";

export type SkillRecord = {
  id: string;
  rawMd: string;
  name: string;
  description: string;
  summary: string;
  tags: string[];
  displayInput: string;
  displayOutput: string;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ParsedSkillMetadata = {
  name: string;
  description: string;
  summary: string;
  tags: string[];
  displayInput: string;
  displayOutput: string;
};

type FrontmatterResult = { frontmatter: Record<string, string>; body: string };

function compactWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function parseFrontmatter(md: string): FrontmatterResult {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { frontmatter: {}, body: md };

  const fm: Record<string, string> = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, "");
    if (!line || line.startsWith("#")) continue;
    if (/^\s/.test(rawLine)) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) fm[key] = value;
  }
  return { frontmatter: fm, body: match[2] };
}

function mapRow(row: Record<string, unknown>): SkillRecord {
  return {
    id: String(row.id),
    rawMd: String(row.raw_md ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    summary: String(row.summary ?? ""),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    displayInput: String(row.display_input ?? ""),
    displayOutput: String(row.display_output ?? ""),
    isDraft: row.is_draft === true,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString()
  };
}

@Injectable()
export class SkillService {
  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(AiService) private readonly ai: AiService
  ) {}

  async parse(rawMd: string): Promise<ParsedSkillMetadata> {
    const trimmed = rawMd?.trim();
    if (!trimmed) throw new BadRequestException("rawMd is required");

    const { frontmatter } = parseFrontmatter(trimmed);
    const fmName = compactWhitespace(frontmatter.name ?? "");
    const fmDescription = compactWhitespace(frontmatter.description ?? "");

    const existingTags = await this.collectTagPool();
    const filled = await this.ai.fillSkillMetadata({ rawMd: trimmed, existingTags });

    return {
      name: fmName || "未命名 skill",
      description: fmDescription || filled.displayOutput.slice(0, 60) || "这份 skill 暂无描述。",
      summary: filled.summary || fmDescription || "根据 Skill 文档执行指定能力。",
      tags: filled.tags,
      displayInput: filled.displayInput,
      displayOutput: filled.displayOutput
    };
  }

  async run(rawMd: string, message: string): Promise<SkillRunResult> {
    const trimmed = rawMd?.trim();
    if (!trimmed) throw new BadRequestException("rawMd is required");
    if (!message?.trim()) throw new BadRequestException("message is required");
    return this.ai.runSkill({ rawMd: trimmed, message });
  }

  async list(): Promise<SkillRecord[]> {
    const rows = await this.db.query(
      `SELECT * FROM agent_skills WHERE is_draft = false ORDER BY created_at DESC`
    );
    return rows.map(mapRow);
  }

  async get(id: string): Promise<SkillRecord> {
    const rows = await this.db.query(`SELECT * FROM agent_skills WHERE id = $1`, [id]);
    if (rows.length === 0) throw new NotFoundException("Skill not found");
    return mapRow(rows[0]);
  }

  async create(input: {
    rawMd?: string;
    name?: string;
    description?: string;
    summary?: string;
    tags?: string[];
    displayInput?: string;
    displayOutput?: string;
  }): Promise<SkillRecord> {
    const id = randomUUID();
    const rawMd = input.rawMd ?? "";
    const name = compactWhitespace(input.name ?? "").slice(0, 80);
    const description = compactWhitespace(input.description ?? "").slice(0, 280);
    const summary = compactWhitespace(input.summary || input.description || "").slice(0, 160);
    const isDraft = !rawMd.trim() || !name;
    const [row] = await this.db.query(
      `INSERT INTO agent_skills (id, raw_md, name, description, summary, tags, display_input, display_output, is_draft)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        id,
        rawMd,
        name,
        description,
        summary,
        sanitizeTags(input.tags ?? []),
        compactWhitespace(input.displayInput ?? "").slice(0, 40),
        compactWhitespace(input.displayOutput ?? "").slice(0, 40),
        isDraft
      ]
    );
    return mapRow(row);
  }

  async update(id: string, input: {
    rawMd?: string;
    name?: string;
    description?: string;
    summary?: string;
    tags?: string[];
    displayInput?: string;
    displayOutput?: string;
  }): Promise<SkillRecord> {
    const current = await this.get(id);
    const next = {
      rawMd: input.rawMd ?? current.rawMd,
      name: input.name !== undefined ? compactWhitespace(input.name).slice(0, 80) : current.name,
      description: input.description !== undefined ? compactWhitespace(input.description).slice(0, 280) : current.description,
      summary: input.summary !== undefined ? compactWhitespace(input.summary || input.description || current.description).slice(0, 160) : current.summary,
      tags: input.tags !== undefined ? sanitizeTags(input.tags) : current.tags,
      displayInput: input.displayInput !== undefined ? compactWhitespace(input.displayInput).slice(0, 40) : current.displayInput,
      displayOutput: input.displayOutput !== undefined ? compactWhitespace(input.displayOutput).slice(0, 40) : current.displayOutput
    };
    this.assertContent(next);

    const [row] = await this.db.query(
      `UPDATE agent_skills
         SET raw_md = $2,
             name = $3,
             description = $4,
             summary = $5,
             tags = $6,
             display_input = $7,
             display_output = $8,
             is_draft = false,
             updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [id, next.rawMd, next.name, next.description, next.summary, next.tags, next.displayInput, next.displayOutput]
    );
    return mapRow(row);
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    await this.db.query(`DELETE FROM agent_skills WHERE id = $1`, [id]);
  }

  private assertContent(input: { rawMd: string; name: string }): void {
    if (!input.rawMd || !input.rawMd.trim()) throw new BadRequestException("rawMd is required");
    if (!input.name || !input.name.trim()) throw new BadRequestException("name is required");
  }

  private async collectTagPool(): Promise<string[]> {
    const rows = await this.db.query<{ tag: string }>(
      `SELECT DISTINCT unnest(tags) AS tag FROM agent_skills WHERE is_draft = false AND array_length(tags, 1) > 0 LIMIT 60`
    );
    return rows.map((row) => row.tag).filter(Boolean);
  }
}

function sanitizeTags(tags: string[]): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const cleaned = compactWhitespace(String(raw)).slice(0, 12);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= 6) break;
  }
  return result;
}
