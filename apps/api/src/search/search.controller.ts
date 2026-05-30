import { Body, Controller, Post } from "@nestjs/common";
import { SearchService } from "./search.service";

@Controller("search")
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Post()
  async search(@Body() body: { query?: string; limit?: number }) {
    return this.searchService.search(body.query ?? "", Math.min(Math.max(body.limit ?? 8, 1), 20));
  }
}
