import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

// Joins class names and resolves conflicting Tailwind classes (last one wins).
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
