import { parseNote, pitchClass, spellWithin, writeNote } from "./chords";

type Accidental = "" | "#" | "b";

interface Clonable<T> {
    clone(): T;
}

const SEMITONES_IN_OCTAVE = 12

export class Note implements Clonable<Note> {
    static readonly sharpDictionary = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    static readonly flatDictionary = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
    static readonly sharpDictionaryCZ = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H"];
    static readonly flatDictionaryCZ = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "B", "H"];
    private value: number; // Internal representation: semitone offset (0–11)

    constructor(letter: string, accidental: Accidental = "", czech: boolean = true) {
        const fifths = parseNote(letter + accidental, czech ? "czech" : "english");
        if (fifths === undefined) {
            throw new Error(`Invalid note: ${letter}${accidental}`);
        }

        this.value = pitchClass(fifths);
    }

    static normalizedValue(value: number, steps: number = SEMITONES_IN_OCTAVE): number {
        if (!Number.isInteger(value) || !Number.isInteger(steps)) {
            throw new Error('Note value must be an integer');
        }

        return (value + steps) % SEMITONES_IN_OCTAVE;
    }

    static fromValue(value: number): Note {
        if (!Number.isInteger(value)) {
            throw new Error('Note value must be an integer');
        }
        const note = new Note("C", "");
        Object.defineProperty(note, 'value', {
            value: Note.normalizedValue(value),
            writable: false
        });
        return note;
    }

    // Parse a note string (e.g., "C#", "Db", "A") into a Note instance
    static parse(noteString: string, czech: boolean = true): Note | undefined {
        // Match the note string with a regex
        const regex = czech ? /^([A-Ha-h])([#b]?)$/ : /^([A-Ga-g])([#b]?)$/;
        const match = regex.exec(noteString);
        if (!match) {
            return undefined;
        }

        const letter = match[1].toUpperCase(); // Normalize to uppercase
        const accidental = (match[2] || "") as Accidental;
        return new Note(letter, accidental, czech);
    }

    // Converts internal value to a string representation using the specified dictionary
    private static getNoteFromValue(value: number, dictionary: string[]): string {
        const noteIndex = (value % 12 + 12) % 12; // Ensure proper wrapping
        return dictionary[noteIndex];
    }

    // Transpose the note up or down by a given number of semitones
    transpose(semitones: number): void {
        this.value = Note.normalizedValue(this.value, semitones); // Wrap around within 0–11
    }

    transposed(semitones: number): Note {
        return Note.fromValue(Note.normalizedValue(this.value, semitones));
    }

    clone(): Note {
        return Note.fromValue(this.value);
    }

    // Convert the note to a string representation
    toString(preference: "sharp" | "flat" = "sharp", czech: boolean = true): string {
        let dictionary;
        if (czech) {
            dictionary = preference === "sharp" ? Note.sharpDictionaryCZ : Note.flatDictionaryCZ;
        } else {
            dictionary = preference === "sharp" ? Note.sharpDictionary : Note.flatDictionary;
        }
        return Note.getNoteFromValue(this.value, dictionary);
    }

    // Get the semitone value (useful for debugging or other calculations)
    getSemitoneValue(): number {
        return this.value;
    }

    semitonesBetween(higher: Note) {
        return Note.normalizedValue(higher.getSemitoneValue() - this.value);
    }
}

export enum KeyMode {
    Major,
    Minor,
}

export class Key implements Clonable<Key> {
    /**
     * The tonic with its spelling, on the circle of fifths (see chords.ts).
     * Spellings nobody uses for a key are corrected: A# major is always B (Bb).
     */
    readonly tonic: number;

    constructor(
        readonly note: Note,
        readonly mode: KeyMode = KeyMode.Major,
        tonic: number = note.getSemitoneValue() * 7,
    ) {
        const major = mode === KeyMode.Major;
        // Gb to C# major or Ebm to D#m stay; the others become Ab to C# or Ebm to G#m.
        const usable = major ? tonic >= -6 && tonic <= 7 : tonic >= -3 && tonic <= 9;
        this.tonic = usable ? tonic : spellWithin(tonic, major ? -4 : -3, major ? 7 : 8);
    }

    clone(): Key {
        return new Key(this.note.clone(), this.mode, this.tonic);
    }
    public static parse(text: string | null, czech: boolean = true): Key | undefined {
        if (!text) {
            return undefined;
        }

        // Both the English "m" and the Czech "mi" mean minor.
        const [, name, minor] = /^(.*?)(mi?)?$/.exec(text.trim()) ?? [];
        const tonic = name ? parseNote(name, czech ? "czech" : "english") : undefined;
        if (tonic === undefined) {
            return undefined;
        }
        return new Key(Note.fromValue(pitchClass(tonic)), minor ? KeyMode.Minor : KeyMode.Major, tonic);
    }

    public toString(): string {
        return writeNote(this.tonic) + (this.mode == KeyMode.Major ? "" : "m");
    }

    public equals(key: Key): boolean {
        // C# and Db are the same key
        return this.mode === key.mode && pitchClass(this.tonic) === pitchClass(key.tonic);
    }

    /** Position of the major key with the same key signature (Am: C). */
    public get signature(): number {
        return this.mode === KeyMode.Major ? this.tonic : this.tonic - 3;
    }

    public transposed(semitones: number): Key {
        return semitones % SEMITONES_IN_OCTAVE === 0
            ? this
            : new Key(this.note.transposed(semitones), this.mode);
    }
}

export class SongRange {
    min: Note | undefined;
    max: Note | undefined;
    semitones: number | undefined;

    constructor(songRangeStr: string) {
        const rangeRegex = new RegExp("([A-Ha-h][#b]{0,2})([1-9])(?:/([A-Ha-h][#b]{0,2})([1-9]))?-([A-Ha-h][#b]{0,2})([1-9])(?:/([A-Ha-h][#b]{0,2})([1-9]))?");
        const regexMatch = songRangeStr.replace(/\s+/g, '').match(rangeRegex);
        if (!regexMatch) {
            console.error("Error while parsing song: Invalid song range:", songRangeStr);
            return;
        }
        const [_match, lowerTone, lowerToneOctave, _lowerToneVoice2, _lowerToneVoice2Octave, higherTone, higherToneOctave, _higherToneVoice2, _higherToneVoice2Octave] = regexMatch;
        this.min = Note.parse(lowerTone);
        this.max = Note.parse(higherTone);
        if (this.min && this.max) {
            this.semitones = this.min.semitonesBetween(this.max) + 12 * (parseInt(higherToneOctave) - parseInt(lowerToneOctave))
        } else {
            this.semitones = undefined;
        }
    }
    
    private static create(
        min: Note | undefined,
        max: Note | undefined,
        semitones: number | undefined,
    ): SongRange {
        const instance: SongRange = Object.create(SongRange.prototype);
        Object.defineProperties(instance, {
            min: { value: min, writable: false },
            max: { value: max, writable: false },
            semitones: { value: semitones, writable: false }
        });
        return instance;
    }

    clone(): SongRange {
        return SongRange.create(this.min?.clone(), this.max?.clone(), this.semitones);
    }

    transposed(semitones: number): SongRange {
        if (semitones == 0) {
            return this;
        }
        return SongRange.create(
            this.min?.transposed(semitones),
            this.max?.transposed(semitones),
            this.semitones,
        );
    }

    toString(transposeSemitones: number = 0, prettyPrint: boolean = false): string {
        if (!(this.min && this.max && this.semitones)) {
            return "";
        }
        const transposedRange = this.transposed(transposeSemitones);
        const octaves = Math.floor(this.semitones / SEMITONES_IN_OCTAVE) + 1;
        const lowerNote = transposedRange.min?.toString().toLowerCase();
        const higherNote = transposedRange.max?.toString().toLowerCase();
        return `${lowerNote}1${prettyPrint ? " - " : "-"}${higherNote}${octaves}`;
    }
}

/** Transposes a range such as "c1-g2"; undefined if it isn't one (yet). */
export function transposeRange(text: string, steps: number): string | undefined {
    const range = new SongRange(text);
    return range.min && range.max ? range.toString(steps) : undefined;
}

/** Transposes the notes in a free text such as "c# d e"; the rest stays. */
export function transposeMelody(text: string, steps: number): string {
    return text.replace(/(^|[\s,]+)([a-hA-H][#b]?)([0-9]*)(?=[\s,]|$)/g,
        (match, prefix: string, spelling: string, octave: string) => {
            const name = Note.parse(spelling)?.transposed(steps).toString();
            if (!name) return match;
            return prefix + (spelling[0] === spelling[0].toLowerCase() ? name.toLowerCase() : name) + octave;
        });
}
