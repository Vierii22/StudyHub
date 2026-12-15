# Style lock — StudyHub

Established: 2026-09-22. Source: user-specified — la paleta "Piedra & naranja quemado" fue elegida por Lautaro de un set de 9 opciones y está documentada en `DESIGN.md`. **`DESIGN.md` manda sobre este archivo.** Este archivo solo fija los tokens y los contrastes ya verificados.

## Palette
- Background: `#E6DFD3` (piedra — fondo de página)
- Surface: `#FCFAF4` (papel — tarjetas) · variante `#F5F1E9` · apagada/terminada `#EDE7DD`
- Primary: `#3A332B` (marrón cálido — botones de acción, tarjeta héroe, títulos). **Nunca negro frío.** Escalón del relieve: `#1f1b15`
- Accent: `#D9551F` (naranja quemado — SOLO chispas chicas: un punto, un ícono, un chip, un subrayado)
- Accent para texto sobre claro: `#96360F` · fondo tintado `#FBEDE4`
- Text primary: `#322A21` — contraste vs background: **10.65** (WCAG AA pass)
- Text muted: `#6b5f50` · terciario `#8a7f6d`
- Button label color: `#F1EAD9` (crema) sobre Primary — contraste vs Primary: **10.37** (AA pass)
- Border: `#E0D8CA` (hairline decorativo)
- Estado hecho/aprobado: verde `#3D6236` sobre `#E7EDE4` — **5.88** (AA pass)
- Colores de materia (paleta cálida acotada, **sin violeta**): `#D9551F` · `#8a7a3f` · `#3A332B` · `#C98A3C` · `#E06A4A` · `#A8AF6A` · `#6B5E4A`
- Dark mode: **runtime toggle** (agregado 2026-09-22, aprobado por Lautaro al pedir el prototipo). Paleta compañera CALIDA, verificada aparte con `check_contrast.py --matrix`: bg `#1A1611` · surface `#241F19` · panel `#2E271F` · texto `#F1EAD9` (15.01) · apagado `#A99C87` (6.68) · naranja `#E86B33` (5.64, en oscuro SI sirve para texto) · verde `#8FBF84`. El oscuro sigue siendo marron calido, nunca negro frio. El panel del inicio usa su propio par `--panel-bg`/`--panel-fg` para no volverse crema y encandilar de noche. (Hay pantallas oscuras puntuales — ver `Reloj`/`InicioParcial` en el lienzo — que usan marrón oscuro cálido `#241F1A`/`#2B2620` con texto `#F1EAD9`, nunca gris azulado.)

## Color contract

Verificado con `scripts/check_contrast.py --matrix` el 2026-09-22.

- **Text-safe (≥4.5):** text/surface (13.51) · surface/primary (11.92) · text/on-primary (11.76) · text/bg (10.65) · primary/on-primary (10.37) · text/border (9.97) · bg/primary (9.39) · primary/border (8.79) · orgdeep/surface (7.11) · orgdeep/bg (5.60) · orgdeep/orgbg (6.48) · green/greenbg (5.88) · bg/green (5.29)
- **UI-safe (≥3.0 y <4.5):** surface/accent (3.82) · text/accent (3.54) · accent/on-primary (3.32) · primary/accent (3.12) · bg/accent (3.01)
- **Decorative (<3.0):** accent/border (2.82) · surface/border (1.36) · bg/surface (1.27) · los pares de tonos claros entre sí.

**Regla que sale de esto:** `#D9551F` **nunca lleva texto chico encima ni se usa como texto sobre fondo claro** — para eso está `#96360F`. El naranja pleno sí puede ser: fondo de un botón con texto crema grande, un punto, un ícono, una barra de progreso, un chip.

## Typography
- Display y body: **Outfit** (400/500/600/700/800/900). Títulos muy bold, letter-spacing apretado (`-.02em` a `-.04em`), casi editorial. Los títulos grandes son bienvenidos.
- Datos, etiquetas, horas, fechas, contadores, números índice: **JetBrains Mono**, en MAYÚSCULA, chico (8.5–11 px), con tracking (`.08em`–`.14em`).
- **Prohibido: serif itálica.**

## Shape & relief
- Radios: 12 / 16 / 22 px (`--r`, `--r-lg`, `--r-xl`). Tiles del bento: 20–24. Píldoras de nav: 30+.
- **Relieve táctil:** `box-shadow: 0 3px 0 <color más oscuro>` (escalón duro, sin blur). Se hunde al apretar (`translateY(3px)` + sombra a 0).
- Botón de acción: fondo `#3A332B`, texto crema, **ícono naranja**, escalón `#1f1b15`.

## Motion
- Curvas: `cubic-bezier(.2,.85,.25,1)` para entradas, `cubic-bezier(.2,.8,.2,1)` para respuesta al toque.
- Duraciones: `.15s` rápido · `.28s` normal · `.45s` lento. **Nada arriba de 300 ms en UI** (regla de la skill de Emil).
- Nunca `transition: all`. Siempre `transform` y `opacity`.
- **Toda animación respeta `prefers-reduced-motion`.**

## La fórmula (lo más importante)
Base piedra + **bastante marrón oscuro para contraste** (títulos bold, botones oscuros, UNA tarjeta oscura por pantalla) + naranja **solo en chispas chiquitas repartidas**. El calor viene del **contraste**, no de colores apagados ni de bloques que gritan.

## Anti-slop: lo que Lautaro rechaza explícitamente
Violeta o cualquier color tipo SaaS genérico · gradientes exagerados · glassmorphism · imágenes futuristas o 3D · **negro frío** (el oscuro siempre es marrón cálido) · bloques que gritan o uno que domina todo · botones planos · todo apretado sin aire · serif itálica · **sidebar a la izquierda**.

## Mascota
Hubby es una **imagen PNG** en `studyhub-app/public/assets/hubby/`. **Nunca se dibuja por código** — en los mockups los SVG son placeholders para mostrar el movimiento.
