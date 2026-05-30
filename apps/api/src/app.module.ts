import { Module } from "@nestjs/common";
import { ItemModule } from "./item/item.module";
import { SearchModule } from "./search/search.module";
import { SkillModule } from "./skill/skill.module";
import { WorkflowModule } from "./workflow/workflow.module";

@Module({
  imports: [ItemModule, SearchModule, SkillModule, WorkflowModule]
})
export class AppModule {}
