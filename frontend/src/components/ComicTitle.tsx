import React from "react";

interface ComicTitleProps {
    className?: string;
    width?: number;
    height?: number;
}

export default function ComicTitle({ className = "", width = 900, height = 160 }: ComicTitleProps) {
    return (
        <div className={className} aria-hidden>
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox={`0 0 ${width} ${height}`}
                width={width}
                height={height}
                role="img"
                preserveAspectRatio="xMidYMid meet"
                style={{ width: '100%', height: 'auto', maxWidth: '100%' }}
            >
                <defs>
                    {/* main gradient for the letters: cyan -> purple with a warm highlight */}
                    <linearGradient id="comicGradient" x1="0%" x2="100%" y1="0%" y2="0%">
                        <stop offset="0%" stopColor="#4da8ff" />
                        <stop offset="55%" stopColor="#9378ff" />
                        <stop offset="100%" stopColor="#ffb07a" />
                    </linearGradient>

                    {/* small inner shadow for depth */}
                    <filter id="innerShadow">
                        <feOffset dx="0" dy="2" />
                        <feGaussianBlur stdDeviation="3" result="offset-blur" />
                        <feComposite operator="out" in="SourceGraphic" in2="offset-blur" result="inverse" />
                        <feFlood floodColor="#000" floodOpacity="0.12" result="color" />
                        <feComposite operator="in" in="color" in2="inverse" result="shadow" />
                        <feComposite operator="over" in="shadow" in2="SourceGraphic" />
                    </filter>
                </defs>

                {/* Main gradient text */}
                <g>
                    <text
                        x="50%"
                        y="58%"
                        textAnchor="middle"
                        fontFamily="Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial"
                        fontWeight="800"
                        fontSize="48"
                        letterSpacing="0.6"
                        fill="url(#comicGradient)"
                    >
                        Your Library of Comics
                    </text>
                </g>
            </svg>
        </div>
    );
}
