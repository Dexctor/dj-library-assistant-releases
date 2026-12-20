import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}
export function bytes(n: number) {
  return n >= 1024 ** 3
    ? `${(n / 1024 ** 3).toFixed(1)} Go`
    : n >= 1024 ** 2
      ? `${(n / 1024 ** 2).toFixed(1)} Mo`
      : `${(n / 1024).toFixed(0)} Ko`;
}
export function duration(n: number | null) {
  if (!n) return "—";
  return `${Math.floor(n / 60)}:${Math.floor(n % 60)
    .toString()
    .padStart(2, "0")}`;
}
export function filename(path: string) {
  return path.split(/[\\/]/).pop() || path;
}
