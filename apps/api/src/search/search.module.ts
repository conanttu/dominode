import { Module } from "@nestjs/common";
import { SearchController } from "./search.controller";
import { SearchService } from "./search.service";
import { DbModule } from "../db/db.module";
import { AiModule } from "../ai/ai.module";

@Module({
  imports: [DbModule, AiModule],
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService]
})
export class SearchModule {}
