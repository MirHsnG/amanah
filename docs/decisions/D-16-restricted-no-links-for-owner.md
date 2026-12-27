# D-16: Restricted rule enforced in the access service, including for the owner

**Context.** FR-APR-02 says Restricted files cannot be shared directly or by link. The owner path in `require()` returned early with full rights, so an owner could still add a direct share after marking a file Restricted; the link check lived in the router.

**Decision.** `services/access.py` denies `share` and `create_link` on Restricted files for everyone, the owner included, before the owner shortcut. Denial is a 404 like every other.

**Consequences.** All Restricted rules live in one place (SDS 7). The UI hides the Link tab and the people tab for Restricted files and explains why.
