import { Body, Controller, Delete, Get, Inject, Param, Post, Put } from "@nestjs/common";
import { ParsedSkillMetadata, SkillRecord, SkillService } from "./skill.service";

type SkillPayload = {
  rawMd?: string;
  name?: string;
  description?: string;
  summary?: string;
  tags?: string[];
  displayInput?: string;
  displayOutput?: string;
};

@Controller("skills")
export class SkillController {
  constructor(@Inject(SkillService) private readonly skills: SkillService) {}

  @Get()
  async list(): Promise<{ items: SkillRecord[] }> {
    return { items: await this.skills.list() };
  }

  @Get(":id")
  async get(@Param("id") id: string): Promise<SkillRecord> {
    return this.skills.get(id);
  }

  @Post("parse")
  async parse(@Body("rawMd") rawMd: string): Promise<ParsedSkillMetadata> {
    return this.skills.parse(rawMd ?? "");
  }

  @Post("run")
  async run(@Body("rawMd") rawMd: string, @Body("message") message: string): Promise<{ output: string }> {
    return this.skills.run(rawMd ?? "", message ?? "");
  }

  @Post()
  async create(@Body() body: SkillPayload = {}): Promise<SkillRecord> {
    return this.skills.create({
      rawMd: body.rawMd ?? "",
      name: body.name ?? "",
      description: body.description ?? "",
      summary: body.summary ?? "",
      tags: Array.isArray(body.tags) ? body.tags : [],
      displayInput: body.displayInput ?? "",
      displayOutput: body.displayOutput ?? ""
    });
  }

  @Put(":id")
  async update(@Param("id") id: string, @Body() body: Partial<SkillPayload>): Promise<SkillRecord> {
    return this.skills.update(id, {
      rawMd: body.rawMd,
      name: body.name,
      description: body.description,
      summary: body.summary,
      tags: body.tags,
      displayInput: body.displayInput,
      displayOutput: body.displayOutput
    });
  }

  @Delete(":id")
  async remove(@Param("id") id: string): Promise<{ ok: true }> {
    await this.skills.remove(id);
    return { ok: true };
  }
}
