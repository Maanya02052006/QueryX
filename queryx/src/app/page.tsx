import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  FileDown,
  Sparkles,
  TerminalSquare,
} from "lucide-react";

const FEATURES = [
  {
    icon: TerminalSquare,
    title: "AI SQL Generation",
    description:
      "Ask questions in plain English with schema-aware SQL generation, safety confirmations, and conversational follow-ups.",
  },
  {
    icon: BarChart3,
    title: "Data Visualisation",
    description:
      "Automatically transform query results into responsive bar charts and pie charts with clear labels and tooltips.",
  },
  {
    icon: Sparkles,
    title: "AI Insights",
    description:
      "Receive structured summaries, key metrics, percentages, and grounded observations right beneath your results.",
  },
  {
    icon: FileDown,
    title: "PDF Reports",
    description:
      "Export presentation-ready multi-page PDF reports combining your question, SQL, charts, tables, and insights.",
  },
];

export default function HomePage() {
  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-14">
      {/* Hero Section */}
      <section className="space-y-6 max-w-3xl">
        <div className="inline-flex items-center gap-2.5 rounded-full border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] px-3 py-1.5">
          <span className="w-5 h-5 rounded-md bg-[#111113] dark:bg-[#F4F4F6] text-white dark:text-[#111113] flex items-center justify-center font-mono text-[9px] font-bold">
            QX
          </span>
          <span className="text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8]">
            QueryX · AI Database Assistant
          </span>
        </div>

        <div className="space-y-4">
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight leading-[1.15] text-[#111113] dark:text-[#F4F4F6]">
            Your Data. Your Questions. Intelligent Answers.
          </h2>
          <p className="text-base sm:text-[17px] leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA] max-w-2xl">
            QueryX is an AI-powered natural language database assistant for
            MySQL. Ask questions in plain English to generate safe SQL, explore
            live results, visualize trends, uncover insights, and export
            clean PDF reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-5 py-2.5 text-sm font-medium text-white transition-colors"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            href="/workspace"
            className="inline-flex items-center gap-2 rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#141417] hover:bg-[#F8F8F7] dark:hover:bg-[#1F1F24] px-5 py-2.5 text-sm font-medium text-[#111113] dark:text-[#F4F4F6] transition-colors"
          >
            <TerminalSquare className="w-4 h-4 text-[#5A5A62] dark:text-[#A1A1AA]" />
            <span>Open Query Workspace</span>
          </Link>
        </div>
      </section>

      {/* Feature Overview */}
      <section className="space-y-4 border-t border-[#E5E5E3] dark:border-[#27272E] pt-10">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B73] dark:text-[#9A9AA6]">
            Core Capabilities
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="rounded-xl border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7]/60 dark:bg-[#141417] p-5 space-y-2.5"
              >
                <div className="w-8 h-8 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#18181C] flex items-center justify-center">
                  <Icon className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                </div>
                <h4 className="text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  {feature.title}
                </h4>
                <p className="text-[13px] leading-relaxed text-[#5A5A62] dark:text-[#A1A1AA]">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
