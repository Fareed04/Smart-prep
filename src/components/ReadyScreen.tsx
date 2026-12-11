import { Play, Plus, RotateCcw, Sparkles, ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { Question } from '../types';
import { cn } from '../lib/utils';
import { SPRING_TAB, TACTILE_TAP } from '../lib/motion';

interface ReadyScreenProps {
  pool: Question[];
  onStart: () => void;
  onAddMore: () => void;
  onUploadDifferent: () => void;
  masteryMode: boolean;
  setMasteryMode: (val: boolean) => void;
  selectedCompany: string;
  setSelectedCompany: (val: string) => void;
  selectedCategory: string;
  setSelectedCategory: (val: string) => void;
  selectedDifficulty: string;
  setSelectedDifficulty: (val: string) => void;
  quizDuration: number;
  setQuizDuration: (val: number) => void;
  isPracticeMode: boolean;
  setIsPracticeMode: (val: boolean) => void;
  isZenMode: boolean;
  setIsZenMode: (val: boolean) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60];

export function ReadyScreen({
  pool,
  onStart,
  onAddMore,
  onUploadDifferent,
  masteryMode,
  setMasteryMode,
  selectedCompany,
  setSelectedCompany,
  selectedCategory,
  setSelectedCategory,
  selectedDifficulty,
  setSelectedDifficulty,
  quizDuration,
  setQuizDuration,
  isPracticeMode,
  setIsPracticeMode,
  isZenMode,
  setIsZenMode,
}: ReadyScreenProps) {
  // Treat undefined company as 'KPMG' for legacy questions, sorted by count descending
  const companyCounts = pool.reduce<Record<string, number>>((acc, q) => {
    const key = q.company || 'KPMG';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const companiesInPool = Object.keys(companyCounts).sort(
    (a, b) => companyCounts[b] - companyCounts[a]
  );

  const companyFilteredPool =
    selectedCompany === 'All'
      ? pool
      : pool.filter((q) => (q.company || 'KPMG') === selectedCompany);

  const categoryCounts = companyFilteredPool.reduce<Record<string, number>>((acc, q) => {
    if (q.category) {
      acc[q.category] = (acc[q.category] || 0) + 1;
    }
    return acc;
  }, {});
  const categoriesInPool = Object.keys(categoryCounts).sort(
    (a, b) => categoryCounts[b] - categoryCounts[a]
  );

  const effectiveCategory =
    selectedCategory === 'All' || categoriesInPool.includes(selectedCategory)
      ? selectedCategory
      : 'All';

  const categoryFilteredPool =
    effectiveCategory === 'All'
      ? companyFilteredPool
      : companyFilteredPool.filter((q) => q.category === effectiveCategory);

  const difficultyCounts = categoryFilteredPool.reduce<Record<string, number>>((acc, q) => {
    if (q.difficulty) {
      acc[q.difficulty] = (acc[q.difficulty] || 0) + 1;
    }
    return acc;
  }, {});
  const difficultyOrder = ['easy', 'medium', 'hard'];
  const difficultiesInPool = Object.keys(difficultyCounts).sort(
    (a, b) => difficultyOrder.indexOf(a.toLowerCase()) - difficultyOrder.indexOf(b.toLowerCase())
  );

  const effectiveDifficulty =
    selectedDifficulty === 'All' || difficultiesInPool.includes(selectedDifficulty)
      ? selectedDifficulty
      : 'All';

  const finalFilteredPool =
    effectiveDifficulty === 'All'
      ? categoryFilteredPool
      : categoryFilteredPool.filter((q) => q.difficulty === effectiveDifficulty);

  const poolSize = finalFilteredPool.length;
  const sessionQuestionCount = Math.min(30, poolSize);
  const hasActiveFilters =
    selectedCompany !== 'All' || effectiveCategory !== 'All' || effectiveDifficulty !== 'All';

  const handleCompanyChange = (nextCompany: string) => {
    setSelectedCompany(nextCompany);
    const nextPool =
      nextCompany === 'All'
        ? pool
        : pool.filter((q) => (q.company || 'KPMG') === nextCompany);
    if (selectedCategory !== 'All' && !nextPool.some((q) => q.category === selectedCategory)) {
      setSelectedCategory('All');
    }
    if (selectedDifficulty !== 'All' && !nextPool.some((q) => q.difficulty === selectedDifficulty)) {
      setSelectedDifficulty('All');
    }
  };

  const handleCategoryChange = (nextCategory: string) => {
    setSelectedCategory(nextCategory);
    const nextPool =
      nextCategory === 'All'
        ? companyFilteredPool
        : companyFilteredPool.filter((q) => q.category === nextCategory);
    if (selectedDifficulty !== 'All' && !nextPool.some((q) => q.difficulty === selectedDifficulty)) {
      setSelectedDifficulty('All');
    }
  };

  const handleResetFilters = () => {
    setSelectedCompany('All');
    setSelectedCategory('All');
    setSelectedDifficulty('All');
  };

  return (
    <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-8">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800">
        {/* Header */}
        <div className="p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Ready to Practice
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-200">{pool.length}</span> questions ready
              <span className="mx-2 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              Up to 30 per session
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={TACTILE_TAP}
              onClick={onAddMore}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Docs</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={TACTILE_TAP}
              onClick={onUploadDifferent}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Start Fresh</span>
            </motion.button>
          </div>
        </div>

        {/* Filters — 3 clean dropdowns instead of pill walls */}
        <div className="p-5 sm:p-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Question Scope
            </h2>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Company Select */}
            <div className="space-y-1.5">
              <label
                htmlFor="ready-company-filter"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Company
              </label>
              <div className="relative">
                <select
                  id="ready-company-filter"
                  value={selectedCompany}
                  onChange={(e) => handleCompanyChange(e.target.value)}
                  className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 pr-9 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 transition-colors cursor-pointer"
                >
                  <option value="All">All companies ({pool.length})</option>
                  {companiesInPool.map((company) => (
                    <option key={company} value={company}>
                      {company} ({companyCounts[company]})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* Category Select */}
            <div className="space-y-1.5">
              <label
                htmlFor="ready-category-filter"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Category
              </label>
              <div className="relative">
                <select
                  id="ready-category-filter"
                  value={effectiveCategory}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 pr-9 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 transition-colors cursor-pointer"
                >
                  <option value="All">All categories ({companyFilteredPool.length})</option>
                  {categoriesInPool.map((category) => (
                    <option key={category} value={category}>
                      {category} ({categoryCounts[category]})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* Difficulty Select */}
            <div className="space-y-1.5">
              <label
                htmlFor="ready-difficulty-filter"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Difficulty
              </label>
              <div className="relative">
                <select
                  id="ready-difficulty-filter"
                  value={effectiveDifficulty}
                  onChange={(e) => setSelectedDifficulty(e.target.value)}
                  className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 pr-9 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 transition-colors cursor-pointer capitalize"
                >
                  <option value="All">All levels ({categoryFilteredPool.length})</option>
                  {difficultiesInPool.map((diff) => (
                    <option key={diff} value={diff} className="capitalize">
                      {diff.charAt(0).toUpperCase() + diff.slice(1)} ({difficultyCounts[diff]})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>
        </div>

        {/* Session Setup — Compact 2-column segmented controls */}
        <div className="p-5 sm:p-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Selection Mode */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Question Order
              </span>
              <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                <button
                  type="button"
                  onClick={() => setMasteryMode(false)}
                  className={cn(
                    "relative py-2 px-3 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                    !masteryMode
                      ? "text-slate-950 dark:text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {!masteryMode && (
                    <motion.span
                      layoutId="ready-order-pill"
                      transition={SPRING_TAB}
                      className="absolute inset-0 bg-white dark:bg-slate-700 rounded-lg shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">Standard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMasteryMode(true)}
                  className={cn(
                    "relative py-2 px-3 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                    masteryMode
                      ? "text-slate-950 dark:text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {masteryMode && (
                    <motion.span
                      layoutId="ready-order-pill"
                      transition={SPRING_TAB}
                      className="absolute inset-0 bg-white dark:bg-slate-700 rounded-lg shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">Mastery</span>
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {masteryMode
                  ? 'Prioritizes unmastered questions first.'
                  : 'Balanced random mix across the selected pool.'}
              </p>
            </div>

            {/* Timer Mode */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Timer
                </span>
                {!isPracticeMode && (
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {quizDuration} min
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                <button
                  type="button"
                  onClick={() => setIsPracticeMode(false)}
                  className={cn(
                    "relative py-2 px-3 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                    !isPracticeMode
                      ? "text-slate-950 dark:text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {!isPracticeMode && (
                    <motion.span
                      layoutId="ready-timer-pill"
                      transition={SPRING_TAB}
                      className="absolute inset-0 bg-white dark:bg-slate-700 rounded-lg shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">Timed</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPracticeMode(true)}
                  className={cn(
                    "relative py-2 px-3 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                    isPracticeMode
                      ? "text-slate-950 dark:text-white"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {isPracticeMode && (
                    <motion.span
                      layoutId="ready-timer-pill"
                      transition={SPRING_TAB}
                      className="absolute inset-0 bg-white dark:bg-slate-700 rounded-lg shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">Untimed</span>
                </button>
              </div>

              {!isPracticeMode ? (
                <div className="flex items-center gap-2 pt-0.5">
                  <div className="flex items-center gap-1 shrink-0">
                    {DURATION_PRESETS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setQuizDuration(mins)}
                        className={cn(
                          "px-2 py-1 text-xs font-medium rounded-md transition-colors tabular-nums cursor-pointer",
                          quizDuration === mins
                            ? "bg-blue-600 text-white"
                            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        )}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="Quiz duration in minutes"
                    min="10"
                    max="120"
                    step="5"
                    value={quizDuration}
                    onChange={(e) => setQuizDuration(parseInt(e.target.value, 10))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Practice at your own pace with no countdown.
                </p>
              )}
            </div>
          </div>

          {/* Zen Mode single clean inline row */}
          <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Zen Mode
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hide navigation and chrome for distraction-free focus.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsZenMode(!isZenMode)}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2",
                isZenMode ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700"
              )}
              role="switch"
              aria-checked={isZenMode}
              aria-label="Toggle Zen Mode"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200",
                  isZenMode ? "translate-x-5" : "translate-x-0"
                )}
              />
            </button>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="p-5 sm:p-7 bg-slate-50/70 dark:bg-slate-900/60 rounded-b-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5 text-left">
            <div className="text-sm font-medium text-slate-900 dark:text-white tabular-nums">
              {sessionQuestionCount} {sessionQuestionCount === 1 ? 'question' : 'questions'}
              <span className="mx-1.5 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              {isPracticeMode ? 'Untimed' : `${quizDuration} min`}
              {selectedCompany !== 'All' && (
                <>
                  <span className="mx-1.5 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  {selectedCompany}
                </>
              )}
            </div>
            {poolSize === 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                No questions match these filters. Reset filters or add more documents.
              </p>
            ) : poolSize < 30 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                Shorter set ({poolSize} matching). Broaden filters or add docs for 30 questions.
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Drawn from {poolSize} matching questions
                {effectiveCategory !== 'All' ? ` in ${effectiveCategory}` : ''}.
              </p>
            )}
          </div>

          <motion.button
            type="button"
            whileTap={TACTILE_TAP}
            onClick={onStart}
            disabled={poolSize === 0}
            className={cn(
              "inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] font-semibold rounded-xl transition-colors text-sm sm:text-base whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
              isZenMode
                ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                : "bg-blue-600 hover:bg-blue-700 text-white"
            )}
          >
            {isZenMode ? (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Start Zen Simulation</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Start Simulation</span>
              </>
            )}
          </motion.button>
        </div>
      </div>
    </div>
  );
}
