import { Body, Controller, Post } from "@nestjs/common";
import { EmptyDto } from "../contract/dto.js";
import { ApiData } from "../contract/openapi.js";
import { SpikeService } from "./spike.service.js";

@Controller("spike")
export class SpikeController {
  constructor(private readonly spikeService: SpikeService) {}

  @Post("test-rollback")
  @ApiData(201)
  async testRollback(@Body() _body: EmptyDto) {
    return this.spikeService.testRollback();
  }

  @Post("test-commit")
  @ApiData(201)
  async testCommit(@Body() _body: EmptyDto) {
    return this.spikeService.testCommit();
  }

  @Post("test-concurrency")
  @ApiData(201)
  async testConcurrency(@Body() _body: EmptyDto) {
    return this.spikeService.testConcurrency();
  }
}
