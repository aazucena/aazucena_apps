export function Card({ title }: { title: string }) {
  return (
    <div className="p-4 flex text-sm bg-panel items-center rounded-card border border-rule">
      <h2 className="font-semibold text-foreground">{title}</h2>
      <span aria-label="status" className="ml-2 text-muted-foreground">
        {'ready'}
      </span>
    </div>
  );
}
