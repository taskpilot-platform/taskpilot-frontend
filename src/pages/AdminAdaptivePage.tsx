import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProjectFilter } from "@/components/admin/adaptive/ProjectFilter";
import { ScopeTable } from "@/components/admin/adaptive/ScopeTable";
import { getApiErrorMessage } from "@/lib/http";
import { adminAdaptiveService } from "@/services/admin.service";
import type { AdaptiveScopePage, AdaptiveScopeStatus } from "@/types/admin";

const TABS = ["READY", "IN_REVIEW", "ACTIVE", "NO_CHANGE", "INSUFFICIENT", "ALL"] as const;
type Tab = (typeof TABS)[number];
const PAGE_SIZES = [10, 20, 50];
const SEARCH_DELAY_MS = 300;

/** The filters live in the address, so Back from a detail page and a shared link both show the same list. */
function readFilters(params: URLSearchParams) {
  const status = params.get("status") as Tab | null;
  const size = Number(params.get("size"));
  const projectId = Number(params.get("projectId"));
  return {
    tab: status && TABS.includes(status) ? status : ("READY" as Tab),
    q: params.get("q") ?? "",
    projectId: Number.isInteger(projectId) && projectId > 0 ? projectId : undefined,
    project: params.get("project"),
    page: Math.max(1, Math.trunc(Number(params.get("page"))) || 1),
    size: PAGE_SIZES.includes(size) ? size : PAGE_SIZES[0],
  };
}

export default function AdminAdaptivePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { tab, q, projectId, project, page, size } = readFilters(params);
  const [text, setText] = useState(q);
  const [data, setData] = useState<AdaptiveScopePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloads, setReloads] = useState(0);

  const update = (changes: Record<string, string | number | null>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("page");
        for (const [key, value] of Object.entries(changes)) {
          if (value == null || value === "") next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    let current = true;
    const status = tab === "ALL" ? undefined : (tab as AdaptiveScopeStatus);
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminAdaptiveService.listScopes({ status, q, projectId, page: page - 1, size });
        if (current) setData(res.data);
      } catch (err) {
        if (current) setError(getApiErrorMessage(err));
      } finally {
        if (current) setLoading(false);
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [tab, q, projectId, page, size, reloads]);

  // Somebody looked up by name must turn up whatever their status is, so a search leaves the current tab.
  const search = (value: string) => {
    const next = value.trim();
    if (next !== q) update(next ? { q: next, status: "ALL" } : { q: null });
  };

  useEffect(() => {
    const timer = setTimeout(() => search(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts the delay
  }, [text]);

  const clear = () => {
    setText("");
    update({ q: null, projectId: null, project: null, status: null });
  };

  const total = data?.totalElements ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const from = total === 0 ? 0 : (page - 1) * size + 1;

  return (
    <div className="min-h-screen space-y-6 p-4 sm:p-6 md:p-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("admin.adaptive.title")}</h1>
          <p className="text-muted-foreground">{t("admin.adaptive.desc")}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="gap-2 self-start"
          onClick={() => setReloads((n) => n + 1)}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          {t("admin.adaptive.reload")}
        </Button>
      </div>

      {data && !data.learningEnabled && (
        <div
          data-testid="adaptive-flag-off"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <span className="font-semibold">{t("admin.adaptive.flag_off_title")}</span>{" "}
          {t("admin.adaptive.flag_off_desc")}
        </div>
      )}

      <Card className="gap-0 overflow-hidden py-0">
        <div role="group" aria-label={t("admin.adaptive.tabs_label")} className="flex flex-wrap gap-1 border-b p-2">
          {TABS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              data-testid={`tab-${value}`}
              onClick={() => update({ status: value })}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                tab === value ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted"
              }`}
            >
              {t(`admin.adaptive.scope_status.${value}`)}{" "}
              <span className="tabular-nums opacity-70">{data?.counts[value] ?? ""}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <form
            role="search"
            className="relative w-full max-w-sm"
            onSubmit={(e) => {
              e.preventDefault();
              search(text);
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("admin.adaptive.search")}
              aria-label={t("admin.adaptive.search")}
              className="pl-9"
            />
          </form>
          <ProjectFilter
            value={projectId ? (project ?? `#${projectId}`) : null}
            onChange={(option) =>
              update(
                option
                  ? { projectId: option.projectId, project: option.name, status: "ALL" }
                  : { projectId: null, project: null },
              )
            }
          />
          {(q || projectId) && (
            <Button type="button" variant="ghost" size="sm" onClick={clear}>
              {t("admin.adaptive.clear")}
            </Button>
          )}
        </div>

        {error ? (
          <p role="alert" className="px-4 py-10 text-center text-sm text-destructive">
            {error}
          </p>
        ) : data ? (
          <div aria-busy={loading} className={loading ? "opacity-60" : undefined}>
            <ScopeTable rows={data.items} minimumSamples={data.minimumSamples} />
          </div>
        ) : (
          <div className="space-y-3 p-4" aria-hidden>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-muted" />
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
          <label className="flex items-center gap-2">
            {t("admin.adaptive.page_size_before")}
            <select
              value={size}
              onChange={(e) => update({ size: e.target.value })}
              className="h-8 rounded-md border bg-background px-2 text-foreground"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {t("admin.adaptive.page_size_after")}
          </label>
          <div className="flex items-center gap-3">
            <span className="tabular-nums" data-testid="scopes-range">
              {t("admin.adaptive.range", { from, to: Math.min(page * size, total), total })}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => update({ page: page - 1 })}
            >
              {t("admin.adaptive.prev")}
            </Button>
            <span className="tabular-nums">{t("admin.adaptive.page_of", { page, pages: totalPages })}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => update({ page: page + 1 })}
            >
              {t("admin.adaptive.next")}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
