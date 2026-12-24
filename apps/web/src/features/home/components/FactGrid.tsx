export type Fact = { title: string; text: string };

/** A few short facts under a hairline, term on the left. */
export default function FactGrid({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="mt-2 grid border-line border-t text-[15px] leading-[1.5]">
      {facts.map((fact) => (
        <div
          key={fact.title}
          className="grid gap-x-5 gap-y-0.5 border-line border-b py-3 last:border-b-0 last:pb-0 min-[600px]:grid-cols-[150px_minmax(0,1fr)]"
        >
          <dt className="font-bold">{fact.title}</dt>
          <dd className="text-muted">{fact.text}</dd>
        </div>
      ))}
    </dl>
  );
}
