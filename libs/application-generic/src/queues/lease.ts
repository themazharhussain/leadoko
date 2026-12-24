// A lease says which engine may use a record (a mailbox) right now. It lives on the record itself (`leaseNode`,
// `leaseUntil`) and is taken with one atomic conditional update, so two engines never both believe they own it.

export type LeaseColumns = { leaseNode: string | null; leaseUntil: Date | null };

/** True when `node` holds a live lease. Used before every send as a last check. */
export function holdsLease(lease: LeaseColumns, node: string, now: Date): boolean {
  return lease.leaseNode === node && lease.leaseUntil !== null && lease.leaseUntil.getTime() > now.getTime();
}
