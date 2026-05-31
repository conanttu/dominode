import { Module } from "@nestjs/common";
import { SkillController } from "./skill.controller";
import { SkillService } from "./skill.service";
import { DbModule } from "../db/db.module";
import { AiModule } from "../ai/ai.module";

@Module({
  imports: [DbModule, AiModule],
  controllers: [SkillController],
  providers: [SkillService],
  exports: [SkillService]
})
export class SkillModule {}
