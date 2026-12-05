"use client";

import { useEffect, useState } from "react";

/** The current year, refreshed in the browser so a long-cached page never shows an old one. */
export function Year() {
  const [year, setYear] = useState(new Date().getFullYear());
  useEffect(() => setYear(new Date().getFullYear()), []);
  return <span suppressHydrationWarning>{year}</span>;
}
