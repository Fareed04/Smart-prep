import React, { useState } from 'react';
import { signInWithGoogle } from '../lib/firebase';
import { BookOpen, Loader2, ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { STAGGER_CONTAINER, STAGGER_ITEM, TACTILE_TAP, EASE_OUT_EXPO } from '../lib/motion';

const EDITORIAL_INDEX = [
  {
    index: '01',
    title: 'Past-paper ingestion',
    detail: 'Drop bulk PDFs, Word docs, or screenshots to build a structured, deduplicated question bank.',
  },
  {
    index: '02',
    title: 'Timed Zen simulations',
    detail: 'Rehearse under authentic countdown pressure with keyboard navigation, flags, and a scientific tape calculator.',
  },
  {
    index: '03',
    title: 'Employer intelligence',
    detail: 'Inspect firm-specific values matrices, recent strategic initiatives, and targeted interview briefs.',
  },
];

export function LoginScreen() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = () => {
    if (isLoading) return;
    setIsLoading(true);
    setError(null);

    // Call signInWithGoogle immediately to preserve user gesture
    signInWithGoogle()
      .catch((err: any) => {
        if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
          setError(err?.message || 'Failed to sign in. Please try again.');
        }
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  return (
    <div className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Asymmetric Left Thesis (7 cols) */}
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="show"
          className="lg:col-span-7 space-y-8 min-w-0"
        >
          <motion.div variants={STAGGER_ITEM} className="space-y-4">
            <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tracking-wide">
              Graduate Assessment & Aptitude Suite
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold text-slate-950 dark:text-white tracking-tight leading-[1.06]">
              Train under real assessment pressure.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Turn raw past papers into timed simulations, track mastery across every reasoning category, and prepare with firm-specific intelligence.
            </p>
          </motion.div>

          <motion.div
            variants={STAGGER_ITEM}
            className="divide-y divide-slate-200/80 dark:divide-slate-800/80 border-t border-b border-slate-200/80 dark:border-slate-800/80"
          >
            {EDITORIAL_INDEX.map((item) => (
              <div key={item.index} className="py-4 flex items-baseline gap-4">
                <span className="font-mono text-xs font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                  {item.index}.
                </span>
                <div className="min-w-0 space-y-0.5">
                  <h2 className="font-sans text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </motion.div>
        </motion.div>

        {/* Asymmetric Right Sign-In Panel (5 cols) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT_EXPO, delay: 0.08 } }}
          className="lg:col-span-5 min-w-0"
        >
          <div className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-6">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-slate-950 dark:bg-white rounded-xl flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5 text-white dark:text-slate-950" />
              </div>
              <div>
                <div className="font-display text-lg font-bold text-slate-950 dark:text-white leading-tight">
                  Enter your workspace
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Syncs progress, streaks, and question pools
                </div>
              </div>
            </div>

            {error && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200/80 dark:border-red-900/60 rounded-xl text-sm font-medium">
                {error}
              </div>
            )}

            <motion.button
              type="button"
              onClick={handleLogin}
              disabled={isLoading}
              whileTap={TACTILE_TAP}
              className="w-full min-h-[48px] flex items-center justify-between px-5 py-3.5 bg-slate-950 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm rounded-xl hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed group"
            >
              <span className="flex items-center space-x-3">
                {isLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                )}
                <span>{isLoading ? 'Signing in...' : 'Continue with Google'}</span>
              </span>
              <ArrowRight className="w-4 h-4 opacity-70 group-hover:translate-x-0.5 transition-transform" />
            </motion.button>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
              Your question banks and session reports remain private to your account and fall back safely to local storage when offline.
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
