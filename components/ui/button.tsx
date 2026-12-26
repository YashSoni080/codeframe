import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva("button", {
  variants: { variant: { default: "primary", outline: "outline-button", ghost: "ghost" } },
  defaultVariants: { variant: "default" },
});
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ asChild, className = "", variant, ...props }, ref) => {
  const Component = asChild ? Slot : "button";
  return <Component ref={ref} className={`${buttonVariants({ variant })} ${className}`} {...props} />;
});
Button.displayName = "Button";
