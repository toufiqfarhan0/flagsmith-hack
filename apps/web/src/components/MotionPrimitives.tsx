import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
  useSpring,
  useTransform,
  type HTMLMotionProps,
} from 'motion/react';

/** Shared ease-out and spring presets aligned to Operate mode + 10 motion principles. */
export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const MOTION_SPRING_SNAPPY = { type: 'spring' as const, stiffness: 480, damping: 34, mass: 0.72 };
export const MOTION_SPRING_BOUNCE = { type: 'spring' as const, stiffness: 520, damping: 24, mass: 0.65 };

/** Wraps the app so every motion component honors OS reduced-motion preferences automatically. */
export const FlagShipMotionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <MotionConfig reducedMotion="user">{children}</MotionConfig>
);

/** Principle 08 & 06: Secondary spring-driven tabular number counter with smooth deceleration. */
export const AnimatedNumber: React.FC<{
  value: number;
  format?: (val: number) => string;
  className?: string;
}> = ({ value, format = (v) => String(Math.round(v)), className }) => {
  const prefersReduced = useReducedMotion();
  const spring = useSpring(value, { stiffness: 320, damping: 30, mass: 0.65 });
  const rounded = useTransform(spring, (latest) => format(Math.round(latest)));
  const [display, setDisplay] = useState(() => format(value));

  useEffect(() => {
    if (prefersReduced) {
      spring.jump(value);
      setDisplay(format(value));
      return;
    }
    spring.set(value);
  }, [value, prefersReduced, spring, format]);

  useEffect(() => {
    if (prefersReduced) return;
    const unsub = rounded.on('change', (v) => setDisplay(v));
    return () => unsub();
  }, [rounded, prefersReduced]);

  return <span className={className ? `tabular ${className}` : 'tabular'}>{prefersReduced ? format(value) : display}</span>;
};

/** Principle 01 & 09: Squash & Stretch tactile press button with crisp 150ms settle. */
export const TactileButton: React.FC<
  HTMLMotionProps<'button'> & { anticipate?: boolean }
> = ({ anticipate = false, children, disabled, className, ...rest }) => {
  const prefersReduced = useReducedMotion();
  const interactive = !disabled && !prefersReduced;
  return (
    <motion.button
      {...rest}
      disabled={disabled}
      className={className}
      whileHover={interactive && anticipate ? { y: -1 } : undefined}
      whileTap={
        disabled
          ? undefined
          : prefersReduced
          ? { opacity: 0.88 }
          : { scaleX: 1.015, scaleY: 0.96, transition: { duration: 0.1 } }
      }
      transition={MOTION_SPRING_SNAPPY}
    >
      {children}
    </motion.button>
  );
};

/** Principle 03, 04 & 05: Focused route / panel transition container (never hides initial render). */
export const StagedPanel: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'section';
  'aria-label'?: string;
  style?: React.CSSProperties;
}> = ({ children, delay = 0, className, as = 'div', 'aria-label': ariaLabel, style }) => {
  const prefersReduced = useReducedMotion();
  const Comp = as === 'section' ? motion.section : motion.div;

  if (prefersReduced) {
    return (
      <Comp className={className} aria-label={ariaLabel} style={style}>
        {children}
      </Comp>
    );
  }

  return (
    <Comp
      className={className}
      aria-label={ariaLabel}
      style={style}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: MOTION_EASE_OUT }}
    >
      {children}
    </Comp>
  );
};

/** Principle 10: Exaggerated feedback wrapper that performs a crisp horizontal shake whenever `triggerKey` increments or becomes truthy. */
export const ShakeFeedback: React.FC<{
  trigger: string | number | null | undefined;
  children: React.ReactNode;
}> = ({ trigger, children }) => {
  const prefersReduced = useReducedMotion();
  const prevRef = useRef<string | number | null | undefined>(null);
  const [pulseCount, setPulseCount] = useState(0);

  useEffect(() => {
    if (trigger && trigger !== prevRef.current) {
      setPulseCount((c) => c + 1);
    }
    prevRef.current = trigger;
  }, [trigger]);

  return (
    <motion.div
      key={pulseCount}
      animate={
        prefersReduced || pulseCount === 0
          ? undefined
          : {
              x: [0, -6, 6, -4, 3, -1, 0],
              transition: { duration: 0.34, ease: [0.36, 0.07, 0.19, 0.97] },
            }
      }
    >
      {children}
    </motion.div>
  );
};

/** Principle 02, 05 & 07: Animated Flask icon with orbital bubble & curved tilt on parent hover. */
export const AnimatedFlaskIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = 'currentColor',
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      whileHover={prefersReduced ? undefined : { rotate: [-6, 8, -3, 0], transition: { duration: 0.42 } }}
      style={{ flexShrink: 0, transformOrigin: '50% 70%' }}
    >
      <path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2" />
      <path d="M8.5 2h7" />
      <motion.path
        d="M7 16h10"
        initial={prefersReduced ? false : { pathLength: 0.7 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, ease: MOTION_EASE_OUT }}
      />
    </motion.svg>
  );
};

/** Principle 05 & 10: Animated Shield Check with stroke-draw follow-through. */
export const AnimatedShieldCheckIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = 'currentColor',
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      whileHover={prefersReduced ? undefined : { scale: 1.08 }}
      transition={MOTION_SPRING_BOUNCE}
      style={{ flexShrink: 0 }}
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <motion.path
        d="m9 12 2 2 4-4"
        initial={prefersReduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.28, delay: 0.06, ease: MOTION_EASE_OUT }}
      />
    </motion.svg>
  );
};

/** Principle 02 & 10: Guardrail Alert Shield with subtle warning tilt & draw-on exclamation. */
export const AnimatedShieldAlertIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = 'currentColor',
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      initial={prefersReduced ? false : { rotate: -6, scale: 0.94 }}
      animate={{ rotate: 0, scale: 1 }}
      transition={MOTION_SPRING_BOUNCE}
      style={{ flexShrink: 0 }}
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </motion.svg>
  );
};

/** Principle 05 & 10: Checkmark receipt confirmation that draws its stroke dynamically upon mount. */
export const AnimatedCheckReceiptIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = 'currentColor',
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      initial={prefersReduced ? false : { scale: 0.9 }}
      animate={{ scale: [0.9, 1.08, 1] }}
      transition={{ duration: 0.3, ease: MOTION_EASE_OUT }}
      style={{ flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="10" />
      <motion.path
        d="m9 12 2 2 4-4"
        initial={prefersReduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.26, delay: 0.08, ease: MOTION_EASE_OUT }}
      />
    </motion.svg>
  );
};

/** Principle 07: Arc-momentum spinning sync icon when refreshing warehouse telemetry. */
export const AnimatedRefreshIcon: React.FC<{ size?: number; spinning?: boolean }> = ({
  size = 14,
  spinning = false,
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      animate={
        prefersReduced
          ? undefined
          : spinning
          ? { rotate: 360, transition: { duration: 0.65, repeat: Infinity, ease: 'linear' } }
          : { rotate: 0 }
      }
      style={{ flexShrink: 0 }}
    >
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </motion.svg>
  );
};

/** Principle 03 & 04: Route transition frame wrapping views with fast Pose-to-Pose crossfade. */
export const RouteTransition: React.FC<{ routeKey: string; children: React.ReactNode }> = ({
  routeKey,
  children,
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={routeKey}
        initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, transition: { duration: 0.13 } }}
        transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};
