import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
  weight?: "regular" | "semibold" | "bold";
};

const strokeMap = {
  regular: 1.5,
  semibold: 2,
  bold: 2.5,
} as const;

export function PlayIcon({ size = 16, style, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      style={{ transform: "translateX(1px)", ...style }}
      {...props}
    >
      <path d="M4.5 3.15a.6.6 0 0 1 .91-.51l7.95 4.85a.6.6 0 0 1 0 1.02L5.41 13.36a.6.6 0 0 1-.91-.51V3.15Z" />
    </svg>
  );
}

export function PauseIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="3" width="2.75" height="10" rx="0.9" />
      <rect x="9.25" y="3" width="2.75" height="10" rx="0.9" />
    </svg>
  );
}

export function VolumeIcon({
  size = 16,
  weight = "semibold",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        vectorEffect="non-scaling-stroke"
        d="M2.5 6.2h2.6l3.4-2.8v9.2L5.1 9.8H2.5a.8.8 0 0 1-.8-.8V7a.8.8 0 0 1 .8-.8Z"
      />
      <path vectorEffect="non-scaling-stroke" d="M11 5.6a3.4 3.4 0 0 1 0 4.8" />
      <path vectorEffect="non-scaling-stroke" d="M12.9 3.8a6 6 0 0 1 0 8.4" />
    </svg>
  );
}

export function PlusIcon({
  size = 16,
  weight = "semibold",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      aria-hidden="true"
      {...props}
    >
      <path vectorEffect="non-scaling-stroke" d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  );
}

export function ArrowRightIcon({
  size = 16,
  weight = "semibold",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        vectorEffect="non-scaling-stroke"
        d="M3 8h9.5M8.8 4.2 12.8 8l-4 3.8"
      />
    </svg>
  );
}

export function ArrowLeftIcon({
  size = 16,
  weight = "regular",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        vectorEffect="non-scaling-stroke"
        d="M13 8H3.5M7.2 4.2 3.2 8l4 3.8"
      />
    </svg>
  );
}

export function RefreshIcon({
  size = 15,
  weight = "regular",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        vectorEffect="non-scaling-stroke"
        d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6"
      />
      <path vectorEffect="non-scaling-stroke" d="M13.6 2.7v2.9h-2.9" />
    </svg>
  );
}

export function ImageIcon({
  size = 15,
  weight = "regular",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect
        vectorEffect="non-scaling-stroke"
        x="2.2"
        y="2.8"
        width="11.6"
        height="10.4"
        rx="1.8"
      />
      <circle cx="5.7" cy="6.1" r="1" fill="currentColor" stroke="none" />
      <path
        vectorEffect="non-scaling-stroke"
        d="m3.2 11.4 3.1-3.1 2.4 2.2 1.8-1.6 2.3 2.5"
      />
    </svg>
  );
}

export function SearchIcon({
  size = 15,
  weight = "regular",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      aria-hidden="true"
      {...props}
    >
      <circle vectorEffect="non-scaling-stroke" cx="7.1" cy="7.1" r="4.4" />
      <path vectorEffect="non-scaling-stroke" d="m10.4 10.4 3.1 3.1" />
    </svg>
  );
}

export function TrashIcon({
  size = 15,
  weight = "regular",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        vectorEffect="non-scaling-stroke"
        d="M2.8 4.4h10.4M6.1 2.4h3.8M4.3 4.4l.7 8.4a1 1 0 0 0 1 .9h4a1 1 0 0 0 1-.9l.7-8.4"
      />
    </svg>
  );
}

export function CheckIcon({
  size = 15,
  weight = "semibold",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path vectorEffect="non-scaling-stroke" d="m3.4 8.3 3 3 6.2-6.6" />
    </svg>
  );
}

export function SlidersIcon({
  size = 15,
  weight = "regular",
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeMap[weight]}
      strokeLinecap="round"
      aria-hidden="true"
      {...props}
    >
      <path vectorEffect="non-scaling-stroke" d="M2.5 4.8h11M2.5 11.2h11" />
      <circle
        cx="5.8"
        cy="4.8"
        r="1.4"
        fill="var(--surface)"
        stroke="currentColor"
      />
      <circle
        cx="10.4"
        cy="11.2"
        r="1.4"
        fill="var(--surface)"
        stroke="currentColor"
      />
    </svg>
  );
}
