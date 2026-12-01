---
name: legacy-refactoring
description: Method to refactor a legacy project in small test-first changes, each pinned by a golden master, from the choice of the area to the extraction of a bounded context.
---

# Refactoring a legacy project

Applies once the main specs of an area are recovered (skill `legacy-discovery`). Each refactoring is an ordinary
change of the pack: proposed, reviewed, applied slice by slice, merged. This skill decides what the change contains
and in which order.

## Pin the behaviour first

No extraction, rename or move touches code that no test pins. Before the first structural slice of a change, a
golden master covers the use cases whose code the change touches:

- it records what the current code outputs for chosen inputs (response, rows written, messages sent, files written);
- it passes on the current code, twice in a row after a reset of the data;
- it masks only the fields that differ between two runs (dates, generated ids), and names each mask.

When an output is wrong today, the golden master still records it: a characterization test describes what the code
does, not what it should do. A fix is a separate change, after the refactoring, with its own scenario.

A task whose code has no golden master starts with a `characterize` task for the use cases it touches.

## Seams

A seam is a place where the behaviour of code changes without editing the code there. Legacy code offers few; the
first slices create them, with the smallest edit the golden master covers:

- a constructor or method parameter in place of a `new` or a static call inside the method;
- an interface extracted from a concrete class used in one place;
- a protected method around a call to the outside (clock, random, database, HTTP), overridden in a test subclass;
- a global or a singleton read once at the entry point and passed down.

Each seam is one slice: the golden master passes before and after, and the new unit test uses the seam.

## Catalogue of moves

One move per slice, in this order of risk:

1. **Rename**: a variable, method, class or table column takes the name the recovered spec uses.
2. **Extract**: a method from a long method, a class from a method with its own state, a value object from primitive
   fields that travel together.
3. **Simplify**: a condition inverted to return early, a duplicated branch merged, a flag argument split into two
   methods, dead code that the golden master and the detector both rule out, removed after a person confirms it.
4. **Move**: a method to the class whose state it writes, so that the writes of an aggregate sit in the aggregate.
5. **Abstract**: an interface at a boundary (persistence, messaging, external service), with the legacy code as its
   first implementation.

Moving the writes of a candidate aggregate into one class, behind methods that check its invariants, is the step that
turns an anemic model into a domain model. It comes after the renames and extractions that make those writes visible.

## Strangler fig, one context at a time

A bounded context leaves the legacy code by a strangler fig: a routing point (a front controller branch, a route, a
service alias, a plugin or observer of the framework) sends one use case at a time to the new code, until the legacy
code of that use case has no caller.

- The new code of the context talks to the legacy code through an anti-corruption layer: a translation layer that
  converts legacy records into the model of the context and back, so that legacy names and states never enter it.
- One use case per change. The golden master of the use case runs against both paths during the switch.
- The legacy code of a use case is removed in a later change, once the routing point no longer reaches it.

## Branch by abstraction

When a component that many callers use must be replaced in place:

1. introduce an abstraction that the component implements, and move the callers onto it, one slice per group of
   callers;
2. write the new implementation behind the same abstraction, test first;
3. switch the callers to the new implementation, by configuration when the framework wires it;
4. remove the old implementation.

Each step merges on its own, and the main branch stays releasable between them.

## Mikado, for a change too large for one task

When a naive attempt breaks more than the slice can repair:

1. try the change on a throwaway branch;
2. note each prerequisite the failures reveal, as a node under the goal;
3. revert the attempt entirely;
4. repeat on each prerequisite, until the leaves change without breaking anything.

The leaves become the first tasks of `tasks.md`, the goal the last. Leaves that touch the same files run one after the
other. Poorly covered leaves start with a `characterize` task.

## Choosing where to start

- **Hot spots**: rank files by change count (from `git log`, over the period of `coupling`) times complexity
  (cyclomatic complexity or lines of the file). The top of the list is where refactoring pays first.
- **Subdomains**: classify each recovered context as core (what sets the business apart, worth the deepest model),
  supporting (specific but not differentiating, a simple model) or generic (solved elsewhere, a candidate to replace
  with a library or a product).
- **Context map**: for each pair of contexts that exchange data, name the relationship: shared kernel (shared code
  both sides change together), customer and supplier (one side's needs drive the other's interface), conformist (one
  side adopts the other's model as it is), anti-corruption layer (one side translates), open host service and
  published language (a documented interface and format for many consumers), separate ways (no integration). The map
  tells where an anti-corruption layer is needed before an extraction.

Start with a core context that is a hot spot and has few upstream dependencies on the map.

## What a refactoring change contains

- The requirements it does not change: a refactoring keeps every scenario of the recovered spec.
- A `characterize` task first when the touched use cases have no golden master.
- One slice per seam or move, each with the golden master and the new unit tests green.
- In `design.md`: the hot spot rank, the subdomain, the context map relationship, and the moves in order.
