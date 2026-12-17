"use client";

import { Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n";

/** `refresh`: for pages whose words are drawn by the server (like the home page): re-draw them in the new language. */
export function LanguageSelector({ refresh = false, ios = false }: { refresh?: boolean; ios?: boolean }) {
  const { language, setLanguage } = useTranslation();
  const router = useRouter();

  const select = (
    <select
      aria-label={ios ? "Language" : undefined}
      value={language}
      onChange={(e) => {
        const next = e.target.value as "en" | "hi" | "gu" | "mr";
        if (refresh) {
          // The server reads this cookie to choose the language, so write it before asking for the page again.
          document.cookie = `lang=${next}; path=/; max-age=31536000; SameSite=Lax`;
          router.refresh();
        }
        setLanguage(next);
      }}
      className={ios
        ? "absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
        : "h-11 px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"}
    >
      <option value="en">English</option>
      <option value="hi">हिन्दी</option>
      <option value="gu">ગુજરાતી</option>
      <option value="mr">मराठी</option>
    </select>
  );
  // iOS style: a round globe button; the real <select> sits invisibly on top, so the phone's own language picker opens.
  if (ios) return <span className="ix-fill ix-press relative flex size-11 items-center justify-center rounded-full ix-blue"><Globe className="size-[22px]" aria-hidden />{select}</span>;
  return select;
}
