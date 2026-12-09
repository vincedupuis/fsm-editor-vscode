# UML semantics

What UML 2.5.1 (chapter 14) says a state machine does when it runs, rule by rule, with the tests that check it in the
generated code: `test/unit/codegen.test.ts` (TypeScript, `ts.jinja`) and `test/unit/sml.test.ts` (C++ for Boost.SML,
`sml.jinja`). What makes a machine valid (the constraints of 14.5 and the rules of the text) is fsm-cli's list,
`../fsm-cli/tests/uml-constraints.md`, checked against its test cases.

Each `###` heading is a rule, with its section of the specification. Under it, `- TypeScript:` and `- C++:` lines name
the tests that check it, by their titles (a title with `${…}` in the file is named with a value in its place), or say
`not applicable: <reason>`. `npm run test:unit` (`test/unit/umlSemantics.test.ts`) fails when a rule has no line for
either template, or names a test the file doesn't have. A rule of the specification that isn't here is a hole: add it,
with its tests.

## Run-to-completion and events

### Starting runs the initial compound transition (14.2.3.9.1)
- TypeScript: MediaPlayer: hierarchy, orthogonal regions, choice, exit point, deep history, timer, do activity
- C++: MediaPlayer: hierarchy, orthogonal regions, choice, exit point, deep history, timer, do activity

### One event at a time, each step ending in a stable configuration (14.2.3.9.1)
- TypeScript: order of events: first in, first out; an event sent from an action waits for its transition to end
- C++: order of events: first in, first out; an event sent from an action waits for its transition to end

### An event that enables no transition and is not deferred is discarded (14.2.3.9.1)
- TypeScript: an event that no transition takes and no state defers is discarded
- C++: an event that no transition takes and no state defers is discarded

### Each bottom-level region fires at most one transition per event (14.2.3.9.1)
- TypeScript: inner transitions take priority, and orthogonal regions both react
- C++: inner transitions take priority, and orthogonal regions both react

### Several triggers on a transition are disjunctive (14.2.3.8)
- TypeScript: a transition with several triggers fires on each of them
- C++: completion of a composite state, initial effects, several triggers, invariant

### An any-receive trigger takes the events no other transition of its source names (14.2.3.9.2)
- TypeScript: all takes the events the state's other transitions don't name, except deferred and time events
- C++: all takes the events the state's other transitions don't name, except deferred and time events

### Guards are evaluated before the compound transition fires (14.2.3.8.3, 14.2.3.9.2)
- TypeScript: one event in several regions: every guard is evaluated before any transition fires
- C++: one event in several regions: every guard is evaluated before any transition fires

### A transition is enabled only when a whole path has true guards (14.2.3.9.2)
- TypeScript: junctions are static: the transition only fires when a whole path is enabled
- C++: junctions are static: the transition only fires when a whole path is enabled

### A state test holds while its state is active (14.2.3.8.3)
- TypeScript: a state test in(S) holds while S is active
- C++: a state test in(S) holds while S is active

## Priorities and conflicts

### A substate's transition has priority over its enclosing state's (14.2.3.9.4)
- TypeScript: inner transitions take priority, and orthogonal regions both react
- C++: inner transitions take priority, and orthogonal regions both react

### An internal transition conflicts only with transitions leaving its state (14.2.3.9.3)
- TypeScript: a substate's internal transition has priority over its enclosing state's transition
- C++: a substate's internal transition has priority over its enclosing state's transition

## Entering and exiting states

### The execution sequence: exits to the least common ancestor, the effect, then entries (14.2.3.9.6, Figure 14.2)
- TypeScript: Figure 14.2: exits up to the least common ancestor, the effect, then the entries from the outermost
- C++: Figure 14.2: exits up to the least common ancestor, the effect, then the entries from the outermost

### Entry behaviors after the incoming effect, from the outermost state (14.2.3.4.5, 14.2.3.8.4)
- TypeScript: Figure 14.2: exits up to the least common ancestor, the effect, then the entries from the outermost
- C++: Figure 14.2: exits up to the least common ancestor, the effect, then the entries from the outermost
- C++: transitions into and out of nested states

