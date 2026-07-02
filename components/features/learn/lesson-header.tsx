export function LessonHeader({
  section,
  title,
  intro,
}: {
  section: string;
  title: string;
  intro: string;
}) {
  return (
    <header className="mb-12">
      <p className="mb-3 font-mono text-xs font-semibold tracking-widest text-accent uppercase">
        {section}
      </p>
      <h1 className="mb-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">{title}</h1>
      <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">{intro}</p>
    </header>
  );
}
