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

Por defecto se cargan las de `data/ejemplo.json`. Para la partida real, usa **📂 Cargar preguntas** en la pantalla con un JSON guardado en `privado/` (ignorado por git):

```json
[
  { "q": "¿En qué empresa trabaja Hellen?", "options": ["Correcta", "Señuelo 1", "Señuelo 2", "Señuelo 3"], "correct": 0, "about": "Hellen" }
]
```

- `correct`: índice de la respuesta buena (las opciones se barajan solas).
- `about` (opcional): nombre del protagonista; si juega con ese nombre, no puntúa en esa pregunta.

> ⚠️ El repo es público. **Nunca** subas datos de los amigos: solo en `privado/` o `*.privado.json`.

## Firebase (para jugar con móviles reales)

1. https://console.firebase.google.com → **Agregar proyecto** (sin Analytics).
2. **Compilación → Realtime Database → Crear base de datos** → ubicación `europe-west1` → modo bloqueado.
3. Pestaña **Reglas**: pega el contenido de `database.rules.json` → Publicar.
4. **Configuración del proyecto → Tus apps → Web (`</>`)** → registra la app (sin Hosting) → copia el objeto `firebaseConfig`.
5. Pégalo en `js/firebase-config.js` (`export const firebaseConfig = { ... };`).

## Puntuación

Acierto = 500–1000 puntos según rapidez (medida en el propio móvil); fallo = 0. Cada equipo suma la **media** de sus jugadores.
