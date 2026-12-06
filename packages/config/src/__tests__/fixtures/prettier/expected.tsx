export function Card({ title }: { title: string }) {
  return (
    <div className="flex items-center rounded-card border border-rule bg-panel p-4 text-sm">
      <h2 className="font-semibold text-foreground">{title}</h2>
      <span aria-label="status" className="ml-2 text-muted-foreground">
        {'ready'}
      </span>
    </div>
  );
}
