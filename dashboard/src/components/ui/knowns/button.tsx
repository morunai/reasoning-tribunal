/** @registry name="button" type="ui" title="Button" description="Primary, secondary, ghost and destructive buttons with icons, three sizes and a loading state that stays focusable." */

import { cva } from "class-variance-authority";
import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from "react";
import { cn, focusRing } from "@/lib/knowns/utils";
import { Spinner } from "./spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "quiet";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  // Changed for this app: flat fills and 1px borders instead of shadows and lit edges.
  primary: "border border-primary bg-primary text-primary-foreground not-disabled:hover:bg-primary/90",
  secondary: "border border-border bg-background text-foreground not-disabled:hover:border-border-strong not-disabled:hover:bg-panel",
  ghost: "text-muted-foreground not-disabled:hover:bg-muted not-disabled:hover:text-foreground",
  destructive: "border border-critical bg-background text-critical not-disabled:hover:bg-panel",
  // Inline text action ("Show more", "Add back"): no chip, no lift, just muted ink that brightens.
  quiet: "text-primary underline underline-offset-2 not-disabled:hover:text-foreground",
};

// 24 / 28 / 32 / 36px high with generous side padding; taller on touch screens.
const SIZE: Record<ButtonSize, string> = {
  xs: "h-6 gap-1 rounded-(--radius) px-2 text-[12px] [&_svg]:size-3.5 pointer-coarse:h-8",
  sm: "h-7 gap-1.5 rounded-(--radius) px-3 text-[12.5px] [&_svg]:size-3.5 pointer-coarse:h-9",
  md: "h-8 gap-2 rounded-(--radius) px-3.5 text-[13.5px] [&_svg]:size-4 pointer-coarse:h-10",
  lg: "h-9 gap-2 rounded-(--radius) px-4.5 text-sm [&_svg]:size-[17px] pointer-coarse:h-11",
};
const SQUARE: Record<ButtonSize, string> = {
  xs: "w-6 px-0 pointer-coarse:w-8",
  sm: "w-7 px-0 pointer-coarse:w-9",
  md: "w-8 px-0 pointer-coarse:w-10",
  lg: "w-9 px-0 pointer-coarse:w-11",
};

// Quiet buttons sit in running text: no fixed height, just a hair of padding for the focus ring.
const QUIET_SIZE: Record<ButtonSize, string> = {
  xs: "gap-1 rounded-(--radius) px-0.5 text-[12px] [&_svg]:size-3",
  sm: "gap-1 rounded-(--radius) px-0.5 text-[12.5px] [&_svg]:size-3.5",
  md: "gap-1.5 rounded-(--radius) px-0.5 text-[13.5px] [&_svg]:size-4",
  lg: "gap-1.5 rounded-(--radius) px-0.5 text-sm [&_svg]:size-[17px]",
};

const SIZES = ["xs", "sm", "md", "lg"] as const;
const CHIPS = ["primary", "secondary", "ghost", "destructive"] as const;

/**
 * The button look as a cva map: add a variant of your own here (a `brand` entry under `variant`) and use it as
 * `<Button variant="brand">`, or call it on a link: `<a className={buttonVariants({ variant: "secondary" })}>`.
 * The primary variant takes its colour from `--kn-accent` (default `--primary`).
 */
export const buttonVariants = cva(
  [
    "inline-flex flex-none cursor-pointer items-center justify-center overflow-hidden font-medium tracking-[0.005em] whitespace-nowrap select-none",
    "transition-[background-color,border-color,color] duration-[var(--kn-dur-fast,120ms)] ease-[var(--kn-ease-out,cubic-bezier(.22,1,.36,1))]",
    "disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:flex-none",
    focusRing,
  ],
  {
    variants: {
      variant: VARIANT,
      size: { xs: "", sm: "", md: "", lg: "" },
      square: { true: "", false: "" },
    },
    compoundVariants: [
      ...SIZES.flatMap((size) => [
        { variant: [...CHIPS], size, class: SIZE[size] },
        { variant: "quiet" as const, size, class: QUIET_SIZE[size] },
        { variant: [...CHIPS], size, square: true, class: SQUARE[size] },
      ]),
    ],
    defaultVariants: { variant: "primary", size: "md", square: false },
  },
);

/** Classes for the button look, e.g. on a link: `<a className={buttonClass("secondary")}>`. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", square = false, className?: string) {
  return cn(buttonVariants({ variant, size, square }), className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * Swaps the left icon for a spinner and sweeps a band across the label. The button stays
   * focusable and announces aria-busy; clicks are ignored.
   */
  loading?: boolean;
  /** Icon before the label. Without children the button becomes square (give it an aria-label). */
  icon?: ReactNode;
  /** Icon after the label. */
  iconRight?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  iconRight,
  className,
  children,
  onClick,
  type = "button",
  ...rest
}: ButtonProps) {
  const square = children === undefined || children === null || children === false;
  const left = loading ? <Spinner className="size-[1.1em]" label="" /> : icon;
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        if (loading) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      // "relative" only while loading (for the sweep), so callers can position the button absolutely.
      className={buttonClass(variant, size, square, cn(loading && "relative cursor-progress", className))}
      {...rest}
    >
      {left && <span aria-hidden="true" className="contents">{left}</span>}
      {!square && <span className="relative">{children}</span>}
      {iconRight && <span aria-hidden="true" className="contents">{iconRight}</span>}
      {loading && !square && (
        // A soft band sweeping across the label while it works.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-linear-to-r from-transparent via-[color-mix(in_srgb,var(--background)_45%,transparent)] to-transparent animate-[kn-shimmer_1.3s_ease-in-out_infinite] motion-reduce:hidden"
        />
      )}
    </button>
  );
}
