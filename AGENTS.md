# Working on Feather

The canonical repository is [PigeonFlare/Feather](https://github.com/PigeonFlare/Feather). The default branch is `main` with upstream `origin/main`. Keep work in this checkout. Verify the repository root, expected origin, current branch, upstream and working tree before editing. Respect existing user changes.

## Delivery

When asked to implement changes here, finish by testing, reviewing the diff, committing only the requested files and pushing the current work branch to this repository unless the user asks for a local-only change or a different workflow. On a new branch, set its matching upstream. Confirm the remote commit and report it. Do not force-push, publish unrelated changes, infer a release request, or push on a timer. If the remote has diverged, preserve both histories and stop before destructive actions.

Do not commit personal paths, profiles, keys, tokens, private test content, dependencies, generated installers or machine-specific logs. Use the user's current Git identity. Keep releases separate from normal commits.

## Quality gates

- Follow the small, scoped checks in README.md during development. Run `bash tests/check.sh` with its external Node dependencies for a release or integration change. On macOS use a fresh output directory. Use disposable profiles and loopback fixtures only for automated tests. Public-page checks are opt-in.
- Keep permission grants explicit. No broad default access, personal browsing capture, remote code, preference editing or automatic tab discard. If a change could affect layout, interaction or loading, include a guard and rollback test.
- Recheck affected benchmark cases after engine or policy changes. Retain negative results. Keep historic results explicitly versioned or regenerate reports with corresponding digests. Avoid blanket percentage claims.
- Ship public releases only after verifying the bundle contents and signing status. Do not represent ad hoc builds as notarized or store approved.
