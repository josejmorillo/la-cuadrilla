// Chistes y premios de la ronda "Los Renos del Polvorón". Plantillas: {name} {team} {n} {time} {pct} {e}
import { voiced } from './voice.js';

const used = new Map();
function pick(cat, vars = {}) {
  const list = T[cat];
  const u = used.get(cat) || new Set();
  let free = list.filter((_, k) => !u.has(k));
  if (!free.length) { u.clear(); free = list; }
  const s = free[Math.floor(Math.random() * free.length)];
  u.add(list.indexOf(s));
  used.set(cat, u);
  return voiced(s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''));
}

const T = {
  tutorial: [
    '[excited] Señoras y señores: los renos de Papá Noel se han comido todos los polvorones de la cena. Y ahora, claro… [laughs] van propulsados.',
    'Cada uno de vosotros es un reno pegado al trineo. Mientras pulsáis, vuestro reno se tira un pedo… y empuja el trineo hacia el lado contrario.',
    'Los de atrás aceleran, los de delante frenan, los de los lados giran. Si todos pulsáis a lo loco, el trineo se va al pino. Coordinaos, que para eso sois familia.',
    'Mantened pulsado: cuanto más rato, más empuje… y más gases gastáis. Y cuidado, que el trineo resbala y los bordes son cornisas: el que se sale, al vacío. Tres vidas. ¡Probad vuestros gases!',
  ],
  go: [
    '[excited] ¡Que empiece la traca!',
    '¡Soltad los polvorones!',
    '[excited] ¡A tirarse pedos con responsabilidad! [laughs]',
  ],
  crash: [
    '¡{team} contra el {e}! Eso es por repetir turrón.',
    '[shouts] ¡{team} se estampa! [laughs] El trineo tiene seguro, pero vuestro orgullo no.',
    '¡Pumba! {team} acaba de inventar el trineo de choque.',
    '¡{team} fuera! Papá Noel va a tener que pagar la franquicia.',
    '¡{team}, eso era un {e}, no la meta!',
    '¡Ay, {team}! Rudolph ha visto el {e} y ha decidido abrazarlo.',
  ],
  edge: [
    '[shouts] ¡{team} al vacío! [laughs] Saludad a las águilas.',
    '¡{team} se despeña! Papá Noel ya está llamando a los de rescate.',
    '¡{team} ha descubierto el atajo más rápido: la caída libre!',
    '¡{team} por la cornisa! Como la cena de Nochebuena: se fue de las manos.',
    '[shouts] ¡Aaaaah! {team} ha confundido la montaña con un tobogán.',
  ],
  dead: [
    '¡{team} sin vidas! Ese trineo ya solo sirve para leña… si alguien baja a buscarlo.',
    '¡{team} eliminado! Los renos piden la baja por gases.',
    '{team} ha llegado al {pct}% del camino. El resto, andando.',
  ],
  done: [
    '[excited] ¡{team} cruza la meta en {time}! ¡Rudolph llora de emoción!',
    '¡{team} en meta! {time}. Y sin un solo pino en la conciencia… o casi.',
    '¡Meta para {team}! {time}. Esos renos han digerido de maravilla.',
  ],
  winner: [
    '¡{team} gana la carrera! La coordinación más gaseosa de la historia.',
    'Ganan {team}. [laughs] Nunca unos pedos habían estado tan bien sincronizados.',
  ],
  allDead: [
    'Ningún trineo ha llegado. [sighs] Papá Noel ha decidido repartir este año por Amazon.',
    'Cero equipos en meta. Los pinos del camino han ganado esta ronda.',
  ],
};

export const voiceTemplates = () => Object.values(T).flat();
export const sleighTutorial = () => T.tutorial.map(voiced);
export const sleighGo = () => pick('go');
export const crashLine = (team, kind, e) => pick(kind === 'edge' ? 'edge' : 'crash', { team, e: E_NAME[e] || 'pino' });
export const deadLine = (team, pct) => pick('dead', { team, pct });
export const doneLine = (team, time) => pick('done', { team, time });
export const sleighFinalLine = (winner, anyDone) => (anyDone ? pick('winner', { team: winner }) : pick('allDead'));

const E_NAME = { '🎄': 'pino', '⛄': 'muñeco de nieve', '🎁': 'regalo' };

// Premios por equipo. farts = { pid: segundos de pedo }, blame = { pid: choques "provocados" }
const sec = (n) => `${(Math.round((n || 0) * 10) / 10).toString().replace('.', ',')} segundos`;
export function sleighAwards(members, farts, blame) {
  const out = [];
  if (!members.length) return out;
  const by = (f) => [...members].sort((a, b) => f(b) - f(a));
  const most = by((m) => farts[m.pid] || 0)[0];
  const least = by((m) => -(farts[m.pid] || 0))[0];
  const guilty = by((m) => blame[m.pid] || 0)[0];
  if (most && (farts[most.pid] || 0) >= 0.5) {
    out.push({ pid: most.pid, icon: '💨', title: 'Pedorro oficial', line: `${most.name}: ${sec(farts[most.pid])} de pedo. Ese reno no necesita trineo, necesita un médico.` });
  }
  if (guilty && (blame[guilty.pid] || 0) > 0 && guilty.pid !== most?.pid) {
    out.push({ pid: guilty.pid, icon: '🚨', title: 'Culpable del pino', line: `${guilty.name} soltó el último pedo antes de ${blame[guilty.pid]} choque${blame[guilty.pid] > 1 ? 's' : ''}. Casualidad, seguro.` });
  } else if (guilty && (blame[guilty.pid] || 0) > 0 && out[0]?.pid === guilty.pid) {
    // el más pedorro es también el culpable: un solo premio, con doble mérito
    out[0] = { ...out[0], icon: '🚨', title: 'Pedorro y culpable', line: `${guilty.name}: ${sec(farts[guilty.pid])} de pedo y ${blame[guilty.pid]} choque${blame[guilty.pid] > 1 ? 's' : ''} provocado${blame[guilty.pid] > 1 ? 's' : ''}. Doble premio.` };
  }
  if (least && members.length > 1 && least.pid !== most?.pid && (farts[least.pid] || 0) < 0.6 * (farts[most?.pid] || 0)) {
    const n = farts[least.pid] || 0;
    out.push({ pid: least.pid, icon: '🧻', title: 'Reno estreñido', line: n >= 0.5 ? `${least.name}: solo ${sec(n)} de pedo. Se los guarda para la sobremesa.` : `${least.name}: ni un pedo. Ha venido de paquete.` });
  }
  return out;
}
