
# Základy syntaxe ChordPro
## Akordy
Akordy piš do hranatých závorek přímo před slabiku textu, na které zazní.

*Příklad:* `[C]Ahoj [G]světe!`

## Prostředí
Části písně obal do {start_of_xyz} {end_of_xyz} a vzniknou z nich sloky, bridge, refrény nebo taby.

*Příklad:*
```chordpro
{start_of_verse}
[C]Ahoj [G]světe!
{end_of_verse}
```

# Domčíkova rozšíření
Pro pohodlí jsem do ChordPro přidal následující funkce:
## Opakování
Můžeš si zapamatovat víc než jeden refrén/sloku/bridge. Označení refrénu (pozor: zobrazí se!) zadáš v direktivě, třeba takto:
```chordpro
{start_of_chorus: R1}
obsah1
{end_of_chorus}
{start_of_chorus: R2}
obsah2
{end_of_chorus}
```
a později je zopakuješ pomocí
```
{chorus: R1}
{chorus: R2}
{chorus: R1}
```
Označení může obsahovat písmena, číslice, mezery a tyto speciální znaky: `+_-/.`. Zkrátka musí odpovídat výrazu `[\w\-_+ .\p{L}]+`.

## Mezihry
Instrumentální části (jen akordy, bez textu) můžeš obalit do sekce mezihry:
```chordpro
{start_of_interlude}
[C][G][Ami][F]
{end_of_interlude}
```
Dají se označit a zopakovat stejně jako ostatní části (např. `{interlude}`). Čtenáři si mohou mezihry skrýt v nastavení akordů a při skrytí akordů zmizí automaticky.

Mezihra smí obsahovat jen akordy, rytmus úhozů, značky opakování (`|: :|` s počtem jako `(4x)`) a komentáře. U čehokoli jiného, třeba textu, se zobrazí varování. Když se přes mezihru něco zpívá nebo pokřikuje, napiš to jako komentář v jazyce písně:
```chordpro
{start_of_interlude}
|: [Ami][C][G] :| (4x)
{comment: Pokřikuje se: Hop hop hop}
{end_of_interlude}
```
Název mezihry (třeba Riff) patří do jejího označení: `{start_of_interlude: Riff}`.

### Rytmus úhozů
Mezihra může ukázat i to, jak hrát. Akord platí pro úhoz hned za ním. Takt v úvodní direktivě je nepovinný:
```chordpro
{start_of_interlude 4/4}
|: [C]d du -u du | [G]D dU ux du :| (2x)
{end_of_interlude}
```
Každá skupina oddělená mezerami je **jedna doba** a její úhozy ji rovnoměrně rozdělí: `du` jsou dvě osminy, `udu` triola, `dudu` čtyři šestnáctiny.

- `d` / `u`: dolů / nahoru
- `w` / `m`: dolů / nahoru přes utlumené struny (levá ruka na nich jen leží)
- `x`: dusítko, pravá ruka struny zastaví. Hned za `d` nebo `u` tento úhoz ukončí: `dx` / `ux` je jeden úhoz, hned zadušený.
- `D` `U` `W` `M` `X`: totéž s důrazem
- `-`: pauza. Uvnitř skupiny je to jeden tichý úsek (`-u` = pauza a pak nahoru na „a“). Samostatně je to pauza na celou dobu; `--` na půl doby, `---` na čtvrt doby.
- `|`: taktová čára (značky opakování a nový řádek taky začínají nový takt)

Když zadáš takt, zkontroluje se, že má každý takt správný počet dob.

## Varianty částí
Často se refrén opakuje jen s drobnou změnou na konci. Aby ho nebylo nutné psát celý znovu, můžeš definovat jeho variantu:
```
{start_of_variant: replace_last_line}
Tohle je konec.
{end_of_variant}
{chorus}
```
Tím se nahradí poslední řádek následující direktivy opakování (v tomto případě `{chorus}`). Pokud je část sbalená, přidá se poznámka, že poslední řádek je jiný. Nezapomeň znovu napsat i akordy.

Nahrazení více řádků najednou je v plánu, ale zatím není hotové.

Další častý případ je, že poslední refrén má řádek navíc. Ten nadefinuješ obdobně pomocí `{start_of_variant: append_content}`.

A konečně, i když méně často, se může stát, že se část liší na začátku. K tomu slouží `{start_of_variant: replace_first_line}` a `{start_of_variant: prepend_content}`. Fungují obdobně jako jejich protějšky pro konec.

Několik variant najednou použít nejde – v tom případě se prostě budeš muset opakovat. ;)
