import type { ReactNode } from 'react';

type FromParamsProps<P> = {
  params: Promise<P>;
  render: (params: P) => ReactNode;
};

/** Reads ids from the URL. Must sit behind <Suspense> (Cache Components keeps the shell static). */
export default async function FromParams<P>({ params, render }: FromParamsProps<P>) {
  return render(await params);
}
