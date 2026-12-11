// Comentarios irónicos del presentador. {n} = nombre, {ms} = tiempo (en segundos redondos), {team} = equipo.
import { sayMs } from './common.js';
import { voiced, voicedTpl } from './voice.js';

const T = {
  fastest: [
    '{n} ha contestado en {ms}. Ni había terminado de leer. [suspicious] Sospechoso.',
    '{n} en {ms}. [whispers] Que alguien le revise el móvil, por si acaso.',
    '{n}, {ms}. [amazed] Ese dedo no es humano.',
    '{n} lo sabía antes de que existiera la pregunta.',
    '{n} en {ms}. [amazed] Qué velocidad. Qué poca vida social.',
    '{n} en {ms}. [sarcastic] Qué ilusión. Alguien se toma esto en serio.',
    '{n} ha respondido en {ms}. La velocidad de alguien que lleva toda la vida esperando este momento.',
    '{n} ha contestado en {ms}. [amazed] Una vida dedicada a decepcionar, pero rápido.',
    '{n} en {ms}. Más reflejos que sentido común.',
    '{n} en {ms}. [whispers] ¿Tiene familia? ¿Amigos? ¿Algún hobby?',
    '{n} en {ms}. [sarcastic] Impresionante. Ahora prueba a tener una conversación normal.',
    '{n} ha respondido en {ms}. [laughs] Qué triste tener tanta preparación para tan poco.',
  ],
  slowestOk: [
    '{n} ha acertado… [sarcastic] justo a tiempo para las uvas del año que viene.',
    '{n} lo ha pensado tanto que le ha crecido barba. [sighs] Pero ha acertado.',
    '{n}: lento pero seguro. [sarcastic] Como el wifi del pueblo.',
    '{n} ha acertado en {ms}. Lo importante es llegar.',
    '{n} ha tardado tanto que hemos tenido tiempo de decepcionarnos dos veces.',
    '{n} ha acertado en {ms}. [sarcastic] La paciencia es una virtud. La velocidad, claramente no.',
  ],
  fastWrong: [
    '{n} se ha equivocado más rápido que nadie. [sarcastic] Eso también es un talento.',
    '{n} ha fallado con una seguridad que da envidia.',
    '{n}: confianza total… [laughs] conocimiento cero.',
    '{n} ha fallado en {ms}. Ni se lo ha pensado. Y se nota.',
    '[sarcastic] Aplausos para {n}, que ha fallado sin dudar ni un segundo.',
    '{n} ha confundido velocidad con inteligencia. Suele pasar.',
    '{n} ha fallado en {ms}. [sighs] Al menos no nos ha hecho perder el tiempo.',
    '{n} no tiene ni idea, pero tiene una fe admirable en sí mismo.',
  ],
  noAnswer: [
    '{n} seguía buscando el móvil entre los polvorones.',
    '{n} se ha quedado en Babia. [laughs] Babia manda saludos.',
    '¿{n}? Se le ha dormido el dedo. O todo lo demás.',
    '{n} no ha contestado. Estrategia: si no juegas, no fallas.',
    '{n} estaba a otra cosa. [whispers] Al jamón, probablemente.',
    '{n} sigue pensando. Hemos cambiado de pregunta por respeto.',
    '{n}, tu silencio habla por sí solo. Y tampoco dice mucho.',
    '{n} en su mundo, como Homer, un mono con pandereta',
    '{n} no contestó. [sarcastic] Gallina, pooo..po..po.po.',
  ],
  allWrong: [
    'Cero aciertos. La NASA acaba de descartaros para la misión de los monos.',
    'Cero aciertos. [sarcastic] Mi padre y mi madre, primos hermanos.',
    'Ni uno. Darwin ha pedido que no le relacionen con vosotros.',
    'Habéis fallado todos. El WiFi tiene más conexiones neuronales.',
    'Nadie lo sabía. [sighs] Brindemos por la ignorancia colectiva.',
    'Ni uno. [sad] Vuestros profesores están llorando ahora mismo.',
    'Ni una. [whispers] En vuestra defensa, los Lannister tampoco eran muy espabilados.',
  ],
  allRight: [
    'Todos bien. Pregunta demasiado fácil: el guionista queda despedido.',
    'Pleno. [sighs] Así no hay quien haga chistes.',
    'Enhorabuena. Habéis demostrado que el azar también tiene criterio.',
    'Qué bonito. Todos sabéis leer. Sigamos.',
    'Vamos a subir el nivel, que esto parece Barrio Sésamo.',
  ],
  teamFirst: [
    '{team} lideran. [mischievously] Disfrutadlo, que dura poco.',
    '{team} arriba del todo. Humildad, por favor.',
    '{team} lideran. Disfrutadlo, que esto en casa no os pasa.',
    '{team} en lo más alto. Qué bonito es vivir engañados.',
  ],
  teamLast: [
    '{team}, tranquilos: lo importante es participar. [sarcastic] Eso dicen...',
    '{team}: el marcador no miente… [sighs] pero duele.',
    '{team} siguen en la cola. Como en la lotería.',
    '{team} van últimos. [sighs] Alguien tiene que hacer de figurante.',
    '{team} siguen abajo. Ni con Google Maps encontráis el camino.',
    '{team}, tranquilos. Siempre hay alguien peor. Hoy no.',
    '{team} en la cola. Como los créditos de una película que nadie ve.',
  ],
  finalLoser: [
    '{team}: el año que viene os traemos ruedines.',
    '{team} últimos. Tranquilos, vuestros descendientes todavía pueden recuperar el honor.',
    '{team} se llevan una experiencia inolvidable. Por desgracia, también el resultado.',
    '{team}: no sois perdedores. Sois una advertencia para futuras generaciones.',
    '{team} han demostrado que la unión hace la fuerza. Pero no la inteligencia.',
    '{team}, enhorabuena. Habéis convertido una competición en una causa benéfica.',
    '{team} se llevan el último puesto. [sarcastic] Al menos hay algo que no os pueden quitar.',
    '{team}: ni remontada, ni dignidad, ni excusas convincentes.',
  ],
};

