import React from 'react';
import styles from './LoadingSpinner.module.css';

interface LoadingSpinnerProps {
    text?: string;
}

export default function LoadingSpinner({ text = 'Loading more...' }: LoadingSpinnerProps) {
    return (
        <div className={styles.spinnerContainer}>
            <div className={styles.spinner} />
            {text && <span className={styles.text}>{text}</span>}
        </div>
    );
}
