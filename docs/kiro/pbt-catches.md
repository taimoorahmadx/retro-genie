# Bugs Caught by Property-Based Tests

Every bug a property test found, especially ones unit tests missed. This answers judge question Q7 with real examples.

When a property test fails:
1. Copy the shrunk counterexample into a new row.
2. Keep the counterexample as a regression unit test.
3. Fix the bug, then fill in the fix commit.
4. Add a BUILD_LOG entry tagged `[pbt]` `[bug-caught]`.

| Date | Property ID | Property | Shrunk counterexample | Would a unit test have caught it? | Root cause | Fix commit |
|---|---|---|---|---|---|---|
