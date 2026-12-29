/** Buttons and links that look like them. White on black (or the other way round) is the main action; there is one per place. */
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

interface Look {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** In front of the words. Alone it makes a square button, which needs an `aria-label`. */
  icon?: ReactNode;
  iconRight?: ReactNode;
}

const VARIANT: Record<ButtonVariant, string> = {
  primary: "border border-transparent bg-button text-button-foreground not-disabled:hover:opacity-90",
  secondary: "border border-border-strong bg-panel text-foreground not-disabled:hover:bg-muted",
  ghost: "text-muted-foreground not-disabled:hover:bg-muted not-disabled:hover:text-foreground",
  quiet: "text-primary not-disabled:hover:underline underline-offset-4",
};
const SIZE: Record<ButtonSize, string> = {
  xs: "h-7 gap-1.5 px-2 text-[13px] [&_svg]:size-3.5 pointer-coarse:h-9",
  sm: "h-8 gap-1.5 px-3 text-[13px] [&_svg]:size-3.5 pointer-coarse:h-10",
  md: "h-9 gap-2 px-3.5 text-[14px] [&_svg]:size-4 pointer-coarse:h-11",
  lg: "h-10 gap-2.5 px-4.5 text-[14px] [&_svg]:size-4 pointer-coarse:h-12",
};
const SQUARE: Record<ButtonSize, string> = {
  xs: "w-7 px-0 pointer-coarse:w-9",
  sm: "w-8 px-0 pointer-coarse:w-10",
  md: "w-9 px-0 pointer-coarse:w-11",
  lg: "w-10 px-0 pointer-coarse:w-12",
};

export const buttonClass = ({ variant = "primary", size = "md", square = false }: { variant?: ButtonVariant; size?: ButtonSize; square?: boolean } = {}) =>
  cn(
    "inline-flex flex-none items-center justify-center rounded-button font-medium whitespace-nowrap select-none transition-[background-color,border-color,color,opacity] duration-(--dur-state) disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:flex-none",
    VARIANT[variant],
    SIZE[size],
    square && SQUARE[size],
    variant === "quiet" && "px-0",
  );

const content = (icon: ReactNode, children: ReactNode, iconRight: ReactNode) => (
  <>
    {icon}
    {children}
    {iconRight}
  </>
);

export function Button({
  variant,
  size,
  icon,
  iconRight,
  className,
  children,
  type = "button",
  ...rest
}: Look & ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button type={type} className={cn(buttonClass({ variant, size, square: !children && variant !== "quiet" }), className)} {...rest}>
      {content(icon, children, iconRight)}
    </button>
  );
}

export function ButtonLink({ variant, size, icon, iconRight, className, children, ...rest }: Look & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a className={cn(buttonClass({ variant, size, square: !children && variant !== "quiet" }), className)} {...rest}>
      {content(icon, children, iconRight)}
    </a>
  );
}
