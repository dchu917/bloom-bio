"use client";

import Link from "next/link";
import { ClipboardList, ArrowRight } from "lucide-react";

export default function OverviewPage() {
  return (
    <div>
      <div className="mb-8">
        <h1 className="font-display text-4xl text-gray-900 mb-2">Overview</h1>
        <p className="text-sm text-gray-500">
          Clinical data dashboard for oncology reference endpoints.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link
          href="/soc-reference"
          className="bg-white rounded-2xl border border-gray-100 p-6 hover:border-gray-200 hover:shadow-sm transition-all group"
        >
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-purple-50 text-purple-600">
              <ClipboardList size={24} />
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-gray-900 mb-1 flex items-center gap-2">
                SOC References
                <ArrowRight
                  size={14}
                  className="text-gray-300 group-hover:text-gray-500 transition-colors"
                />
              </h3>
              <p className="text-sm text-gray-500">
                Standard-of-care response rates, survival endpoints, and
                treatment benchmarks across cancer types and lines of therapy.
              </p>
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}
