# JUP — Movement Studio

Procedurální 3D sandbox pro testování humanoidní lokomoce, animací, izometrické kamery a jednoduchého továrního/build režimu. Aplikace běží jako statický web bez serveru a umí exportovat připravenou strukturu Unity balíčku do ZIP.

**Živá verze:** https://akcizur.github.io/jup/

## Technologie

- React 19 + TypeScript
- Three.js pro 3D scénu a procedurální humanoidní rig
- Vite 8 + Tailwind CSS 4
- Bun 1.4.3 pro instalaci a spouštění vývojových skriptů
- JSZip pro generování Unity balíčku v prohlížeči

## Lokální spuštění

Požadavky: Bun 1.4.3 nebo novější kompatibilní s verzí bun.lock.

```bash
bun install --frozen-lockfile
bun run dev
```

Vite vypíše lokální adresu vývojového serveru (výchozí port 3000).

## Kontroly a build

```bash
bun run lint
bun run test
bun run build
bun run preview
```

- lint spouští TypeScript kontrolu bez generování souborů.
- test spouští automatické testy simulační logiky, vstupních zařízení, izometrické mřížky, kamery a Unity exportu.
- build vytváří statickou aplikaci ve složce dist/.
- preview lokálně servíruje vytvořený produkční build.

## Ovládání

| Akce | Ovládání |
| --- | --- |
| Pohyb | WASD nebo šipky |
| Běh | Shift |
| Skok | Space |
| Podřep | C |
| Interakce | E |
| Útok | F |
| Kryt | Q |
| Pauza | P nebo Esc |
| Otočení izometrické kamery | Z / X |
| Zoom | kolečko myši |
| Reset postavy | R |

K dispozici je také gamepad a dotykové ovládání. Vstupní zařízení se detekuje automaticky.

## Režimy a export

- **Hra:** pohyb, skoky, interakce se stanovišti, soubojový trénink a interiéry.
- **Stavba:** izometrický editor továrního půdorysu s mřížkou, objekty a dopravníky.
- **Animator / Animace:** náhled stavů a katalogu procedurálních animačních klipů.
- **Nastavení:** parametry pohybu, projekce kamery, Slerp přechodu a motion blur.
- **Balíček:** export ZIP obsahující Unity runtime/editor skripty, metadata, ukázkový Animator Controller a testy.

Exportovaný ZIP je generovaný zdrojový balíček; jeho import a běh je nutné ověřit v cílové verzi Unity projektu.

## Struktura

```text
src/
  components/  React panely, HUD a dotykové ovládání
  core/        simulace pohybu, vstupy, kamera, katalog, mřížka a Unity export
  scene/       Three.js scéna, rig, animátor, prostředí, částice a audio
  App.tsx      aplikační stav a rozhraní
  index.css    globální vzhled
public/        statické soubory
.github/
  workflows/   automatický build a deploy GitHub Pages
```

## Automatické nasazení

Každý push do main spouští GitHub Actions:

1. instalace z uzamčeného bun.lock,
2. TypeScript kontrola,
3. automatické core testy,
4. Vite produkční build,
5. publikace dist/ na GitHub Pages.

Deploy proběhne pouze po úspěšných kontrolách a buildu.