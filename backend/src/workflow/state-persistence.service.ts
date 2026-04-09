import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { WorkflowRun } from './interfaces/workflow.interfaces';

@Injectable()
export class StatePersistenceService {
  private readonly logger = new Logger(StatePersistenceService.name);
  private readonly dataDir: string;

  constructor() {
    this.dataDir = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  private filePath(id: string): string {
    // Sanitize id to prevent path traversal
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.dataDir, `${safeId}.json`);
  }

  async save(run: WorkflowRun): Promise<void> {
    const filePath = this.filePath(run.id);
    const tmpPath = `${filePath}.tmp`;
    // Atomic write: write to temp file, then rename
    await fs.promises.writeFile(tmpPath, JSON.stringify(run, null, 2));
    await fs.promises.rename(tmpPath, filePath);
    this.logger.debug(`Saved workflow ${run.id}`);
  }

  async load(id: string): Promise<WorkflowRun | null> {
    const filePath = this.filePath(id);
    try {
      const data = await fs.promises.readFile(filePath, 'utf-8');
      return JSON.parse(data) as WorkflowRun;
    } catch {
      return null;
    }
  }

  async loadAll(): Promise<WorkflowRun[]> {
    try {
      const files = await fs.promises.readdir(this.dataDir);
      const runs: WorkflowRun[] = [];
      for (const file of files) {
        if (file.endsWith('.json')) {
          const data = await fs.promises.readFile(
            path.join(this.dataDir, file),
            'utf-8',
          );
          runs.push(JSON.parse(data) as WorkflowRun);
        }
      }
      return runs.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    } catch {
      return [];
    }
  }
}