Object.assign(T, {
  turnAll: [
    'Pleno con el dibujo de {n}. [amazed] Milagro de Navidad.',
    '{team} lo han sacado todos. Telepatía o trampa, no hay más opciones.',
    'Todos acertados. El Prado ha llamado… [laughs] para pedir que paréis.',
  ],
  turnSome: [
    'Unos lo han pillado y otros siguen mirando el dibujo como vacas al tren.',
    '{k} de {m} palabras. En {team} hay dos velocidades: la buena y la vuestra.',
    'Medio equipo ha acertado. La otra mitad, [sarcastic] aportando ambiente.',
  ],
  turnNone: [
    'Nadie ha entendido el dibujo de {n}. [laughs] Ni {n}.',
    'Cero aciertos. Picasso tuvo una etapa así. [sighs] No terminó bien.',
    'Ese dibujo se va directo a la nevera de la abuela. Por detrás.',
    'Ni uno. O {n} dibuja fatal, o {team} no se conocen de nada.',
  ],
  turnPass: [
    '{n} se ha rendido. Sabia decisión, viendo el dibujo.',
    '{n} ha tirado la toalla. La toalla tampoco sabía qué era aquello.',
  ],
  turnFast: [
    '{g} ha sacado la primera en {s}. [suspicious] Que alguien le revise el móvil.',
    '¡{g}, primera palabra en {s}! Más rápido que el cuñado cuando llega la cuenta.',
  ],
  turnSpam: [
    '{g} ha fallado {f} veces. [sarcastic] Escribir a ciegas también es un deporte.',
    '{g}: {f} fallos. Más intentos que el cuñado aparcando.',
    '{g} lleva {f} fallos. El autocorrector ha pedido la baja.',
  ],
  evWord: [
    '{n}, sabelotodo oficial: «{w}». Ni ni ni.',
    'No penséis, seguid a {n}.',
    '«{w}», por cortesía de {n}. De nada.',
    '{n} ha sacado «{w}». El resto, tomando apuntes.',
    '¡{n}! ¡«{w}»! Que alguien le dé un polvorón.',
    '{n} acierta «{w}» y el equipo aplaude por obligación.',
    '«{w}». {n} ya se lo está creyendo. Paciencia.',
  ],
  evFail: [
    'Agradeced a {n} los −{p} puntos. Por paquete.',
    'Pobre {n}: en el fútbol le elegían el último.',
    'Matadle, es por un bien mayor. — {m}',
    '{n} ha escrito «{g}». Sin comentarios.',
    '«{g}», dice {n}. −{p}. El equipo ya mira el contrato.',
    '−{p} por cortesía de {n}. Aplausos irónicos.',
    '{n} teclea con los codos. −{p}.',
    '{m} pide el cambio de {n}. Petición registrada.',
  ],
  rankBest: [
    '{n}, el mejor de la ronda. [suspicious] Demasiado bueno para ser legal.',
    '{n} lo acierta todo. Que alguien le haga un control antidopaje.',
    'Número uno: {n}. Humildad, por favor, que esto es una cena familiar.',
  ],
  rankWorst: [
    '{n}, el paquete oficial de la ronda. [laughs] Te vamos a hacer una camiseta.',
    '{n} ha terminado último. Lo importante es participar… [sarcastic] eso dicen.',
    '{n}: último. Ni dibujando ni adivinando. [sighs] Pero qué bien comes.',
  ],
  rankWorstFails: [
    '{n}: {f} fallos. Teclear no es lo tuyo. Ni adivinar. [sighs] Ni esto.',
    '{n}, último y con {f} fallos. Le has dado al botón más que al turrón.',
  ],
});

