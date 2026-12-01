import { cn } from "@/lib/utils";

export function PrologLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("h-8 w-auto shrink-0 text-on-surface", className)}
    >
      <path
        d="M16 6H64C69.5228 6 74 10.4772 74 16V64C74 69.5228 69.5228 74 64 74H46C40.4772 74 36 78.4772 36 84C36 89.5228 31.5228 94 26 94H16C10.4772 94 6 89.5228 6 84V16C6 10.4772 10.4772 6 16 6Z"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 18.5L23.5 25.5L16.5 32.5"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 27H63M27.5 36.5H63M16.5 46H63M16.5 55.5H63M16.5 65H28.5M16.5 74.5H25.5M16.5 84H26.5"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
