import { useEffect, useState } from "react";
import { isStill } from "@/app/settings";
import { integer } from "@/lib/format";

const DURATION = 400;
/** Only the first numbers after the page has opened count up. */
let until = 0;

/** A whole number that counts up once. Screen readers and paper get the number itself. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const start = performance.now();
    until ||= start + 100;
    if (start > until || value === 0 || isStill()) return;
    let frame = 0;
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, now - start) / DURATION);
      setShown(Math.round(value * (1 - (1 - part) ** 3)));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setShown(value);
    };
  }, [value]);
  return (
    <>
      <span aria-hidden="true">{integer(shown)}</span>
      <span className="sr-only">{integer(value)}</span>
    </>
  );
}