### Exit behaviors from the innermost state, the state's own last (14.2.3.4.6, 14.2.3.8.2)
- TypeScript: a transition leaving a composite state exits its substates from the innermost
- C++: a transition leaving a composite state exits its substates from the innermost

### The machine is in a state from before its entry behavior until after its exit behavior (14.2.3.4.5, 14.2.3.4.6)
- TypeScript: the machine is in a state from before its entry behavior until after its exit behavior
- C++: the machine is in a state from before its entry behavior until after its exit behavior

### A do activity starts after the entry behavior, and is aborted before the exit behavior (14.2.3.4.3, 14.2.3.4.6)
- TypeScript: a do activity starts after its entry behavior, and is aborted before its exit behavior
- C++: a do activity starts after its entry behavior, and is aborted before its exit behavior

### An internal transition doesn't affect the do activity (14.2.3.4.3)
- TypeScript: an internal transition does not stop the do activity
- C++: an internal transition does not stop the do activity

### Default entry of a region through its initial pseudostate (14.2.3.2, 14.2.3.4.5)
- TypeScript: fork, orthogonal regions and join
- C++: fork, orthogonal regions and join

### Explicit entry of one region enters the other orthogonal regions by default (14.2.3.2, 14.2.3.4.5)
- TypeScript: a transition into one region of an orthogonal state enters its other regions by default
- C++: a transition into one region of an orthogonal state enters its other regions by default

### Leaving an orthogonal state exits each region, then the state (14.2.3.4.6)
- TypeScript: orthogonal regions are entered, and left, in region order
- C++: orthogonal regions are entered, and left, in region order

## Transitions

### External transitions exit their source; internal ones don't (14.2.3.8.1)
- TypeScript: self transitions leave and re-enter; internal transitions do not
- C++: self transitions leave and re-enter; internal transitions do not

### Local transitions don't exit their composite state (14.2.3.8.1, 14.2.3.8.2)
- TypeScript: local transitions do not leave their composite state; external ones do
- C++: local transitions do not leave their composite state; external ones do

## Completion

### A simple state completes after its entry and do activities (14.2.3.8.3)
- TypeScript: do activities: the state completes when they end
- C++: do activities: the state completes when they end

### A composite state completes when every region reached its final state and its do activities ended (14.2.3.6, 14.2.3.8.3)
- TypeScript: an orthogonal state completes when every region has reached its final state
- TypeScript: a composite or submachine state with a do activity completes once the activity has ended
- C++: an orthogonal state completes when every region has reached its final state
- C++: a composite or submachine state with a do activity completes once the activity has ended

### A submachine state completes when its submachine reached its final state and its do activities ended (14.2.3.8.3)
- TypeScript: a composite or submachine state with a do activity completes once the activity has ended
- C++: a composite or submachine state with a do activity completes once the activity has ended
- TypeScript: Order and Payment: submachine with entry and exit point references
- TypeScript: a submachine's do activity is ended through its parent, named by the submachine states leading to it
- C++: Order and Payment: submachine with entry and exit point references
- C++: a submachine's do activity is ended through its parent, named by the submachine states leading to it

### Completion events go before the waiting events (14.2.3.8.3)
- TypeScript: deferred events: in arrival order, after the completion events, before the other waiting events
- C++: completion events go before deferred events

### A completion transition with a false guard is not taken (14.2.3.8.3)
- TypeScript: a completion transition with a false guard is not taken
- C++: a completion transition with a false guard is not taken

### Completing every top-level region finishes the machine (14.2.3.8.3)
- TypeScript: MediaPlayer: hierarchy, orthogonal regions, choice, exit point, deep history, timer, do activity
- C++: C++ keywords as names, lost completion events, timers and final states

## Deferred events

### A deferred event waits until a state no longer defers it (14.2.3.4.4)
- TypeScript: deferred events are replayed after a state change
- C++: deferred events are replayed after a state change

### A transition of the deferring state that names the event takes it (14.2.3.4.4)
- TypeScript: a deferred event is taken by a transition of the deferring state that names it
- C++: a deferred event is taken by a transition of the deferring state that names it

### An event deferred by a composite state stays deferred while it is active (14.2.3.4.4)
- TypeScript: an event deferred by a composite state stays deferred while it is active
- C++: an event deferred by a composite state stays deferred while it is active

## History

