import React from 'react';
import { motion, useReducedMotion, type Variants } from 'motion/react';

export interface HeroRevealProps {
  children: React.ReactNode;
  className?: string;
  itemClassName?: string;
  staggerDelay?: number;
  delayChildren?: number;
  duration?: number;
  yOffset?: number;
}

export interface HeroRevealItemProps {
  children: React.ReactNode;
  className?: string;
  duration?: number;
  yOffset?: number;
}

const DEFAULT_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const HeroRevealItem: React.FC<HeroRevealItemProps> = ({
  children,
  className = '',
  duration = 0.42,
  yOffset = 14,
}) => {
  const itemVariants: Variants = {
    hidden: { opacity: 0, y: yOffset },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration,
        ease: DEFAULT_EASE,
      },
    },
  };

  return (
    <motion.div variants={itemVariants} className={className}>
      {children}
    </motion.div>
  );
};

/**
 * Reusable Framer Motion container that animates its direct children with a
 * subtle staggered fade-in and slide-up entrance. Respects global
 * `<MotionConfig reducedMotion="user">` and animates compositor-only props.
 */
export const HeroReveal: React.FC<HeroRevealProps> = ({
  children,
  className = '',
  itemClassName = '',
  staggerDelay = 0.08,
  delayChildren = 0.05,
  duration = 0.42,
  yOffset = 14,
}) => {
  const reduced = useReducedMotion();
  const containerVariants: Variants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: staggerDelay,
        delayChildren,
      },
    },
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: yOffset },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration,
        ease: DEFAULT_EASE,
      },
    },
  };

  return (
    <motion.div
      variants={containerVariants}
      initial={reduced ? false : 'hidden'}
      animate="visible"
      className={className}
    >
      {React.Children.map(children, (child, index) => {
        if (child === null || child === undefined || typeof child === 'boolean') {
          return null;
        }
        if (React.isValidElement(child) && child.type === HeroRevealItem) {
          return child;
        }
        const key = React.isValidElement(child) && child.key !== null ? child.key : index;
        return (
          <motion.div key={key} variants={itemVariants} className={itemClassName}>
            {child}
          </motion.div>
        );
      })}
    </motion.div>
  );
};

export default HeroReveal;