const used = new Set();
function pick(key, vars = {}) {
  const list = T[key];
  let options = list.filter((_, i) => !used.has(`${key}${i}`));
  if (!options.length) { list.forEach((_, i) => used.delete(`${key}${i}`)); options = list; }
  const s = options[Math.floor(Math.random() * options.length)];
  used.add(`${key}${list.indexOf(s)}`);
  return voicedTpl(s, vars);
}

// rows: ranking ya ordenado [{ n, ok, c, ms }]. Devuelve UNA frase (para no alargar la pausa):
// o elogio al más rápido, o pulla al peor (falló el primero / no contestó / acertó el último).
export function revealJokes(rows) {
  if (!rows.length) return [];
  const ok = rows.filter((r) => r.ok);
  const wrong = rows.filter((r) => !r.ok && r.c !== null);
  const none = rows.filter((r) => r.c === null);
  if (!ok.length) return [pick('allWrong')];
  if (ok.length === rows.length && rows.length > 1 && Math.random() < 0.3) return [pick('allRight')];
  const roasts = [];
  if (wrong.length) roasts.push(() => pick('fastWrong', { n: wrong[0].n, ms: sayMs(wrong[0].ms) }));
  if (none.length) roasts.push(() => pick('noAnswer', { n: none[Math.floor(Math.random() * none.length)].n }));
  if (ok.length >= 2) roasts.push(() => pick('slowestOk', { n: ok[ok.length - 1].n, ms: sayMs(ok[ok.length - 1].ms) }));
  if (roasts.length && Math.random() < 0.5) return [roasts[Math.floor(Math.random() * roasts.length)]()];
  return [pick('fastest', { n: ok[0].n, ms: sayMs(ok[0].ms) })];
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
// Plantillas que se DICEN (para precalentar la voz pro), por ronda. evWord/evFail solo salen escritas
// (avisos del dibujo) y rank* no se usan: no se precalientan.
const SPOKEN = {
  quiz: ['fastest', 'slowestOk', 'fastWrong', 'noAnswer', 'allWrong', 'allRight', 'teamFirst', 'teamLast', 'finalLoser'],
  draw: ['turnAll', 'turnSome', 'turnNone', 'turnPass', 'turnFast', 'turnSpam'],
};
export const voiceTemplates = (part = 'quiz') => SPOKEN[part].flatMap((k) => T[k]);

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

// Comentarios tras cada dibujo: resultado del equipo + (si aplica) el más rápido o el que más falla.
// r = { drawerName, team, ok (nº acertantes), of (nº que adivinan), pass, fastest: {n, ms}, spammer: {n, f} }
export function turnJokes(r) {
  const vars = { n: r.drawerName, team: r.team, k: r.ok, m: r.of };
  // una sola frase por dibujo: a veces la del más rápido o la del que más falla, si no la del resultado
  if (r.spammer?.f >= 3 && Math.random() < 0.4) return [pick('turnSpam', { g: r.spammer.n, f: r.spammer.f })];
  if (r.fastest && r.ok && Math.random() < 0.3) return [pick('turnFast', { g: r.fastest.n, s: sayMs(r.fastest.ms) })];
  return [pick(r.pass && r.ok < r.of ? 'turnPass' : r.ok === r.of && r.of ? 'turnAll' : r.ok ? 'turnSome' : 'turnNone', vars)];
}

// Avisos en directo (pantalla y móviles) cuando alguien acierta o falla una palabra.
export const wordJoke = (n, w) => pick('evWord', { n, w });
export const failJoke = (n, g, p, m) => pick('evFail', { n, g: g || '…', p, m: m || 'El equipo' });

// Clasificación final de la ronda: elogio al primero y pulla al último.
export function rankJokes(best, worst) {
  // una sola frase: elogio al mejor o pulla al peor
  if (worst && worst !== best && Math.random() < 0.5) return [pick(worst.fails >= 2 ? 'rankWorstFails' : 'rankWorst', { n: worst.n, f: worst.fails })];
  return [pick('rankBest', { n: best.n })];
}
