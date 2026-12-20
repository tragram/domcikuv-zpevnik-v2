
# Basic ChordPro Syntax
## Chords
Place chords inside square brackets directly before the lyric syllable.

*Example:* `[C]Hello [G]world!`

## Environments
Wrap parts in {start_of_xyz} {end_of_xyz} to create verses, bridges, chorus or tabs.

*Example:*
```chordpro
{start_of_verse}
[C]Hello [G]world!
{end_of_verse}
```

# Domčík's Extensions
For convenience, I have added the following features to ChordPro:
## Recalls
You have the possibility to keep in memory more than one chorus/verse/bridge. You can define the label of the chorus (note: it will be displayed!) in the directive by e.g.
```chordpro
{start_of_chorus: R1}
content1
{end_of_chorus}
{start_of_chorus: R2}
content2
{end_of_chorus}
```
and then later recall them by
```
{chorus: R1}
{chorus: R2}
{chorus: R1}
```
The labels may contain letters, numbers, spaces and the following special characters: `+_-/.`. In short, they must match `[\w\-_+ .\p{L}]+`.

## Interludes
Instrumental parts (chords only, no lyrics) can be wrapped in an interlude section:
```chordpro
{start_of_interlude}
[C][G][Ami][F]
{end_of_interlude}
```
They can be labelled and recalled just like the other sections (e.g. `{interlude}`). Viewers can hide interludes in the chord settings, and they disappear automatically when chords are hidden.

An interlude may contain only chords, strumming patterns, repeat signs (`|: :|` with a count such as `(4x)`) and comments. Anything else, lyrics included, gets a warning. If something is sung or shouted over an interlude, write it as a comment, in the song's language:
```chordpro
{start_of_interlude}
|: [Am][C][G] :| (4x)
{comment: Shouting over: Hop hop hop}
{end_of_interlude}
```
A name for the interlude (such as Riff) belongs in its label: `{start_of_interlude: Riff}`.

### Strumming patterns
An interlude can also show how to strum. A chord applies to the stroke right after it. The time signature in the start directive is optional:
```chordpro
{start_of_interlude 4/4}
|: [C]d du -u du | [G]D dU ux du :| (2x)
{end_of_interlude}
```
Each group separated by spaces is **one beat**, and its strokes split the beat evenly: `du` is two eighths, `udu` a triplet, `dudu` four sixteenths.

- `d` / `u`: down / up
- `w` / `m`: down / up over muted strings (the fretting hand only rests on them)
- `x`: mute, the strumming hand stops the strings. Right after `d` or `u` it ends that stroke instead: `dx` / `ux` is one stroke, stopped right away.
- `D` `U` `W` `M` `X`: the same, accented
- `-`: rest. Inside a group it is one silent slot (`-u` = rest, then up on the "and"). On its own it is a rest of a whole beat; `--` is half a beat, `---` a quarter of a beat.
- `|`: bar line (repeat signs and a new line also start a new measure)

If you give a time signature, every measure is checked to have the right number of beats.

## Part variants
It is very common that a chorus is repeated with only a minor modification at the end. To avoid these repetitions, you can define a variant of the chorus as follows:
```
{start_of_variant: replace_last_line}
This is the end.
{end_of_variant}
{chorus}
```
This will replace the last line of the recall directive that follows (`{chorus}` in this case). If the part is collapsed, it will add a note that the last line is different. Make sure to repeat the chords again.

Generalization to more lines being replaced is planned but not implemented yet.

Another common occurrence is that the final chorus has an additional line. This can be defined analogously by using `{start_of_variant: append_content}`.

Lastly, though less common, it might happen that a part has a variation at the start. For that, you have `{start_of_variant: replace_first_line}` and `{start_of_variant: prepend_content}`. These work analogously to their "end" counterparts.

Applying multiple variants at the same time is not possible - you'll just have to repeat yourself. ;)
