import { Button } from "@/components/ui/Button";

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-400">
      <span className="min-w-0 flex-1 basis-64">{message}</span>
      <Button variant="secondary" onClick={onRetry}>Coba lagi</Button>
    </div>
  );
}
