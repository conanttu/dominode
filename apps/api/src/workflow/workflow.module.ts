import { Module } from "@nestjs/common";
import { WorkflowController } from "./workflow.controller";
import { WorkflowService } from "./workflow.service";
import { DbModule } from "../db/db.module";
import { SkillModule } from "../skill/skill.module";
import { AiModule } from "../ai/ai.module";

@Module({
  imports: [DbModule, SkillModule, AiModule],
  controllers: [WorkflowController],
  providers: [WorkflowService],
  exports: [WorkflowService]
})
export class WorkflowModule {}
