import { Body, Controller, Delete, Get, Inject, Param, Post, Put } from "@nestjs/common";
import { WorkflowRecord, WorkflowRuntimeStatus, WorkflowService, WorkflowTestRunRecord } from "./workflow.service";

type WorkflowPayload = {
  name?: string;
  description?: string;
  runtimeStatus?: WorkflowRuntimeStatus;
  nodes?: unknown;
};

type WorkflowTestRunPayload = {
  inputText?: string;
  inputPath?: string;
};

type WorkflowProductionRunPayload = {
  taskId: string;
};

@Controller("workflows")
export class WorkflowController {
  constructor(@Inject(WorkflowService) private readonly workflows: WorkflowService) {}

  @Get()
  async list(): Promise<{ items: WorkflowRecord[] }> {
    return { items: await this.workflows.list() };
  }

  @Get(":id")
  async get(@Param("id") id: string): Promise<WorkflowRecord> {
    return this.workflows.get(id);
  }

  @Post()
  async create(@Body() body: WorkflowPayload = {}): Promise<WorkflowRecord> {
    return this.workflows.create(body);
  }

  @Put(":id")
  async update(@Param("id") id: string, @Body() body: Partial<WorkflowPayload>): Promise<WorkflowRecord> {
    return this.workflows.update(id, body);
  }

  @Post(":id/test-run")
  async testRun(@Param("id") id: string, @Body() body: WorkflowTestRunPayload = {}): Promise<WorkflowTestRunRecord> {
    return this.workflows.enqueueTestRun(id, body);
  }

  @Get(":id/test-run/:runId")
  async getTestRun(@Param("id") id: string, @Param("runId") runId: string): Promise<WorkflowTestRunRecord> {
    return this.workflows.getTestRun(id, runId);
  }

  @Post(":id/runs")
  async productionRun(@Param("id") id: string, @Body() body: WorkflowProductionRunPayload): Promise<WorkflowTestRunRecord> {
    return this.workflows.enqueueProductionRun(id, { taskId: body.taskId });
  }

  @Get(":id/runs/:runId")
  async getRun(@Param("id") id: string, @Param("runId") runId: string): Promise<WorkflowTestRunRecord> {
    return this.workflows.getTestRun(id, runId);
  }

  @Post(":id/runs/:runId/approve")
  async approveRun(@Param("id") id: string, @Param("runId") runId: string): Promise<WorkflowTestRunRecord> {
    return this.workflows.approveRun(id, runId);
  }

  @Post(":id/runs/:runId/reject")
  async rejectRun(@Param("id") id: string, @Param("runId") runId: string): Promise<WorkflowTestRunRecord> {
    return this.workflows.rejectRun(id, runId);
  }

  @Delete(":id")
  async remove(@Param("id") id: string): Promise<{ ok: true }> {
    await this.workflows.remove(id);
    return { ok: true };
  }
}
