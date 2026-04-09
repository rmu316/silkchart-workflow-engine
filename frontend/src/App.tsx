import { useState } from 'react';
import { useWorkflows } from './hooks/useWorkflows';
import { WorkflowDashboard } from './components/WorkflowDashboard';
import { WorkflowDetail } from './components/WorkflowDetail';

export default function App() {
  const { workflows, connected, startWorkflow, resumeWorkflow } =
    useWorkflows();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedWorkflow = selectedId
    ? workflows.find((w) => w.id === selectedId)
    : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-lg font-bold text-white">
          S
        </div>
        <span className="text-lg font-semibold text-gray-700">SilkChart</span>
      </div>

      {selectedWorkflow ? (
        <WorkflowDetail
          workflow={selectedWorkflow}
          onResume={resumeWorkflow}
          onBack={() => setSelectedId(null)}
        />
      ) : (
        <WorkflowDashboard
          workflows={workflows}
          connected={connected}
          onStart={startWorkflow}
          onSelect={setSelectedId}
        />
      )}
    </div>
  );
}
