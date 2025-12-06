import { motion } from "framer-motion";

export default function SelectedDot() {
    return (
        <>
            {/* Main bright dot with pulsing animation */}
            <motion.span
                layoutId="selectedDot"
                initial={{ scale: 1, opacity: 1 }}
                animate={{
                    scale: [4, 4.2, 4],
                    opacity: [1, 0.8, 1]
                }}
                transition={{
                    duration: 1.5,
                    repeat: Infinity,
                    ease: "easeInOut"
                }}
                className="relative right-1 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full pointer-events-none"
                style={{
                    background: "radial-gradient(circle, #ffffff 0%, #e0f2fe 100%)",
                    boxShadow: "0 0 20px 6px rgba(255,255,255,0.95), 0 0 8px 2px rgba(56,189,248,0.8), inset 0 0 4px rgba(255,255,255,0.9)",
                    zIndex: 1,
                    border: "1px solid rgba(255,255,255,0.9)",
                    left: "-0.6rem",
                    alignSelf: "center"

                }}
            />
            {/* Outer glow ring */}
            <motion.span
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{
                    scale: [1, 1.2, 1],
                    opacity: [1, 0.8, 1]
                }}
                transition={{
                    duration: 2,
                    repeat: Infinity,
                    ease: "easeOut"
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full pointer-events-none"
                style={{
                    background: "radial-gradient(circle, rgba(255,255,255,0.6) 0%, rgba(56,189,248,0.3) 50%, transparent 100%)",
                    zIndex: 9
                }}
            />
        </>
    );
}