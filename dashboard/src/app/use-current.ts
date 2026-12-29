import { useEffect, useState } from "react";

/** The last of these elements whose top has passed `line` (a fraction of the window's height). At the end of the page it is the last one. */
export function useCurrent(ids: readonly string[], line = 0.3): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  const key = ids.join(" ");
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const list = key.split(" ").filter(Boolean);
      const page = document.documentElement;
      let last: string | null = null;
      for (const id of list) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top === undefined) continue;
        if (top > window.innerHeight * line) break;
        last = id;
      }
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 2) last = list.at(-1) ?? last;
      setCurrent(last);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(look);
    };
    look();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [key, line]);
  return current;
}
