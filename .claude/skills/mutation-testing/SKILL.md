---
name: mutation-testing
description: How to read the output of scripts/mutation-test.sh and improve the tests. Use after running that script, or when asked about mutants or mutation testing.
---

# Mutation testing

PIT changes the compiled code on purpose (a mutant) and reruns the tests. A mutant that is not killed is a comment on the
tests, not on the implementation.

## For each mutant in the output

1. Read the source line and say in one sentence which behaviour the mutant breaks.
2. Decide which case it is:

| Case | What to do |
|---|---|
| Behaviour that matters, and no test checks it | Write or strengthen a test |
| `NO_COVERAGE` on code that nothing uses | Propose to delete the code |
| Equivalent: nobody can observe the difference, for example an `if` around only `LOG.debug` | Leave it and report it |
| A test does check it, yet it survived | Probably a false survivor, see below |
| `TIMED_OUT`, `RUN_ERROR`, `MEMORY_ERROR` | Not proof that a test noticed. Find out why |

3. Run the script again. Stop after two rounds and report what is left.

## Writing the test

- Use the cheapest test that sees the behaviour: a plain JUnit test (`XxxTest`) for pure logic, otherwise an extra assertion in an
  existing scenario or endpoint test (`XxxTests`).
- Assert what a caller, a consumer of the event or the database sees. Don't repeat the implementation and don't mock repositories.
- Never change production code only to kill a mutant, and never exclude a class or lower a setting to improve the score.
- 100% is not the goal. No test is better than a test that checks nothing useful.

## False survivors

PIT starts the Spring context once per JVM and inserts the mutants afterwards. It therefore misses:

- code that runs only at startup (`@Bean` methods, constructors of beans, `*Configuration`);
- results that a cache in the context remembers, such as the resource chain in `SpaFallbackConfiguration`.

To check: make the change by hand, run the test normally, and undo the change. If the test fails, the survivor is false. A plain
JUnit test without Spring usually kills it in PIT as well.

## What PIT does not see

SQL in `@Query`, Flyway migrations, annotations (`@Transactional`, `@Lock`, validation) and YAML. A clean report says nothing about
those: check them with a scenario test.
