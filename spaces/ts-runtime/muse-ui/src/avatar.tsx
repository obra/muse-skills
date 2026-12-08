/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement } from "react";
import { Avatar as BaseAvatar } from "@hatch/base-ui/avatar";
import { cx } from "./styles.js";

/** `xs` 24px, `sm` 32px, `md` 40px (the default), `lg` 48px, `xl` 64px. */
export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

export type AvatarProps = {
  /** The person's or thing's name: the image's alt text and the source of the initials. */
  name: string;
  /** An image to show; the initials stand in until it loads, or when it fails. */
  src?: string;
  /** `xs` (24px), `sm` (32px), `md` (40px, the default), `lg` (48px) or `xl` (64px). */
  size?: AvatarSize;
  className?: string;
};

// HatchAvatar's initials: semibold, sized with the circle (caption-1 at 24px,
// body at 32px), one letter up to 32px and two from 40px.
const SIZES: Record<AvatarSize, string> = {
  xs: "size-6 text-caption-1",
  sm: "size-8 text-body",
  md: "size-10 text-title-3",
  lg: "size-12 text-title-2",
  xl: "size-16 text-title-1",
};
const ONE_LETTER: ReadonlySet<AvatarSize> = new Set(["xs", "sm"]);

function initials(name: string, oneLetter: boolean): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? "")[0] ?? "";
  const last = !oneLetter && words.length > 1 ? (Array.from(words[words.length - 1] ?? "")[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * A round picture of a person or thing, with their initials on a neutral fill when there is no image.
 *
 * @guidance A picture of a person or thing, or its initials from `name` when
 * there is no `src`. `size` is `xs`, `sm`, `md` (the default), `lg` or `xl`: 24,
 * 32, 40, 48 and 64px.
 * @category Display
 */
export function Avatar({ name, src, size = "md", className }: AvatarProps): ReactElement {
  return (
    <BaseAvatar.Root
      className={cx(
        "inline-flex shrink-0 cursor-default items-center justify-center overflow-hidden rounded-full bg-foreground/10 align-middle font-semibold text-foreground select-none",
        SIZES[size],
        className,
      )}
    >
      {src == null ? null : <BaseAvatar.Image src={src} alt={name} className="size-full object-cover" />}
      <BaseAvatar.Fallback aria-label={name} role="img">
        {initials(name, ONE_LETTER.has(size))}
      </BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
}
