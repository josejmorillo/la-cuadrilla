// Comentarios irónicos del presentador. {n} = nombre, {ms} = tiempo, {team} = equipo.
import { fmtMs } from './common.js';
import { voiced } from './voice.js';

const T = {
  fastest: [
    '{n} ha contestado en {ms}. Ni había terminado de leer. [suspicious] Sospechoso.',
    '[excited] ¡{n} en {ms}! Más rápido que el cuñado cuando llega la cuenta… [laughs] huyendo.',
    '{n} en {ms}. [whispers] Que alguien le revise el móvil, por si acaso.',
    '{n}, {ms}. [amazed] Ese dedo no es humano.',
    '{n} lo sabía antes de que existiera la pregunta.',
  ],
  slowestOk: [
    '{n} ha acertado… [sarcastic] justo a tiempo para las uvas del año que viene.',
    '{n} lo ha pensado tanto que le ha crecido barba. [sighs] Pero ha acertado.',
    '{n}: lento pero seguro. [sarcastic] Como el wifi del pueblo.',
    '{n} ha acertado en {ms}. Lo importante es llegar.',
  ],
  fastWrong: [
    '{n} se ha equivocado más rápido que nadie. [sarcastic] Eso también es un talento.',
    '{n} ha fallado con una seguridad que da envidia.',
    '{n}: confianza total… [laughs] conocimiento cero.',
    '{n} ha fallado en {ms}. Ni se lo ha pensado. Y se nota.',
    '[sarcastic] Aplausos para {n}, que ha fallado sin dudar ni un segundo.',
  ],
  noAnswer: [
    '{n} seguía buscando el móvil entre los polvorones.',
    '{n} se ha quedado en Babia. [laughs] Babia manda saludos.',
    '¿{n}? Se le ha dormido el dedo. O todo lo demás.',
    '{n} no ha contestado. Estrategia: si no juegas, no fallas.',
    '{n} estaba a otra cosa. [whispers] Al jamón, probablemente.',
  ],
  allWrong: [
    'Nadie lo sabía. [sighs] Brindemos por la ignorancia colectiva.',
    'Ni uno. [sad] Vuestros profesores están llorando ahora mismo.',
    'Cero aciertos. Esto es un concurso, no una tertulia.',
  ],
  allRight: [
    'Todos bien. Pregunta demasiado fácil: el guionista queda despedido.',
    'Pleno. [sighs] Así no hay quien haga chistes.',
  ],
  teamFirst: [
    '{team} van en cabeza. Que alguien revise sus móviles.',
    '{team} lideran. [mischievously] Disfrutadlo, que dura poco.',
    '{team} arriba del todo. Humildad, por favor.',
  ],
  teamLast: [
    '{team}, tranquilos: lo importante es participar. [sarcastic] Eso dicen siempre los que pierden.',
    '{team} van últimos. Pero con mucho estilo.',
    '{team}: el marcador no miente… [sighs] pero duele.',
    '{team} siguen en la cola. Como en la lotería.',
  ],
  finalLoser: [
    '{team}: el año que viene os traemos ruedines.',
    '{team}, no habéis perdido: habéis ganado experiencia.',
    '{team} se llevan el premio de consolación: [laughs] fregar los platos.',
  ],
};

Object.assign(T, {
  drawFast: [
    '{team} lo ha pillado en {s}. Telepatía o trampa, no hay más opciones.',
    '¡{s}! {n} dibuja como Velázquez. O el equipo es muy listo. Apuesto por lo primero… no.',
    'En {s}. Esto huele a ensayo previo.',
  ],
  drawOk: [
    '{n} ha dibujado algo y el equipo lo ha entendido. [amazed] Milagro de Navidad.',
    'Acertado en {s}. No era arte, pero era suficiente.',
    '{p} sale favorecido en el dibujo. Mucho más que en persona.',
    'Acertado. El Museo del Prado no ha llamado, pero tampoco ha denunciado.',
  ],
  drawSlow: [
    'Acertado… cuando ya estábamos pidiendo los cafés.',
    'Lo han sacado en {s}. Ha sido más largo que la misa del gallo.',
    '{n} ha sudado ese dibujo. Y el equipo, entenderlo.',
  ],
  drawFail: [
    'Nadie ha entendido el dibujo de {n}. [laughs] Ni {n}.',
    'Picasso tuvo una etapa así. [sighs] No terminó bien.',
    '{p}, siento que te hayan dibujado así. De verdad.',
    'Eso no era {p}. [laughs] Eso era una denuncia.',
    'Ese dibujo se va directo a la nevera de la abuela. Por detrás.',
  ],
  drawPass: [
    '{n} se ha rendido. Sabia decisión, viendo el dibujo.',
    'Pasapalabra. Pero sin bote.',
    '{n} ha tirado la toalla. La toalla tampoco sabía qué era aquello.',
  ],
  sumAll: ['{team}: pleno. El Prado ya ha llamado.', '{team}: todos acertados. Sospechosamente bien.'],
  sumNone: ['{team}: cero de {m}. Ni con diccionario.', '{team}: ninguno. Lo vuestro no es el arte, es otra cosa. No sabemos cuál.'],
  sumSome: ['{team}: {k} de {m}. Ni bien ni mal, sino todo lo contrario.', '{team}: {k} de {m}. Hay margen de mejora. Mucho margen.'],
  culpritPass: [
    '{n} se rindió con {p}. No es un dibujante, es un desertor.',
    'Culpable: {n}. Tiró la toalla antes que el pincel.',
    '{n} se rindió. Su equipo lo recordará en cada cena hasta 2040.',
  ],
  culpritTimeout: [
    'Culpable: {n}. Tuvo todo el tiempo del mundo y nadie supo qué era aquello.',
    '{n} dibujó durante todo el tiempo… y aún así nada. Arte abstracto.',
    'Lo de {n} no era {p}: era un test de Rorschach.',
  ],
  culpritSlow: [
    'Todos acertaron, pero {n} tardó {s}. Culpable de hacernos envejecer.',
    'Culpable: {n}, el más lento. Dibuja como conduce: sin prisa.',
    '{n} acertó… en {s}. Mientras tanto, se enfrió el cordero.',
  ],
  culpritSolo: [
    '{n} jugaba solo, así que la culpa es suya. Toda. Entera.',
    'Equipo de uno: {n} es a la vez estrella y culpable.',
  ],
});

