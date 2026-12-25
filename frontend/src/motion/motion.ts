export const motionTokens = {
  quick: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const },
  standard: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
  expressive: { duration: 0.44, ease: [0.22, 1, 0.36, 1] as const },
  springSnappy: { type: "spring" as const, stiffness: 460, damping: 34, mass: 0.8 },
  springBook: { type: "spring" as const, stiffness: 320, damping: 28, mass: 0.9 },
  springStage: { type: "spring" as const, stiffness: 270, damping: 30, mass: 1 },
};

export const motionStates = {
  hidden: { opacity: 0, y: 12, scale: 0.985 },
  visible: { opacity: 1, y: 0, scale: 1 },
};
