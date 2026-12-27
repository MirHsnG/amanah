# D-21: Audit entries are not pruned automatically

**Context.** FR-PRV-05 sets a one-year retention for audit entries, but SDS 11 verification requires contiguous sequence numbers starting at 1: deleting old entries would look exactly like tampering.

**Decision.** The cleanup job does not delete audit entries. Retention is handled as an operational procedure: export the log and the current head hash, then start a new chain whose first entry records the previous head hash (an anchored chain). This is documented in the retention policy and listed as future work for automation.

**Consequences.** The demo keeps a fully verifiable chain. The report lists this as a known deviation from FR-PRV-05 with the mitigation above.