const used = new Set();
function pick(key, vars = {}) {
  const list = T[key];
  let options = list.filter((_, i) => !used.has(`${key}${i}`));
  if (!options.length) { list.forEach((_, i) => used.delete(`${key}${i}`)); options = list; }
  const s = options[Math.floor(Math.random() * options.length)];
  used.add(`${key}${list.indexOf(s)}`);
  return voiced(s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''));
}

// rows: ranking ya ordenado [{ n, ok, c, ms }]. Devuelve hasta 2 frases: elogio y pulla.
export function revealJokes(rows) {
  if (!rows.length) return [];
  const ok = rows.filter((r) => r.ok);
  const wrong = rows.filter((r) => !r.ok && r.c !== null);
  const none = rows.filter((r) => r.c === null);
  if (!ok.length) return [pick('allWrong')];
  const out = [pick('fastest', { n: ok[0].n, ms: fmtMs(ok[0].ms) })];
  if (ok.length === rows.length && rows.length > 1 && Math.random() < 0.5) return [...out, pick('allRight')];
  const roasts = [];
  if (wrong.length) roasts.push(() => pick('fastWrong', { n: wrong[0].n, ms: fmtMs(wrong[0].ms) }));
  if (none.length) roasts.push(() => pick('noAnswer', { n: none[Math.floor(Math.random() * none.length)].n }));
  if (ok.length >= 2) roasts.push(() => pick('slowestOk', { n: ok[ok.length - 1].n, ms: fmtMs(ok[ok.length - 1].ms) }));
  if (roasts.length) out.push(roasts[Math.floor(Math.random() * roasts.length)]());
  return out;
}

// teams: [{ name, score }]
export function scoresJoke(teams) {
  const sorted = [...teams].sort((a, b) => b.score - a.score);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first.score === last.score) return 'Empate técnico. O empate de incompetencia, según se mire.';
  return Math.random() < 0.5 ? pick('teamFirst', { team: first.name }) : pick('teamLast', { team: last.name });
}

// Todas las plantillas (para precalentar la voz pro).
export const voiceTemplates = () => Object.values(T).flat();

export const loserJoke = (teamName) => pick('finalLoser', { team: teamName });

// Frase personal para el móvil de cada jugador.
export function personalLine(row, rank, okCount) {
  if (!row) return '';
  if (row.ok && rank === 1) return okCount > 1 ? 'El más rápido. Eres una máquina… o haces trampas.' : 'El único que acierta. Los demás, a estudiar.';
  if (row.ok && rank === okCount && okCount > 1) return 'Acertaste… el último. Pero acertaste.';
  if (row.ok) return 'Bien, pero hubo gente más rápida.';
  if (row.c !== null) return 'Fallaste. Tu equipo te está mirando mal.';
  return '¿Estabas comiendo? Se nota.';
}

export function drawResultJoke(item, teamName, limitMs) {
  const vars = { n: item.drawerName, p: item.person, team: teamName, s: fmtMs(item.ms) };
  if (item.r === 'pass') return pick('drawPass', vars);
  if (!item.ok) return pick('drawFail', vars);
  if (item.ms < limitMs * 0.2) return pick('drawFast', vars);
  if (item.ms > limitMs * 0.7) return pick('drawSlow', vars);
  return pick('drawOk', vars);
}

export function drawSummaryJoke(teamName, k, m) {
  const vars = { team: teamName, k, m };
  if (k === m) return pick('sumAll', vars);
  if (k === 0) return pick('sumNone', vars);
  return pick('sumSome', vars);
}

// Comentario del "culpable" del resumen de equipo (el peor dibujo).
export function culpritJoke(item, teamSize, limitMs) {
  const vars = { n: item.drawerName, p: item.person, s: fmtMs(item.ms) };
  if (teamSize === 1 && item.ok) return pick('culpritSolo', vars);
  if (item.r === 'pass') return pick('culpritPass', vars);
  if (!item.ok) return pick('culpritTimeout', vars);
  return pick('culpritSlow', vars);
}