### Shallow history restores the last direct substate (14.2.3.4.4)
- TypeScript: shallow history restores one level, deep history every level
- C++: shallow history restores one level

### Deep history restores the whole last configuration (14.2.3.4.4)
- TypeScript: shallow history restores one level, deep history every level
- C++: deep history restores every level
- C++: deep history resumes a submachine

### The default history transition on the first entry and after the final state (14.2.3.4.4, 14.2.3.4.5)
- TypeScript: history: the default transition on the first entry and after the region's final state, else the last state
- C++: history: the default transition on the first entry and after the region's final state, else the last state

### Without a default history transition, the region's default entry (14.2.3.4.4)
- TypeScript: history without a default transition: the default entry of its region
- C++: history without a default transition: the default entry of its region

## Pseudostates

### A fork enters orthogonal regions; a join waits for all its sources (14.2.3.7)
- TypeScript: fork, orthogonal regions and join
- C++: fork, orthogonal regions and join

### A junction's guards are evaluated before the compound transition (14.2.3.7)
- TypeScript: a choice evaluates its guards after the effects before it; a junction before them
- C++: a junction evaluates its guards before the effects of its compound transition

### A junction with no true guard and no else disables the transition (14.2.3.7)
- TypeScript: a junction whose guards are all false, without [else], does not fire
- C++: a junction whose guards are all false, without [else], does not fire

### A choice's guards are evaluated when it is reached, after the effects before it (14.2.3.7)
- TypeScript: a choice evaluates its guards after the effects before it; a junction before them
- C++: a choice evaluates its guards after the effects before it

### Else is taken when no other guard holds (14.2.3.7)
- TypeScript: several true guards on a choice: the first true branch in file order, else last
- C++: several true guards on a choice: the first true branch in file order, else last
- C++: an exit reference's branches are taken after the submachine left, [else] when no guard holds

### Entering through an entry point: the state's entry, then the point's transition (14.2.3.4.6, 14.2.3.7)
- TypeScript: entry and exit points of a composite state
- C++: entry and exit points of a composite state
- C++: an entry point leading two levels down

### An entry point without a transition inside enters its state by default (14.2.3.4.6)
- TypeScript: an entry point without a transition inside enters its state by default
- C++: an entry point without a transition inside enters its state by default

### An entry point with transitions into several regions acts as a fork (14.2.3.7)
- TypeScript: an entry point with several transitions works as a fork
- C++: an entry point with several transitions works as a fork

### Leaving through an exit point: the inner effect, the state's exit, then the outer effect (14.2.3.4.6, 14.2.3.7)
- TypeScript: entry and exit points of a composite state
- TypeScript: exit points of several levels: each state is exited after the action entering its point
- C++: entry and exit points of a composite state
- C++: effects between the exits of several levels

### An exit point can lead back into its own state, or to one of its entry points (14.2.4.9)
- TypeScript: an exit point or exit reference can lead back into its own state
- C++: an exit point or exit reference can lead back into its own state

### Terminate stops the machine, aborting the do activities (14.2.3.7)
- TypeScript: terminate stops the machine
- TypeScript: terminate: the source is left; the do activities of the states still active are aborted, without their exits
- C++: terminate: the source is left, then the machine stops
- C++: terminate: the do activities of the states still active are aborted, without their exits
- C++: terminate in a region: the other regions do not fire

### A terminate inside a submachine terminates the whole machine (14.2.3.4.7, 14.2.3.7)
- TypeScript: a terminate inside a submachine terminates the whole machine
- C++: a terminate inside a submachine terminates the whole machine

## Submachines

### A submachine is entered by default, or through its entry points (14.2.3.4.7, 14.2.3.5)
- TypeScript: Order and Payment: submachine with entry and exit point references
- C++: Order and Payment: submachine with entry and exit point references
- C++: the machine's own entry and exit points

### A submachine is left through its final state, a group transition or its exit points (14.2.3.4.7, 14.2.3.5)
- TypeScript: Order and Payment: submachine with entry and exit point references
- TypeScript: an exit reference's branches are taken after the submachine left, [else] when no guard holds
- C++: Order and Payment: submachine with entry and exit point references
- C++: an exit reference's branches are taken after the submachine left, [else] when no guard holds

