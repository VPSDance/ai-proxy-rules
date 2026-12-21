# Maintaining AI routing rules

- Edit `data/sources/<provider>.yaml`. Use the project scripts to regenerate `data/providers/` and `rules/` instead of editing them by hand.
- Keep existing exact domain and single-IP rules by default. Missing official documentation, cloud hosting, or an unclear purpose alone does not justify removal.
- Compare generated output before replacing an upstream source or removing rules. Remove a rule only after confirming it is obsolete, matches unrelated traffic, has changed purpose, or has equivalent coverage elsewhere. Document the source and rationale for compatibility rules that could be mistaken for obsolete entries.
- Check shared domain suffixes, broad IP ranges, and ASNs for unintended matches. Prefer exact hostnames when they provide the same coverage.
- Run `pnpm sync --provider <id>`, `pnpm generate`, and `pnpm status` after changes. Review the provider rules and the regional and category aggregates. Before committing, run the local checks in `CONTRIBUTING.md`.
