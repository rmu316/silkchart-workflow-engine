import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

export interface StepState {
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: Record<string, unknown>;
  error?: string;
  errorType?: 'transient' | 'fatal';
  attempts: number;
  maxRetries: number;
  startedAt?: string;
  completedAt?: string;
}

export interface WorkflowRun {
  id: string;
  status: 'running' | 'completed' | 'failed' | 'paused';
  currentStepIndex: number;
  steps: StepState[];
  context: {
    interviewId: string;
    repName: string;
    [key: string]: unknown;
  };
  createdAt: string;
  updatedAt: string;
}

const API_BASE = '/api/workflows';

export function useWorkflows() {
  const [workflows, setWorkflows] = useState<WorkflowRun[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchWorkflows = useCallback(async () => {
    try {
      const res = await fetch(API_BASE);
      const data = await res.json();
      setWorkflows(data);
    } catch {
      // Will retry on next poll
    }
  }, []);

  // WebSocket setup with polling fallback
  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      // Stop polling when WebSocket connects
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
      // Start polling as fallback
      if (!pollingRef.current) {
        pollingRef.current = setInterval(fetchWorkflows, 2000);
      }
    });

    socket.on(
      'workflow:update',
      ({ run }: { workflowId: string; run: WorkflowRun }) => {
        setWorkflows((prev) => {
          const idx = prev.findIndex((w) => w.id === run.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = run;
            return next;
          }
          return [run, ...prev];
        });
      },
    );

    // Initial fetch
    fetchWorkflows();

    // Start polling as fallback until WebSocket connects
    pollingRef.current = setInterval(fetchWorkflows, 2000);

    return () => {
      socket.disconnect();
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [fetchWorkflows]);

  const startWorkflow = useCallback(async (repName: string) => {
    const res = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repName }),
    });
    const run = await res.json();
    setWorkflows((prev) => [run, ...prev.filter((w) => w.id !== run.id)]);
    return run;
  }, []);

  const resumeWorkflow = useCallback(async (id: string) => {
    const res = await fetch(`${API_BASE}/${id}/resume`, { method: 'POST' });
    const run = await res.json();
    setWorkflows((prev) =>
      prev.map((w) => (w.id === run.id ? run : w)),
    );
    return run;
  }, []);

  return { workflows, connected, startWorkflow, resumeWorkflow };
}
