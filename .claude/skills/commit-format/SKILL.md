---
name: commit-format
description: Writes git commit messages in this repo's Conventional Commits format. Use when committing code changes.
---

1. Run `git diff --cached` to see what is staged.
2. Read the "Commits" section of `AGENTS.md` at the repo root and follow it:
   `<type>(<scope>): <summary>` with the types and scopes listed there.
3. Add a body only when the reason for the change isn't obvious from the
   summary; explain why, not which files changed.
