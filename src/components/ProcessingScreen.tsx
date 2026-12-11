import React from 'react';
import { Loader2, CheckCircle2, FileSearch, Layers, Cpu, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { EASE_OUT_EXPO } from '../lib/motion';

interface ProcessingScreenProps {
  progress: number;
  status?: string;
}

interface ExtractionMilestone {
  index: string;
  label: string;
  minPercent: number;
  icon: React.ComponentType<{ className?: string }>;
}

const MILESTONES: ExtractionMilestone[] = [
  { index: '01', label: 'Ingestion & OCR', minPercent: 15, icon: FileSearch },
  { index: '02', label: 'Question Extraction', minPercent: 40, icon: Cpu },
  { index: '03', label: 'Deduplication', minPercent: 70, icon: Layers },
  { index: '04', label: 'Finalizing Pool', minPercent: 95, icon: Sparkles },
];

export function ProcessingScreen({ progress, status }: ProcessingScreenProps) {
  const clampedProgress = Math.min(100, Math.max(0, Math.round(progress)));

  const activeMilestoneIndex = MILESTONES.findIndex((m, idx) => {
    const nextMilestone = MILESTONES[idx + 1];
    if (!nextMilestone) return true;
    return clampedProgress < nextMilestone.minPercent;
  });

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 py-12 max-w-xl w-full mx-auto">
      <div className="w-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Header Row */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center space-x-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Building question bank</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white tracking-tight">
              Analyzing your materials
            </h2>
          </div>

          <div className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tabular-nums shrink-0">
            {clampedProgress}%
          </div>
        </div>

        {/* Status Copy */}
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed min-h-[2.5rem]">
          {status || 'Extracting questions, running OCR, deduplicating items, and aligning explanations to current standards...'}
        </p>

        {/* Compositor-Only Progress Track */}
        <div
          className="relative h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
          role="progressbar"
          aria-valuenow={clampedProgress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Extraction progress"
        >
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: Math.max(0.02, clampedProgress / 100) }}
            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
            className="h-full w-full bg-blue-600 dark:bg-blue-500 rounded-full origin-left"
          />
        </div>

        {/* Architectural Numbered Milestones */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800/80 pt-2">
          {MILESTONES.map((milestone, idx) => {
            const isCompleted = clampedProgress >= milestone.minPercent;
            const isCurrent = idx === activeMilestoneIndex && clampedProgress < 100;
            const IconComponent = milestone.icon;

            return (
              <div
                key={milestone.label}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                    {milestone.index}.
                  </span>
                  <span className={cn(
                    'text-sm font-medium truncate',
                    isCurrent
                      ? 'text-slate-950 dark:text-white font-semibold'
                      : isCompleted
                        ? 'text-slate-700 dark:text-slate-300'
                        : 'text-slate-400 dark:text-slate-500'
                  )}>
                    {milestone.label}
                  </span>
                </div>

                <div className="shrink-0">
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : isCurrent ? (
                    <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin" />
                  ) : (
                    <IconComponent className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
