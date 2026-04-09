import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { WorkflowService } from './workflow.service';
import { WorkflowRun } from './interfaces/workflow.interfaces';

@WebSocketGateway({ cors: { origin: '*' } })
export class WorkflowGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(WorkflowGateway.name);

  constructor(private readonly workflowService: WorkflowService) {}

  afterInit() {
    this.workflowService.setUpdateCallback(
      (workflowId: string, run: WorkflowRun) => {
        this.server.emit('workflow:update', { workflowId, run });
      },
    );
    this.logger.log('WebSocket gateway initialized');
  }

  handleConnection(client: Socket) {
    this.logger.debug(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Client disconnected: ${client.id}`);
  }
}
