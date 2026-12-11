import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";

interface PlaceholderItem {
  title: string;
  description: string;
}

interface StagePlaceholderProps {
  icon: LucideIcon;
  badge?: string;
  title: string;
  description: string;
  items: PlaceholderItem[];
  primaryAction?: { label: string; href: string };
  secondaryAction?: { label: string; href: string };
}

export function StagePlaceholder({
  icon: Icon,
  badge = "Coming in a later stage",
  title,
  description,
  items,
  primaryAction = { label: "Open Query Workspace", href: "/workspace" },
  secondaryAction,
}: StagePlaceholderProps) {
  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="rounded-2xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-10 h-10 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] flex items-center justify-center">
            <Icon className="w-5 h-5 text-[#1D4ED8] dark:text-[#3B82F6]" />
          </div>
          <span className="inline-flex items-center rounded-full border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] px-3 py-1 text-[11px] font-medium text-[#5A5A62] dark:text-[#A1A1AA]">
            {badge}
          </span>
        </div>

        <div className="space-y-2 max-w-2xl">
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6]">
            {title}
          </h2>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
            {description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href={primaryAction.href}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors"
          >
            <span>{primaryAction.label}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          {secondaryAction && (
            <Link
              href={secondaryAction.href}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] hover:bg-[#F1F1EF] dark:hover:bg-[#1F1F24] px-4 py-2 text-xs sm:text-sm font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors"
            >
              {secondaryAction.label}
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] p-5 space-y-1.5"
          >
            <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              {item.title}
            </h3>
            <p className="text-xs leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
              {item.description}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
