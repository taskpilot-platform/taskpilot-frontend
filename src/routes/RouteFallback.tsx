import { Loader2 } from "lucide-react";

export function RouteFallback() {
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-muted-foreground" role="status" aria-live="polite">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}
