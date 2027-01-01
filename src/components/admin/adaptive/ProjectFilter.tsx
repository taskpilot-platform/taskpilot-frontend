import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getApiErrorMessage } from "@/lib/http";
import { adminAdaptiveService } from "@/services/admin.service";
import type { AdaptiveProjectOption } from "@/types/admin";

interface ProjectFilterProps {
  /** Name of the chosen project, or null for all projects. */
  value: string | null;
  onChange: (project: AdaptiveProjectOption | null) => void;
}

/** Project dropdown that searches on the server, so it never has to hold every project. */
export function ProjectFilter({ value, onChange }: ProjectFilterProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<AdaptiveProjectOption[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const res = await adminAdaptiveService.searchScopeProjects(search);
        if (!current) return;
        setOptions(res.data);
        setMessage(
          res.data.length === 0
            ? t("admin.adaptive.project_none")
            : res.data.length >= 20
              ? t("admin.adaptive.project_more")
              : null,
        );
      } catch (err) {
        if (!current) return;
        setOptions([]);
        setMessage(getApiErrorMessage(err));
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, search, t]);

  const choose = (project: AdaptiveProjectOption | null) => {
    onChange(project);
    setOpen(false);
    setSearch("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="max-w-xs justify-between gap-2" data-testid="project-filter">
          <span className="truncate">
            {t("admin.adaptive.project_label")}:{" "}
            <span className="font-semibold">{value ?? t("admin.adaptive.project_all")}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <Input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("admin.adaptive.project_search")}
          aria-label={t("admin.adaptive.project_search")}
        />
        <div className="mt-2 flex max-h-64 flex-col overflow-y-auto">
          {!search.trim() && (
            <OptionButton label={t("admin.adaptive.project_all_option")} onClick={() => choose(null)} />
          )}
          {options.map((option) => (
            <OptionButton key={option.projectId} label={option.name} onClick={() => choose(option)} />
          ))}
        </div>
        {message && <p className="px-2 pt-2 text-xs text-muted-foreground">{message}</p>}
      </PopoverContent>
    </Popover>
  );
}

function OptionButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-md px-2 py-2 text-left text-sm hover:bg-muted">
      {label}
    </button>
  );
}
