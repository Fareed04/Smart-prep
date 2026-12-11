import type { Transition, Variants } from 'motion/react';

/**
 * Emil Kowalski-inspired motion system:
 * - Fast, crisp springs with zero sloppiness or rubbery overshoot
 * - Strictly compositor-only properties (transform, opacity) to prevent layout jitter
 * - Routine interactive feedback <= 200ms
 */

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;
export const EASE_OUT_QUART = [0.25, 1, 0.5, 1] as const;

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 38,
  mass: 0.8,
};

export const SPRING_TAB: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 36,
  mass: 0.85,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 32,
  mass: 0.9,
};

export const VIEW_TRANSITION: Transition = {
  duration: 0.2,
  ease: EASE_OUT_EXPO,
};

export const TACTILE_TAP = {
  scale: 0.98,
  transition: { duration: 0.08, ease: EASE_OUT_QUART },
} as const;

export const TACTILE_HOVER = {
  y: -1,
  transition: { duration: 0.14, ease: EASE_OUT_QUART },
} as const;

export const VIEW_VARIANTS: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE_OUT_EXPO },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: EASE_OUT_QUART },
  },
};

export const STAGGER_CONTAINER: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.24,
      ease: EASE_OUT_EXPO,
    },
  },
};

export const MODAL_OVERLAY_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.16, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } },
};

export const MODAL_CONTENT_VARIANTS: Variants = {
  initial: { opacity: 0, scale: 0.97, y: 8 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: SPRING_SNAPPY,
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: 4,
    transition: { duration: 0.14, ease: EASE_OUT_QUART },
  },
};
