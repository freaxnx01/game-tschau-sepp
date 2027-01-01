## Resume: Release v0.9.0 for game-tschau-sepp

Plan: `docs/superpowers/plans/2027-01-01-release-v0.9.0.md` (contents, decisions, steps).

All fixes and features are merged and live on `main`. The only open task is cutting
release v0.9.0: promote the curated `[Unreleased]` section of CHANGELOG.md, bump
`version.js`, tag, push, and create the GitHub release. Follow AGENT-NOTES.md "Release flow"
and never regenerate CHANGELOG.md with git-cliff.

**Next step:** run the sim suites and the harness (plan step 1), then work through plan
steps 2-7. Confirm with the user before the push and the GitHub release. If an
implementation task comes up, use `superpowers:subagent-driven-development`.
