import { Controller, Post } from "@nestjs/common";
import { SpikeService } from "./spike.service.js";

@Controller("spike")
export class SpikeController {
  constructor(private readonly spikeService: SpikeService) {}

  @Post("test-rollback")
  async testRollback() {
    return this.spikeService.testRollback();
  }

  @Post("test-commit")
  async testCommit() {
    return this.spikeService.testCommit();
  }

  @Post("test-concurrency")
  async testConcurrency() {
    return this.spikeService.testConcurrency();
  }
}
