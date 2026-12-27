# D-19: Audit chain lock held until the transaction ends

**Context.** SDS 11 asks for appends under a process-wide lock so the chain never forks. Computing `seq = last + 1` and releasing the lock before the caller commits would let two requests compute the same `seq`.

**Decision.** `audit.append` takes a process-wide lock and keeps it until the SQLAlchemy transaction ends (commit, rollback or close, via `after_transaction_end`). Several entries in one transaction reuse the lock. Acquisition times out after 10 s and fails closed.

**Consequences.** Appends are serialised. With a single process (D-10) and short transactions, the cost is negligible.
