import React, { useCallback, useState, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { UploadCloud, FileText, X, AlertCircle, CheckCircle2, Loader2, Sparkles, ArrowRight, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../lib/utils';
import { TACTILE_TAP, EASE_OUT_EXPO, SPRING_SNAPPY } from '../lib/motion';

interface UploadScreenProps {
  files: File[];
  setFiles: React.Dispatch<React.SetStateAction<File[]>>;
  onStartProcessing: (company: string) => void;
  onGenerateMock: (company: string, isAdaptive?: boolean) => void;
  customCompanies?: string[];
  onAddCompany: (company: string) => void;
  errorMessage?: string | null;
  isProcessing?: boolean;
  processingStatus?: string;
  progress?: number;
}

const DEFAULT_COMPANIES = ['KPMG', 'EY', 'PwC', 'Deloitte'];

export function UploadScreen({
  files,
  setFiles,
  onStartProcessing,
  onGenerateMock,
  customCompanies = [],
  onAddCompany,
  errorMessage,
  isProcessing = false,
  processingStatus = '',
  progress = 0,
}: UploadScreenProps) {
  const [selectedCompany, setSelectedCompany] = useState('KPMG');
  const [isAddingCompany, setIsAddingCompany] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [currentFileIndex, setCurrentFileIndex] = useState<number>(-1);

  const allCompanies = [...DEFAULT_COMPANIES, ...customCompanies, 'Other'];

  const handleAddCompany = () => {
    if (newCompanyName.trim()) {
      onAddCompany(newCompanyName.trim());
      setSelectedCompany(newCompanyName.trim());
      setNewCompanyName('');
      setIsAddingCompany(false);
    }
  };

  useEffect(() => {
    if (!isProcessing) {
      setCurrentFileIndex(-1);
    } else if (processingStatus) {
      const idx = files.findIndex(f => processingStatus.toLowerCase().includes(f.name.toLowerCase()));
      if (idx !== -1) {
        setCurrentFileIndex(idx);
      }
    }
  }, [processingStatus, isProcessing, files]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (isProcessing) return;
    setFiles((prev) => [...prev, ...acceptedFiles].slice(0, 40));
  }, [setFiles, isProcessing]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: onDrop as any,
    accept: {
      'application/pdf': ['.pdf'],
      'image/*': ['.png', '.jpg', '.jpeg'],
      'text/plain': ['.txt'],
      'application/msword': ['.doc'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
    },
    maxFiles: 40,
  } as any);

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8">
      {/* Editorial Header */}
      <div className="space-y-2 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
          Question Bank Ingestion
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">
          Build your assessment simulation
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
          Upload past papers (PDF, images, or Word docs) to extract a timed bank, or generate a fresh firm-calibrated simulation right away.
        </p>
      </div>

      {errorMessage && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/50 text-red-700 dark:text-red-300 px-4 py-3.5 rounded-xl flex items-start space-x-3 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <p>{errorMessage}</p>
        </div>
      )}

      {/* Asymmetric 12-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left 7 Cols: Dropzone & Selected File Queue */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <div
            {...getRootProps()}
            className={cn(
              'border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-colors duration-200 bg-white dark:bg-slate-900',
              isDragActive
                ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                : 'border-slate-300 dark:border-slate-700',
              isProcessing
                ? 'opacity-50 cursor-not-allowed'
                : 'cursor-pointer hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
            )}
          >
            <input {...getInputProps()} disabled={isProcessing} />
            <div className="flex flex-col items-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <p className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white">
                  {isDragActive ? 'Drop files to queue them' : 'Drag & drop past papers here'}
                </p>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  PDF, PNG, JPG, TXT, DOCX · Up to 40 files at once
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 pt-1 max-w-sm mx-auto">
                  Tip: Split very large 100+ page PDFs into smaller chapters for faster OCR extraction.
                </p>
              </div>
            </div>
          </div>

          {/* Animated Selected File Queue */}
          <AnimatePresence>
            {files.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT_EXPO } }}
                exit={{ opacity: 0, y: -4 }}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2">
                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                      Queued files
                    </h2>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {files.length}/40
                    </span>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={TACTILE_TAP}
                    onClick={() => onStartProcessing(selectedCompany)}
                    disabled={isProcessing}
                    className="px-4 py-2.5 min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center space-x-2 text-xs sm:text-sm cursor-pointer whitespace-nowrap"
                  >
                    {isProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isProcessing ? `Processing (${progress}%)` : `Extract for ${selectedCompany}`}</span>
                    {!isProcessing && <ArrowRight className="w-4 h-4" />}
                  </motion.button>
                </div>

                {isProcessing && processingStatus && (
                  <div className="px-5 py-2.5 bg-blue-50/50 dark:bg-blue-950/30 border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-blue-700 dark:text-blue-300">
                    {processingStatus}
                  </div>
                )}

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[320px] overflow-y-auto overscroll-contain-y gpu-scroll" data-lenis-prevent>
                  <AnimatePresence initial={false}>
                    {files.map((file, i) => {
                      const fileIsProcessing = isProcessing && i === currentFileIndex;
                      const fileIsDone = isProcessing && currentFileIndex !== -1 && i < currentFileIndex;
                      const fileIsPending = isProcessing && currentFileIndex !== -1 && i > currentFileIndex;

                      return (
                        <motion.div
                          key={`${file.name}-${file.size}-${i}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: fileIsPending ? 0.55 : 1, y: 0, transition: SPRING_SNAPPY }}
                          exit={{ opacity: 0, x: -12, transition: { duration: 0.14 } }}
                          className="px-5 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center space-x-3 min-w-0 flex-1">
                            <FileText className={cn('w-4 h-4 shrink-0', fileIsDone ? 'text-emerald-500' : 'text-blue-600 dark:text-blue-400')} />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                                {file.name}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                {(file.size / 1024).toFixed(0)} KB
                              </div>
                            </div>
                          </div>

                          {isProcessing ? (
                            <div className="shrink-0">
                              {fileIsProcessing && <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />}
                              {fileIsDone && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeFile(i);
                              }}
                              aria-label={`Remove ${file.name}`}
                              className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right 5 Cols: Target Employer & Instant Simulation Launchers */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          {/* Target Company Selector */}
          <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white">
                Target organization
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Calibrates question tags and mock difficulty style.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {allCompanies.map((company) => {
                const isSelected = selectedCompany === company && !isAddingCompany;
                return (
                  <motion.button
                    key={company}
                    type="button"
                    whileTap={TACTILE_TAP}
                    onClick={() => {
                      if (company === 'Other') {
                        setIsAddingCompany(true);
                      } else {
                        setSelectedCompany(company);
                        setIsAddingCompany(false);
                      }
                    }}
                    className={cn(
                      'px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold transition-colors border cursor-pointer inline-flex items-center space-x-1',
                      isSelected
                        ? 'bg-slate-950 dark:bg-white border-slate-950 dark:border-white text-white dark:text-slate-950'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500',
                      isProcessing && 'opacity-50 pointer-events-none'
                    )}
                  >
                    {company === 'Other' && <Plus className="w-3.5 h-3.5" />}
                    <span>{company}</span>
                  </motion.button>
                );
              })}
            </div>

            <AnimatePresence>
              {isAddingCompany && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: EASE_OUT_EXPO } }}
                  exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder="Enter firm name (e.g. McKinsey)"
                    value={newCompanyName}
                    onChange={(e) => setNewCompanyName(e.target.value)}
                    className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-blue-500 rounded-xl text-sm focus:outline-none dark:text-white min-h-[44px]"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddCompany();
                      if (e.key === 'Escape') setIsAddingCompany(false);
                    }}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddCompany}
                      className="flex-1 sm:flex-initial px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors min-h-[44px] cursor-pointer"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingCompany(false)}
                      className="flex-1 sm:flex-initial px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors min-h-[44px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Instant AI / Standard Generation Panel */}
          <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white">
                No past papers handy?
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Generate a fresh {selectedCompany} assessment pool immediately without uploading documents.
              </p>
            </div>

            <div className="space-y-2.5">
              <motion.button
                type="button"
                whileTap={TACTILE_TAP}
                onClick={() => onGenerateMock(selectedCompany, true)}
                disabled={isProcessing}
                className="w-full min-h-[46px] px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors flex items-center justify-between text-sm cursor-pointer disabled:opacity-50"
              >
                <span className="inline-flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Start Adaptive AI Simulation</span>
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </motion.button>

              <motion.button
                type="button"
                whileTap={TACTILE_TAP}
                onClick={() => onGenerateMock(selectedCompany, false)}
                disabled={isProcessing}
                className="w-full min-h-[44px] px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold rounded-xl transition-colors flex items-center justify-center text-sm cursor-pointer disabled:opacity-50"
              >
                Generate Standard {selectedCompany} Test
              </motion.button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
