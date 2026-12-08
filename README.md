# La Cuadrilla

Juego de concurso para la comida de Navidad: el portátil (→ proyector) es el plató y los móviles son los mandos.

## Probar en local (sin Firebase)

```bash
npm install
npm run dev
```

- Pantalla: http://localhost:5173/screen.html?net=local
- Móviles simulados: abre en **otras pestañas del mismo navegador** la URL que sale bajo el QR.
- Test automático (1 pantalla + 3 móviles): `npm test` → capturas en `test-results/shots/`.
- Atajo en la pantalla: **Espacio** = saltar espera / continuar.

## Preguntas

- **Banco genérico:** `data/preguntas.json` (Navidad, `dif` 1-3). Cada partida elige el nº del selector **❓ Nº**: dificultad creciente, ~1 de cada 4 personal y sin repetir entre partidas.
- **Personales por grupo:** `data/grupos/<grupo>.json`, listados en `data/grupos/index.json`. Se elige el grupo en el lobby (**👥**) o "sin personales". Para jugar con otra gente: añade otro fichero + su línea en `index.json`, o carga uno local con **📂** (no hace falta subirlo).

```json
{ "preguntas": [
  { "about": "Oscar", "q": "¿Cómo se llamaba la perra de Óscar?", "options": ["Correcta", "Señuelo 1", "Señuelo 2", "Señuelo 3"], "correct": 0 }
], "frases": ["Cuñado bailando sevillanas"] }
```

- `correct`: índice de la buena (las opciones se barajan solas). `about`: nombre(s) del protagonista; solo marca la pregunta como personal (el protagonista también juega).
- `frases` (opcional): frases de dibujo del grupo (3 palabras que cuenten).
- `privado/` sigue ignorado por git para lo que no se quiera publicar.

## Firebase (para jugar con móviles reales)

1. https://console.firebase.google.com → **Agregar proyecto** (sin Analytics).
2. **Compilación → Realtime Database → Crear base de datos** → ubicación `europe-west1` → modo bloqueado.
3. Pestaña **Reglas**: pega el contenido de `database.rules.json` → Publicar.
4. **Configuración del proyecto → Tus apps → Web (`</>`)** → registra la app (sin Hosting) → copia el objeto `firebaseConfig`.
5. Pégalo en `js/firebase-config.js` (`export const firebaseConfig = { ... };`).

## Puntuación

Acierto = 500–1000 puntos según rapidez (medida en el propio móvil); fallo = 0. Cada equipo suma la **media** de sus jugadores.
