"use client";

import { useEffect, useState } from "react";
import SuccessCheck from "./SuccessCheck";

interface CompletionSplashProps {
  onDone: () => void;
}

const VISIBLE_MS = 1600;
const FADE_MS = 400;

export default function CompletionSplash({ onDone }: CompletionSplashProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const showTimer = setTimeout(() => setVisible(true), 20);
    const hideTimer = setTimeout(() => setVisible(false), VISIBLE_MS);
    const doneTimer = setTimeout(onDone, VISIBLE_MS + FADE_MS);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div className="completion-overlay">
      <div className={`completion-card ${visible ? "visible" : ""}`}>
        <SuccessCheck />
        <p className="completion-title">Your shot-list is created!</p>
      </div>
    </div>
  );
}
