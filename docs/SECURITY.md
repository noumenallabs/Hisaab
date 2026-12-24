# Security principles

Points marked (assumed) were inferred from the code and need the owner to confirm them.

**Protect:** trip expenses and balances, names and email addresses, receipts, invite codes, and the audit trail.

**Boundaries**

- The database decides who can see or change a trip, through row-level security and Postgres functions. Hiding a button is not protection.
- The browser never writes to tables directly. It calls the functions.
- Functions that run with raised rights check the caller themselves and fix their `search_path`.
- The audit trail cannot be edited.
- Only the public Supabase key belongs in the client.

**Realistic threats:** a member reading or changing another trip, an invite code being guessed or reused, a removed member keeping access, and repeated requests recording money twice.

**Out of scope:** a trip member who enters a false expense. The audit trail is the answer to that. (assumed)

**Needs the owner's approval:** hosted migrations, weaker database rules, deleting trips or users, and any use of the Supabase service key.
