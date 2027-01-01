
# Basic ChordPro Syntax
## Chords
Put a chord in square brackets right before the syllable it is played on: `[C]Hello [G]world!`

## Sections
Wrap verses, choruses, bridges and tabs in `{start_of_…}` / `{end_of_…}`:
```chordpro
{start_of_verse}
[C]Hello [G]world!
{end_of_verse}
```

# Domčík's Extensions
For convenience, I have added the following features to ChordPro:
## Recalls
Give a section a label (it is displayed) and recall it later by that label:
```chordpro
{start_of_chorus: R1}
content1
{end_of_chorus}
{start_of_chorus: R2}
content2
{end_of_chorus}

{chorus: R1}
{chorus: R2}
```
Labels may contain letters, numbers, spaces and `+_-/.`. In short, they must match `[\w\-_+ .\p{L}]+`.

## Interludes
Instrumental parts can be labelled and recalled like other sections (`{interlude}`), and readers can hide them in the chord settings.
```chordpro
{start_of_interlude: Riff}
|: [Am][C][G] :| (4x)
{comment: Shouting over: Hop hop hop}
{end_of_interlude}
```
An interlude usually contains only chords, strumming (see below), tabs and comments. Lyrics are allowed too, but if something is really sung there, a verse, chorus or bridge fits better: readers who hide interludes would not see it. A shout can also be a comment, in the song's language.

## Strumming patterns
Show how to strum in a block of its own. It can stand alone, or anywhere inside a verse, chorus, bridge or interlude. A chord applies to the stroke right after it. The time signature is optional; if given, every measure is checked to have the right number of beats.
```chordpro
{start_of_chorus}
{start_of_strumming 4/4}
|: [C]d du -u du | [G]D dU ux du :| (2x)
{end_of_strumming}
[C]Hello [G]world!
{end_of_chorus}
```
The block has no label and cannot be recalled by itself: put it in an interlude for that. In part variants, it counts as one line. Readers can hide strumming in the chord settings.

Each space-separated group is **one beat**, split evenly between its strokes: `du` = two eighths, `udu` = triplet, `dudu` = four sixteenths.

| Symbol | Meaning |
| --- | --- |
| `d` / `u` | down / up |
| `w` / `m` | down / up over muted strings (the fretting hand only rests on them) |
| `x` | the strumming hand stops the strings; `dx` / `ux` is one stroke, stopped right away |
| `D` `U` `W` `M` `X` | the same, accented |
| `-` | rest: one silent slot inside a group (`-u`); on its own a whole beat, `--` half, `---` a quarter |
| `\|` | bar line (repeat signs and a new line also start a new measure) |

## Part variants
Is a repeated chorus slightly different, e.g. in its last line? Don't copy it out: write only the difference as a variant right before the recall.
```chordpro
{start_of_variant: replace_last_line}
[C]This is the [G]end.
{end_of_variant}
{chorus}
```
The app then still knows it is the same chorus: readers who collapse repeated parts see just its label and the changed line, instead of the whole chorus written out again. Remember to include the chords in the variant.

| Variant | Effect |
| --- | --- |
| `replace_last_line` | replaces the last line |
| `replace_last_n_lines: 2` | replaces the last 2 lines (with any number of lines) |
| `append_content` | adds lines at the end |
| `replace_first_line` | replaces the first line |
| `prepend_content` | adds lines at the start |

Only one variant can apply to a recall.
