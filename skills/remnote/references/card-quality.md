# RemNote Card Quality Gates

Use these gates when generating or reviewing active-recall cards for RemNote. Source fidelity and gradability come
before prettier structure or card-type variety.

## Table of Contents

1. [Core principles](#core-principles)
2. [18-point quality rubric](#18-point-quality-rubric)
3. [Official references](#official-references)

## Core principles

### 1. Understand first, then write the card

- Do not guess when the material is ambiguous, conflicting, or missing a premise; demote it to a reference note or a
  to-verify item.
- A faithful, atomic paraphrase can itself be a good card; not every card must add information beyond the source.
- Separate explicit statements, strict implications, and external additions. By default, make cards only for the first
  two layers.
- External additions require explicit user permission, must be verifiable, and must be labeled per card.

### 2. One direction, one retrieval target

Write an internal target for each candidate card: `object | relation | condition | direction`.

- Each actual review direction tests exactly one independently gradable target.
- Split the card when there are several independent clauses, several one-to-one gradable parts, or a "list and
  explain" prompt.
- Evaluate the two directions of a bidirectional card separately; a clear forward direction does not imply a clear
  reverse one.
- `::` creates two directions by default. Use it only when the definition uniquely identifies the name and reverse
  retrieval is useful.

### 3. Specific stem

- The stem must remain unambiguous without neighboring prose: object, relation, conditions, and expected answer type.
- A stable ancestor topic may provide context, but avoid references like "above", "it", or "this method".
- Do not hide answer cues in unnatural wording, grammar patterns, or fixed phrasing.
- `/hint` only removes ambiguity in the prompt; it must not leak answer synonyms, first letters, character counts, or
  RemNote-only cues.

### 4. Minimal sufficient, gradable answer

- Default to one phrase or one sentence; keep the conditions and qualifiers needed to judge correctness.
- Remove filler, but keep meaningful qualifiers such as "mostly", "under condition X", or "may".
- If the answer has several independently right/wrong parts, split it into separate targets.
- For explanation/application cards use "conclusion + shortest reason or rule" rather than conclusion only.

### 5. De-duplicate across card types

- De-duplicate against the current batch and against existing knowledge-base cards (`remnote-cli search` or
  `remnote_search` before writing).
- If a Concept, Descriptor, Basic, and Cloze card test the same object/relation/condition/direction, keep only the
  clearest one.
- Affirmative, negative, and complementary phrasings of the same proposition are usually still duplicates ("for which
  cases does it work?" vs "for which does it not?"); keep both only when both boundaries need independent retrieval
  and one clear card cannot cover them.
- Keep a second card only when the target differs, e.g. definition recall vs situational application; you must be able
  to state each card's unique value.

### 6. Test understanding and application in moderation

Cover prerequisites and necessary definitions first, then add a few high-value targets for core mechanisms:

- why/how: why it holds, how it works;
- comparison/boundary: difference from confusable concepts, applicability limits;
- apply/predict: apply a rule or predict an outcome in a small scenario.

Scenario cards must give enough conditions without naming the rule; answers must come only from explicit statements or
strict implications in the material. Do not invent cases, causes, or external facts to look "higher-order".

### 7. Control lists and difficulty

- Use Set only when the whole collection must be recalled; use List only when order itself must be remembered.
- For long collections, group by relation first, or test links, choice points, and hard transitions between items.
- For systematic multi-dimensional comparisons (several concepts x several dimensions), do not make one card per cell:
  in MCP direct-write mode create an Advanced Table for the overview layer and keep cards only for distinguishing or
  easily confused cells; in paste mode use ordinary Descriptors.
- For cards that are too hard, fix in order: add prerequisites, rewrite the stem, split, add a non-leaking hint, add a
  mnemonic; disable if still low-value.
- Cards that seem easy only because fixed phrasing gives away the answer must be rewritten.

### 8. Budget by value

There is no universal card count. Start from learning goals, review time, and card complexity.

With no user-specified budget: keep roughly one definition/recognition target per core concept, then add 0-2 high-value
mechanism, boundary, comparison, or application targets. When over budget, prioritize:

1. directness to the learning goal;
2. prerequisite value for later understanding;
3. frequency of use or cost of error;
4. discriminative power between confusable items.

Demote the rest to reference notes or candidate cards; do not stuff several targets back into one compound card.

### 9. Iterate on review feedback

AI-generated cards are drafts. After the first reviews, these are failure signals: repeated forgetting, slow answers,
hesitation while grading, confusion with other cards, guessing from sentence patterns.

In order, consider deleting or disabling, rewriting or splitting, adding contrasts, adding understanding or mnemonics.
RemNote marks a card as a leech by default after it is forgotten again after the 4th relearn; the threshold is
configurable. Do not replace card repair with mechanical repetition.

### 10. Naming and metadata

Concept names anchor references, search, Portal reuse, and the knowledge graph; bad names cascade across the network.

- **Use only a stable, unique technical term as the primary name** — no math symbols, English names, abbreviations,
  versions, or context notes in the name. Put symbols in the definition, a `~Common notation ;-` descriptor, or a
  formula descriptor (wrong: `Hypothesis function $h_\theta$ ::`; right: `Hypothesis function ::` plus
  `~Common notation ;- $h_\theta$`).
- **Keep one Concept Rem per concept**; do not create name variants for symbols or translations. Check for synonymous
  Concepts before renaming.
- **Add the standard English term as an alias** (`--aliases` on `create`, or `remnote_update_note.addAliases`); a
  common English abbreviation can be a second alias. If no standard English term exists, mark it for confirmation
  rather than inventing one. Plain questions, section titles, and descriptors do not get aliases.
- **Never put math/LaTeX in aliases** — RemNote aliases do not reliably render native formulas; LaTeX degrades to
  plain text.
- **Use LaTeX for math**, not Unicode superscript spoofing; verify formulas remain native math tokens after import.
- **Use tags for cross-section retrieval dimensions** (subject/task, algorithm family, knowledge type, error-prone
  status); 1-3 per core Concept, no copying parent/child hierarchy, no padding. In MCP writes use exact `tagRemIds`
  and built-in powerup Rem IDs from `remnote-cli status` / `remnote_status.powerupRemIds`.

In paste mode aliases and tags cannot be written as text; list them as post-import actions. In MCP direct-write mode,
write and verify them (read back with `remnote-cli read` / `remnote_read_note`).

## 18-point quality rubric

Score each dimension from 0 to 2:

| Dimension | 2 | 1 | 0 |
|---|---|---|---|
| Source fidelity | Facts and qualifiers are all grounded | Slight wording risk | Unsupported, distorted, or unlabeled external addition |
| Atomicity | One direction, one target | Minor split possible | Several independent gradable points |
| Stem specificity | Unique and clear out of context | Needs a small added condition | Vague reference, scope, or answer type |
| Answer gradability | Minimal, sufficient, objective | A bit long or vague | Correctness cannot be judged reliably |
| Card type & direction | Fully matches real retrieval | Some optimization possible | Ambiguous direction or unsuitable type |
| Non-duplication | Unique target | Slight overlap with another card | Tests the same target as another card |
| Understanding/application | Valuable, or reasonably not needed | Moderate value | Fake higher-order or unsupported application |
| Difficulty & hints | Prerequisites, difficulty, hints fit | Minor adjustment needed | Hint leaks the answer or difficulty is skewed |
| Memory value & budget | High yield, within budget | Low priority | Low value or padding |

Hard gates: if any of source fidelity, atomicity, stem specificity, answer gradability, or non-duplication is 0, do not
publish the card. Missing evidence, unlabeled external addition, a hint that leaks the answer, or several independent
gradable points in one direction are immediate failures.

Target 15/18 or higher per card with all hard gates passing; aim for a 16/18 batch average. 14 or below: delete or
rewrite; 15-16: revise and re-check; 17-18: ready to publish.

## Validating candidate text

Before pasting or writing flashcard markdown, run the bundled validator:

```bash
# Paste-mode text (default)
python3 skills/remnote/scripts/check_remnote_text.py /tmp/cards.md

# MCP direct-write markdown (allows [[id:<remId>]] and /extra + /hint child lines)
python3 skills/remnote/scripts/check_remnote_text.py /tmp/cards.md --mcp

# Machine-readable counts and issues; --strict also fails on warnings
python3 skills/remnote/scripts/check_remnote_text.py /tmp/cards.md --json --strict
```

Fix every ERROR (and review WARNINGs) before writing. Keep `--strict` in automated pipelines.

## Official references

- [Writing Atomic Flashcards](https://help.remnote.com/en/articles/8709623-writing-atomic-flashcards)
- [Creating Flashcards](https://help.remnote.com/en/articles/6025481-creating-flashcards)
- [Structuring Knowledge with the Concept/Descriptor Framework](https://help.remnote.com/en/articles/6026154-structuring-knowledge-with-the-concept-descriptor-framework)
- [Mastering Flashcards with Effective Hints](https://help.remnote.com/en/articles/9626898-mastering-flashcards-with-effective-hints)
- [Multi-Line (List & Set) Flashcards](https://help.remnote.com/en/articles/9216774-multi-line-list-set-flashcards)
- [How Many Flashcards Should I Make?](https://help.remnote.com/en/articles/9745718-how-many-flashcards-should-i-make)
- [Dealing with Leech Cards](https://help.remnote.com/en/articles/7183408-dealing-with-leech-cards)
- [Generating Flashcards with AI](https://help.remnote.com/en/articles/10102901-generating-flashcards-with-ai)
- [Using Multiple-Choice Flashcards Effectively](https://help.remnote.com/en/articles/8191873-using-multiple-choice-flashcards-effectively)
