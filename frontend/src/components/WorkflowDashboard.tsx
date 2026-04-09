import { useState } from 'react';
import { WorkflowRun } from '../hooks/useWorkflows';

const STATUS_DOT: Record<string, string> = {
  running: 'bg-blue-500 animate-pulse',
  completed: 'bg-green-500',
  failed: 'bg-red-500',
  paused: 'bg-yellow-500',
};

export function WorkflowDashboard({
  workflows,
  connected,
  onStart,
  onSelect,
}: {
  workflows: WorkflowRun[];
  connected: boolean;
  onStart: (repName: string) => void;
  onSelect: (id: string) => void;
}) {
  const [repName, setRepName] = useState('');

  const handleStart = () => {
    if (!repName.trim()) return;
    onStart(repName.trim());
    setRepName('');
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Workflow Engine</h1>
          <p className="text-sm text-gray-500">
            Post-interview AI coaching pipeline
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`inline-block h-2 w-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`}
          />
          {connected ? 'Live' : 'Polling'}
        </div>
      </div>

      <div className="mb-6 flex gap-2">
        <input
          type="text"
          placeholder="Sales rep name (e.g. Sarah Chen)"
          value={repName}
          onChange={(e) => setRepName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleStart()}
          className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <button
          onClick={handleStart}
          disabled={!repName.trim()}
          className="rounded-lg bg-blue-600 px-6 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Start Workflow
        </button>
      </div>

      {workflows.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-gray-200 p-12 text-center text-gray-400">
          No workflows yet. Enter a rep name and click "Start Workflow" to begin.
        </div>
      ) : (
        <div className="space-y-2">
          {workflows.map((wf) => {
            const completedSteps = wf.steps.filter(
              (s) => s.status === 'completed',
            ).length;
            return (
              <button
                key={wf.id}
                onClick={() => onSelect(wf.id)}
                className="flex w-full items-center justify-between rounded-lg border border-gray-200 bg-white p-4 text-left transition-colors hover:bg-gray-50"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-block h-3 w-3 rounded-full ${STATUS_DOT[wf.status]}`}
                  />
                  <div>
                    <span className="font-medium">{wf.context.repName}</span>
                    <span className="ml-2 text-sm text-gray-400">
                      {wf.context.interviewId}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-500">
                    {completedSteps}/{wf.steps.length} steps
                  </span>
                  <span className="text-sm text-gray-400">
                    {new Date(wf.updatedAt).toLocaleTimeString()}
                  </span>
                  <span className="text-gray-300">&rsaquo;</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
