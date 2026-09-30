import { Controller, Get } from "@nestjs/common";
import { ApiData } from "./contract/openapi.js";

@Controller("health")
export class HealthController {
  @Get()
  @ApiData(200, { type: "object", required: ["status", "service"], properties: {
    status: { type: "string", enum: ["ok"] }, service: { type: "string", enum: ["api"] },
  } })
  health() { return { status: "ok", service: "api" }; }
}
