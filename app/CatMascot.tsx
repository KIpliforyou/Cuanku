"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import "./cat-mascot.css";

export type CatMood = "idle" | "happy" | "alert" | "sleep" | "curious" | "surprised";

type CatMascotProps = {
  mood?: CatMood;
  size?: number;
  interactive?: boolean;
  label?: string;
  className?: string;
};

export function catMoodFromBudget(spent: number, limit: number): CatMood {
  if (limit <= 0) return "idle";
  const ratio = spent / limit;
  if (ratio >= 1) return "alert";
  if (ratio <= 0.8) return "happy";
  return "idle";
}

export default function CatMascot({
  mood = "idle",
  size = 160,
  interactive = true,
  label = "Maskot kucing Cuanku",
  className = "",
}: CatMascotProps) {
  const ref = useRef<SVGSVGElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [poked, setPoked] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || !interactive || mood === "sleep") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = node.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height * 0.42);
        const distance = Math.hypot(dx, dy) || 1;
        const strength = Math.min(1, distance / 220);
        node.style.setProperty("--px", `${(dx / distance) * 3.5 * strength}px`);
        node.style.setProperty("--py", `${(dy / distance) * 3 * strength}px`);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, [interactive, mood]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function poke() {
    if (!interactive) return;
    window.clearTimeout(timer.current);
    setPoked(true);
    timer.current = window.setTimeout(() => setPoked(false), 560);
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    poke();
  }

  return (
    <svg
      ref={ref}
      viewBox="0 0 200 200"
      role={interactive ? "button" : label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={!interactive && !label ? true : undefined}
      tabIndex={interactive ? 0 : undefined}
      data-mood={mood}
      className={`cat${interactive ? " is-interactive" : ""}${poked ? " is-poked" : ""}${className ? ` ${className}` : ""}`}
      style={{ "--cat-size": `${size}px` } as CSSProperties}
      onClick={interactive ? poke : undefined}
      onKeyDown={interactive ? handleKeyDown : undefined}
    >
      <g className="cat-shadow">
        <ellipse className="c-shadow" cx="100" cy="190" rx="52" ry="6" />
      </g>
      <g className="cat-all">
        <g className="cat-tail">
          <path className="c-tail" d="M140 170 C 180 172 190 136 174 108" fill="none" strokeWidth="16" strokeLinecap="round" />
          <path className="c-tailtip" d="M178 124 C 177 118 176 113 174 108" fill="none" strokeWidth="16" strokeLinecap="round" />
        </g>
        <g className="cat-body">
          <ellipse className="c-fur" cx="100" cy="142" rx="46" ry="46" />
          <ellipse className="c-belly" cx="100" cy="152" rx="26" ry="30" />
          <path className="c-stripe" d="M58 132 q12 3 18 12 M142 132 q-12 3 -18 12" fill="none" strokeWidth="4" strokeLinecap="round" />
          <ellipse className="c-fur" cx="82" cy="184" rx="15" ry="9" />
          <ellipse className="c-fur" cx="118" cy="184" rx="15" ry="9" />
          <path className="c-stripe" d="M78 186 v-4 M85 187 v-5 M115 187 v-5 M122 186 v-4" fill="none" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <g className="cat-head">
          <g className="ear ear-l">
            <path className="c-fur" d="M64 66 L66 26 L98 48 Z" strokeLinejoin="round" />
            <path className="c-ear" d="M71 58 L72 37 L88 48 Z" />
          </g>
          <g className="ear ear-r">
            <path className="c-fur" d="M136 66 L134 26 L102 48 Z" strokeLinejoin="round" />
            <path className="c-ear" d="M129 58 L128 37 L112 48 Z" />
          </g>
          <circle className="c-fur" cx="100" cy="86" r="40" />
          <path className="c-stripe" d="M100 48 v10 M89 50 l2 9 M111 50 l-2 9" fill="none" strokeWidth="3.5" strokeLinecap="round" />
          <ellipse className="c-belly" cx="100" cy="103" rx="21" ry="14" />
          <ellipse className="blush" cx="70" cy="100" rx="7" ry="4.5" />
          <ellipse className="blush" cx="130" cy="100" rx="7" ry="4.5" />
          <g className="eyes eyes-open">
            <ellipse className="c-sclera" cx="84" cy="84" rx="9" ry="10" />
            <ellipse className="c-sclera" cx="116" cy="84" rx="9" ry="10" />
            <g className="pupil">
              <circle className="c-pupil" cx="84" cy="85" r="5.6" />
              <circle className="c-glint" cx="86" cy="82.5" r="1.8" />
              <circle className="c-pupil" cx="116" cy="85" r="5.6" />
              <circle className="c-glint" cx="118" cy="82.5" r="1.8" />
            </g>
          </g>
          <g className="eyes eyes-happy">
            <path className="c-line" d="M75 87 q9 -11 18 0 M107 87 q9 -11 18 0" fill="none" strokeWidth="3.5" strokeLinecap="round" />
          </g>
          <g className="eyes eyes-sleep">
            <path className="c-line" d="M75 83 q9 8 18 0 M107 83 q9 8 18 0" fill="none" strokeWidth="3.5" strokeLinecap="round" />
          </g>
          <g className="eyes eyes-curious">
            <path className="c-line" d="M75 86 q9 -6 18 0 M107 86 q9 -6 18 0" fill="none" strokeWidth="3.5" strokeLinecap="round" />
          </g>
          <path className="c-nose" d="M95.5 95 h9 l-4.5 5.5 z" />
          <g className="mouth-smile">
            <path className="c-line" d="M100 100.5 v3.5 M100 104 q-5 5 -10.5 2 M100 104 q5 5 10.5 2" fill="none" strokeWidth="2" strokeLinecap="round" />
          </g>
          <ellipse className="mouth-open" cx="100" cy="108" rx="5" ry="7" />
          <g className="whiskers">
            <path className="c-whisk" d="M72 98 L46 93 M72 103 L45 105 M128 98 L154 93 M128 103 L155 105" fill="none" strokeWidth="1.6" strokeLinecap="round" />
          </g>
          <path className="drop" d="M146 60 q-7 11 0 15 q7 -4 0 -15 z" />
        </g>
        <g className="coin">
          <circle className="c-coin" cx="156" cy="42" r="12" />
          <circle className="c-coinin" cx="156" cy="42" r="7.5" fill="none" strokeWidth="1.8" />
          <path className="c-coinin" d="M156 38 v8" fill="none" strokeWidth="1.8" strokeLinecap="round" />
        </g>
        <g className="zzz">
          <text className="z" x="140" y="58">z</text>
          <text className="z" x="152" y="42">z</text>
          <text className="z" x="164" y="26">z</text>
        </g>
      </g>
    </svg>
  );
}
