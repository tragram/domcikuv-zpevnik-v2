
# Základy syntaxe ChordPro
## Akordy
Akord napiš do hranatých závorek přímo před slabiku, na které zazní: `[C]Ahoj [G]světe!`

## Části písně
Sloky, refrény, bridge a taby obal do `{start_of_…}` / `{end_of_…}`:
```chordpro
{start_of_verse}
[C]Ahoj [G]světe!
{end_of_verse}
```

# Domčíkova rozšíření
Pro pohodlí jsem do ChordPro přidal následující funkce:
## Opakování
Dej části označení (zobrazí se) a později ji podle něj zopakuj:
```chordpro
{start_of_chorus: R1}
obsah1
{end_of_chorus}
{start_of_chorus: R2}
obsah2
{end_of_chorus}

{chorus: R1}
{chorus: R2}
```
Označení může obsahovat písmena, číslice, mezery a znaky `+_-/.`. Zkrátka musí odpovídat výrazu `[\w\-_+ .\p{L}]+`.

## Mezihry
Instrumentální části se dají označit a zopakovat jako ostatní části (`{interlude}`) a čtenáři si je mohou skrýt v nastavení akordů.
```chordpro
{start_of_interlude: Riff}
|: [Ami][C][G] :| (4x)
{comment: Pokřikuje se: Hop hop hop}
{end_of_interlude}
```
V mezihře bývají jen akordy, rytmus úhozů (viz níže), taby a komentáře. Text v ní být může, ale pokud se tam opravdu zpívá, hodí se spíš sloka, refrén nebo bridge: kdo má mezihry skryté, text by neviděl. Pokřik může být i komentář v jazyce písně.

## Rytmus úhozů
Jak hrát, ukážeš ve zvláštním bloku. Může stát samostatně, nebo kdekoli ve sloce, refrénu, bridgi či mezihře. Akord platí pro úhoz hned za ním. Takt je nepovinný; když ho zadáš, zkontroluje se, že má každý takt správný počet dob.
```chordpro
{start_of_chorus}
{start_of_strumming 4/4}
|: [C]d du -u du | [G]D dU ux du :| (2x)
{end_of_strumming}
[C]Ahoj [G]světe!
{end_of_chorus}
```
Blok nemá označení a samostatně ho zopakovat nejde: k tomu ho dej do mezihry. Ve variantách částí se počítá jako jeden řádek. Čtenáři si rytmus mohou skrýt v nastavení akordů.

Každá skupina oddělená mezerami je **jedna doba**, rovnoměrně rozdělená mezi své úhozy: `du` = dvě osminy, `udu` = triola, `dudu` = čtyři šestnáctiny.

| Značka | Význam |
| --- | --- |
| `d` / `u` | dolů / nahoru |
| `w` / `m` | dolů / nahoru přes utlumené struny (levá ruka na nich jen leží) |
| `x` | pravá ruka struny zastaví; `dx` / `ux` je jeden úhoz, hned zadušený |
| `D` `U` `W` `M` `X` | totéž s důrazem |
| `-` | pauza: uvnitř skupiny jeden tichý úsek (`-u`); samostatně celá doba, `--` půl, `---` čtvrt |
| `\|` | taktová čára (značky opakování a nový řádek taky začínají nový takt) |

## Varianty částí
Liší se opakovaný refrén jen trochu, třeba posledním řádkem? Nepiš ho celý znovu: těsně před opakování napiš jen rozdíl jako variantu.
```chordpro
{start_of_variant: replace_last_line}
[C]Tohle je [G]konec.
{end_of_variant}
{chorus}
```
Aplikace pak pořád ví, že jde o stejný refrén: čtenáři, kteří nemají opakované části vypsané celé, uvidí jen jeho označení a změněný řádek, a ne celý refrén znovu. Nezapomeň do varianty napsat i akordy.

| Varianta | Účinek |
| --- | --- |
| `replace_last_line` | nahradí poslední řádek |
| `replace_last_n_lines: 2` | nahradí poslední 2 řádky (libovolným počtem řádků) |
| `append_content` | přidá řádky na konec |
| `replace_first_line` | nahradí první řádek |
| `prepend_content` | přidá řádky na začátek |

Na jedno opakování lze použít jen jednu variantu.
