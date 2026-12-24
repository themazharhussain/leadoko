type Fact = { title: string; text: string };

/** Three short facts under a hairline. */
export default function FactGrid({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="grid gap-7 border-line border-t pt-[22px] min-[860px]:grid-cols-3">
      {facts.map((fact) => (
        <div key={fact.title}>
          <dt className="font-heading font-extrabold mb-1 text-[15px]">{fact.title}</dt>
          <dd className="text-[15px] text-muted">{fact.text}</dd>
        </div>
      ))}
    </dl>
  );
}