### An exit reference can lead back into its own submachine state (14.2.4.9)
- TypeScript: an exit point or exit reference can lead back into its own state
- C++: an exit point or exit reference can lead back into its own state

### Each submachine state is an instance of its own (14.2.3.4.7)
- TypeScript: two submachine states using the same machine are two instances, each with its own behaviors
- C++: two submachine states using the same machine are two instances, each with its own behaviors

## Protocol state machines

### Preconditions, postconditions and state invariants are checked (14.4.3.2)
- TypeScript: protocol machines check preconditions, postconditions and invariants, and report an event no transition takes
- C++: protocol machines check preconditions, postconditions and invariants, and report an event no transition takes

### A branch is selected by its precondition (14.4.3.2)
- TypeScript: protocol machines select a branch by its precondition, and check the branch's postcondition
- C++: protocol machines select a branch by its precondition, and check the branch's postcondition

### An event no transition refers to is allowed in every state (14.4.3.2.3)
- TypeScript: protocol machines: an event that no transition names, only deferred, is allowed in every state
- C++: protocol machines: an event that no transition names, only deferred, is allowed in every state

## Where fsm differs from UML

The run-time rules `docs/UML-CONFORMANCE.md` (fsm-cli's) describes under "Differences".

### Exit points reached from several orthogonal regions (14.2.3.7)
- TypeScript: an exit point reached from several orthogonal regions: the first region to reach it leaves the state
- C++: an exit point reached from several orthogonal regions: the first region to reach it leaves the state

### Transitions of orthogonal regions leaving their state (14.2.3.9.3, 14.2.3.9.5)
- TypeScript: one event in orthogonal regions: the one staying inside fires first, then the one leaving the state
- TypeScript: one event in orthogonal regions: of two transitions leaving states one inside the other, the inner one fires first
- TypeScript: one event in orthogonal regions: the transitions fire in region order; of two leaving the state, the first
- C++: one event in orthogonal regions: the one staying inside fires first, then the one leaving the state
- C++: one event in orthogonal regions: of two transitions leaving states one inside the other, the inner one fires first
- C++: one event in orthogonal regions: of two transitions leaving the state, the first fires

## Where UML leaves the semantics undefined

The choices `docs/UML-CONFORMANCE.md` (fsm-cli's) describes under "Not defined by UML": each of its points is a rule here
(`test/unit/umlSemantics.test.ts` checks it).

### Default entry without an initial pseudostate (14.2.3.2, 14.2.3.4.5)
- TypeScript: not applicable: an error of the validator, which the generated code never meets
- C++: not applicable: an error of the validator, which the generated code never meets

### Several true guards on a choice or junction (14.2.3.7)
- TypeScript: several true guards on a choice: the first true branch in file order, else last
- TypeScript: several true guards on a junction: the first true branch in file order, else last
- C++: several true guards on a choice: the first true branch in file order, else last
- C++: several true guards on a junction: the first true branch in file order, else last

### Local transitions of a state with several regions (14.2.3.8.2)
- TypeScript: a local transition from a state with several regions restarts only the target region
- TypeScript: a substate's transition keeps a local transition of its enclosing state from firing, even in another region
- TypeScript: a transition leaving a state with several regions and a local transition of it, on one event: the first enabled fires
- C++: a local transition from a state with several regions restarts only the target region
- C++: a substate's transition keeps a local transition of its enclosing state from firing, even in another region
- C++: a transition leaving a state with several regions and a local transition of it, on one event: the first enabled fires

### Conflicting transitions (14.2.3.9.3, 14.2.3.9.4)
- TypeScript: conflicting transitions of a state: the first enabled one in file order fires
- C++: conflicting transitions of a state: the first enabled one in file order fires

### One event in several orthogonal regions (14.2.3.9.1)
- TypeScript: one event in orthogonal regions: a transition leaving its own composite state fires in region order too
- TypeScript: one event in orthogonal regions: a submachine's guards are evaluated first, its transitions fire at its state's place
- C++: one event in orthogonal regions: a transition leaving its own composite state fires in region order too
- C++: one event in orthogonal regions: a submachine's guards are evaluated first, its transitions fire at its state's place

### Simultaneous completion events (14.2.3.8.3)
- TypeScript: simultaneous completion events: in the order their states completed, all before the next event
- C++: simultaneous completion events: in the order their states completed, all before the next event

### Order of events (14.2.3.9.1, 14.2.3.8)
- TypeScript: order of events: first in, first out; an event sent from an action waits for its transition to end
- TypeScript: deferred events: in arrival order, after the completion events, before the other waiting events
- C++: order of events: first in, first out; an event sent from an action waits for its transition to end
- C++: deferred events: in arrival order, after the completion events, before the other waiting events

### Deferred events and enclosing states (14.2.3.4.4, 14.5.9.6)
- TypeScript: a state deferring an event has priority over an enclosing state's transition
- C++: a state deferring an event has priority over an enclosing state's transition

### Deferred events and orthogonal regions (14.2.3.4.4, 14.5.9.6)
- TypeScript: an event one region defers and another takes is consumed: not kept for the deferring region
- C++: an event one region defers and another takes is consumed: not kept for the deferring region

### Internal transitions and transitions of substates (14.2.3.9.3, 14.2.3.9.4)
- TypeScript: an internal transition of a state and a transition of its substate on the same event: only the substate's fires
- C++: an internal transition of a state and a transition of its substate on the same event: only the substate's fires

### Entering and leaving orthogonal regions (14.2.3.4.5, 14.2.3.4.6)
- TypeScript: orthogonal regions are entered, and left, in region order
- TypeScript: an entry point with several transitions works as a fork
- C++: orthogonal regions are entered, and left, in region order
- C++: an entry point with several transitions works as a fork

### Local transitions to their own state's border (14.2.3.8.1, 14.2.4.9)
- TypeScript: a state's local transition to itself enters its regions again by default, without its own exit and entry
- TypeScript: an entry point's transition to its own state's border enters its regions by default, after the effect
- TypeScript: an entry point's transition to its state's exit point leaves the state at once: entry, effect, exit
- C++: a state's local transition to itself enters its regions again by default, without its own exit and entry
- C++: an entry point's transition to its own state's border enters its regions by default, after the effect
- C++: an entry point's transition to its state's exit point leaves the state at once: entry, effect, exit

### Fork branches (14.2.3.8.4)
- TypeScript: fork: the branches' effects in file order, then the targets in region order
- C++: fork: the branches' effects in file order, then the targets in region order

### Joins (14.2.3.7, 14.2.3.8.4)
- TypeScript: fork, orthogonal regions and join
- C++: fork, orthogonal regions and join

### A state machine run by itself (14.2.3.5)
- TypeScript: a machine run by itself starts at an entry point, and on reaching an exit point stops and reports it
- C++: a machine run by itself starts at an entry point, and on reaching an exit point stops and reports it

### Protocol state machine interpretation (14.4.3.1)
- TypeScript: protocol machines check preconditions, postconditions and invariants, and report an event no transition takes
- C++: protocol machines check preconditions, postconditions and invariants, and report an event no transition takes

### Submachines of the other kind (14.4.3.1)
- TypeScript: a protocol machine with a behavioral submachine runs the submachine's behaviors
- C++: a protocol machine with a behavioral submachine runs the submachine's behaviors

### Unexpected events in a protocol state machine (14.4.3.2.1)
- TypeScript: protocol machines check preconditions, postconditions and invariants, and report an event no transition takes
- TypeScript: protocol machines: an event that no transition names, only deferred, is allowed in every state
- C++: protocol machines check preconditions, postconditions and invariants, and report an event no transition takes
- C++: protocol machines: an event that no transition names, only deferred, is allowed in every state

### False postconditions and state invariants (14.4.3.2.2, 14.5.9.6)
- TypeScript: protocol machines: after a false postcondition, the machine stays in the state it reached and goes on
- C++: protocol machines: after a false postcondition, the machine stays in the state it reached and goes on

### Other triggers in a protocol state machine (14.4.3.2.4)
- TypeScript: protocol machines: deferred events, time events and completion transitions are no violation
- TypeScript: protocol machines: a completion or time event transition's precondition selects it, as a guard, never a violation
- C++: protocol machines: deferred events, time events and completion transitions are no violation
- C++: protocol machines: a completion or time event transition's precondition selects it, as a guard, never a violation
