import { useEffect, useRef, useState } from "react";

interface Props {
  value: number;
  format?: (v: number) => string;
  duration?: number;
  className?: string;
}

export default function MetricCounter({ value, format = (v) => Math.round(v).toString(), duration = 800, className }: Props) {
  const [display, setDisplay] = useState(value);
  const from = useRef(value);
  const start = useRef<number | null>(null);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    from.current = display;
    start.current = null;
    const tick = (t: number) => {
      if (start.current === null) start.current = t;
      const k = Math.min(1, (t - start.current) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      setDisplay(from.current + (value - from.current) * e);
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return <span className={className}>{format(display)}</span>;
}
