import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { WorkflowService } from './workflow.service';

@Controller('api/workflows')
export class WorkflowController {
  constructor(private readonly workflowService: WorkflowService) {}

  @Post()
  async start(@Body('repName') repName: string) {
    if (!repName || typeof repName !== 'string') {
      throw new HttpException(
        'repName is required',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.workflowService.startWorkflow(repName);
  }

  @Get()
  async list() {
    return this.workflowService.listWorkflows();
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const run = await this.workflowService.getWorkflow(id);
    if (!run) {
      throw new HttpException('Workflow not found', HttpStatus.NOT_FOUND);
    }
    return run;
  }

  @Post(':id/resume')
  async resume(@Param('id') id: string) {
    try {
      return await this.workflowService.resumeWorkflow(id);
    } catch (err) {
      const error = err as Error;
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }
}
